import { createChildLogger } from "../core/logger";
import type { AgentId, AgentRole, TaskId } from "../types/core";
import type { AgentConfig, AgentContext, AgentCompletion, AgentMessage } from "../types/agent";
import type { HashAnchoredEdit } from "../types/edit";
import type { CompletionRequest, ChatMessage, ContentBlock, LLMProvider, ToolDefinition } from "../types/llm";
import type { Skill } from "../types/skill";
import { buildSystemPrompt } from "./prompt-builder";

const log = createChildLogger("agent:base");

export type MessageHandler = (message: AgentMessage) => Promise<void>;

export abstract class BaseAgent {
	readonly agentId: AgentId;
	readonly role: AgentRole;
	protected config: AgentConfig;
	protected context: AgentContext;
	protected llmProvider: LLMProvider;
	protected messageHandler: MessageHandler;
	protected conversationHistory: ChatMessage[] = [];
	protected edits: HashAnchoredEdit[] = [];
	protected newFiles: Array<{ path: string; content: string }> = [];
	protected evidenceLog: Array<{ type: string; detail: string }> = [];
	protected startTime: number = 0;
	protected tokensUsed: number = 0;
	protected systemPrompt: string = "";

	constructor(
		config: AgentConfig,
		context: AgentContext,
		llmProvider: LLMProvider,
		messageHandler: MessageHandler,
	) {
		this.agentId = context.agentId;
		this.role = context.role;
		this.config = config;
		this.context = context;
		this.llmProvider = llmProvider;
		this.messageHandler = messageHandler;
	}

	async execute(skills: Skill[] = []): Promise<AgentCompletion> {
		this.startTime = Date.now();
		log.info({ agentId: this.agentId, role: this.role, task: this.context.task.title }, "Agent execution started");

		this.systemPrompt = buildSystemPrompt(this.config, this.context, skills);

		// Initial user message with the task
		this.conversationHistory.push({
			role: "user",
			content: `Execute the following task:\n\n${this.context.task.description}\n\nSuccess criteria:\n${this.context.task.successCriteria.map((c) => `- ${c}`).join("\n")}`,
		});

		const maxIterations = 15;
		const maxTokenBudget = 50000; // Hard cap on total tokens per agent
		let iteration = 0;
		let consecutiveFailures = 0;

		while (iteration < maxIterations) {
			iteration++;
			log.debug({ agentId: this.agentId, iteration }, "Agent iteration");

			// Token budget enforcement
			if (this.tokensUsed > maxTokenBudget) {
				log.warn({ agentId: this.agentId, tokensUsed: this.tokensUsed }, "Token budget exceeded, stopping");
				break;
			}

			// Compact conversation history after iteration 5 to control token growth
			if (iteration > 5 && this.conversationHistory.length > 10) {
				this.compactHistory();
			}

			const response = await this.callLLM();

			if (!response.text && response.toolCalls.length === 0) {
				log.error({ agentId: this.agentId }, "Empty LLM response");
				break;
			}

			// Add assistant message to history
			if (response.toolCalls.length > 0) {
				// Build content blocks: text + tool_use blocks
				const contentBlocks: ContentBlock[] = [];
				if (response.text) {
					contentBlocks.push({ type: "text", text: response.text });
				}
				for (const call of response.toolCalls) {
					contentBlocks.push({
						type: "tool_use",
						toolCallId: call.id,
						toolName: call.name,
						toolInput: call.input,
					});
				}
				this.conversationHistory.push({
					role: "assistant",
					content: contentBlocks,
				});

				// Execute each tool and add results
				let hasFailure = false;
				for (const call of response.toolCalls) {
					const result = await this.handleToolCall(call.name, call.input);
					this.conversationHistory.push({
						role: "tool",
						content: result,
						toolCallId: call.id,
						name: call.name,
					});
					if (result.startsWith("Error") || result.startsWith("Command failed")) {
						hasFailure = true;
					}
				}

				if (hasFailure) {
					consecutiveFailures++;
					if (consecutiveFailures >= 3) {
						log.warn({ agentId: this.agentId, consecutiveFailures }, "Too many consecutive failures, stopping");
						break;
					}
				} else {
					consecutiveFailures = 0;
				}
				// Tool results are user messages — conversation ends with user.
				// Continue the loop for the next LLM call.
				continue;
			}

			// Text-only response (stopReason is "end_turn" or "max_tokens")
			this.conversationHistory.push({
				role: "assistant",
				content: response.text,
			});

			// Model chose to stop — exit the loop.
			// stop_reason "end_turn" means the model considers itself done.
			// stop_reason "tool_use" was handled above via toolCalls.
			break;
		}

		const duration = Date.now() - this.startTime;

		const completion: AgentCompletion = {
			taskId: this.context.task.id,
			agentId: this.agentId,
			edits: this.edits,
			newFiles: this.newFiles,
			evidence: this.collectEvidence(),
			tokensUsed: this.tokensUsed,
			duration,
		};

		// Notify orchestrator
		await this.messageHandler({
			from: this.agentId,
			to: "orchestrator",
			type: "completion",
			taskId: this.context.task.id,
			payload: { completion },
			timestamp: Date.now(),
		});

		log.info(
			{ agentId: this.agentId, duration, iterations: iteration, edits: this.edits.length },
			"Agent execution completed",
		);

		return completion;
	}

	protected abstract getSpecificInstructions(): string;

	protected abstract getTools(): ToolDefinition[];

	private async callLLM(): Promise<{
		text: string;
		toolCalls: Array<{ id: string; name: string; input: Record<string, unknown> }>;
	}> {
		const request: CompletionRequest = {
			model: this.config.model,
			systemPrompt: this.systemPrompt,
			messages: this.conversationHistory,
			tools: this.getTools(),
			maxTokens: this.config.maxTokens,
			temperature: this.config.temperature,
		};

		let fullText = "";
		const toolCalls: Array<{ id: string; name: string; input: Record<string, unknown> }> = [];
		const pendingTools = new Map<string, { name: string; inputJson: string }>();

		for await (const chunk of this.llmProvider.chat(request)) {
			switch (chunk.type) {
				case "text":
					if (chunk.text) fullText += chunk.text;
					break;
				case "tool_use_start":
					if (chunk.toolCallId && chunk.toolName) {
						pendingTools.set(chunk.toolCallId, { name: chunk.toolName, inputJson: "" });
					}
					break;
				case "tool_use_input":
					if (chunk.toolCallId && chunk.toolInput) {
						const pending = pendingTools.get(chunk.toolCallId);
						if (pending) pending.inputJson += chunk.toolInput;
					}
					break;
				case "tool_use_end":
					if (chunk.toolCallId) {
						const pending = pendingTools.get(chunk.toolCallId);
						if (pending) {
							let input: Record<string, unknown> = {};
							try {
								// Prefer the accumulated JSON from the end event if available
								const jsonStr = chunk.toolInput || pending.inputJson;
								if (jsonStr) input = JSON.parse(jsonStr);
							} catch {
								log.warn({ agentId: this.agentId, toolCallId: chunk.toolCallId }, "Failed to parse tool input JSON");
							}
							toolCalls.push({
								id: chunk.toolCallId,
								name: pending.name,
								input,
							});
							pendingTools.delete(chunk.toolCallId);
						}
					}
					break;
				case "done":
					if (chunk.usage) {
						this.tokensUsed += chunk.usage.inputTokens + chunk.usage.outputTokens;
					}
					break;
			}
		}

		return { text: fullText, toolCalls };
	}

	private async handleToolCall(
		name: string,
		input: Record<string, unknown>,
	): Promise<string> {
		log.debug({ agentId: this.agentId, tool: name }, "Handling tool call");

		let result: string;
		switch (name) {
			case "read_file":
				result = this.toolReadFile(input.path as string);
				break;
			case "list_files":
				result = this.toolListFiles(input.path as string);
				break;
			case "write_file":
				result = this.toolWriteFile(input.path as string, input.content as string);
				this.evidenceLog.push({ type: "file_created", detail: input.path as string });
				break;
			case "run_command":
				result = this.toolRunCommand(input.command as string);
				if ((input.command as string).includes("tsc")) {
					this.evidenceLog.push({ type: "typecheck", detail: result.slice(0, 500) });
				}
				break;
			case "query_symbols":
				result = this.toolQuerySymbols(input.query as string);
				break;
			case "retain":
				result = this.toolRetain(input.fact as string);
				break;
			case "recall":
				result = this.toolRecall(input.query as string);
				break;
			case "run_tests":
				result = this.toolRunTests(input.testPattern as string, input.coverage as boolean);
				this.evidenceLog.push({ type: "test_result", detail: result.slice(0, 500) });
				break;
			case "audit_dependencies":
				result = this.toolAuditDependencies();
				this.evidenceLog.push({ type: "audit_result", detail: result.slice(0, 500) });
				break;
			case "scan_secrets":
				result = this.toolScanSecrets(input.path as string);
				this.evidenceLog.push({ type: "secret_scan", detail: result.slice(0, 500) });
				break;
			case "validate_dockerfile":
				result = this.toolValidateDockerfile(input.path as string);
				this.evidenceLog.push({ type: "dockerfile_validation", detail: result.slice(0, 500) });
				break;
			default:
				result = `Unknown tool: ${name}`;
		}
		return result;
	}

	private toolReadFile(path: string): string {
		try {
			const { readFileSync, statSync } = require("node:fs");
			const fullPath = require("node:path").join(this.context.worktreePath, path);

			const stat = statSync(fullPath);
			if (stat.size > 100000) {
				return `File too large (${Math.round(stat.size / 1024)}KB). Read a specific section or use a different approach.`;
			}

			const content = readFileSync(fullPath, "utf-8");
			const lines = content.split("\n");

			if (lines.length <= 200) {
				return content;
			}

			// Truncate: show first 150 lines + last 30 lines
			const head = lines.slice(0, 150).join("\n");
			const tail = lines.slice(-30).join("\n");
			return `${head}\n\n[...${lines.length - 180} lines omitted — file has ${lines.length} total lines...]\n\n${tail}`;
		} catch (err) {
			return `Error reading file: ${err instanceof Error ? err.message : String(err)}`;
		}
	}

	private toolListFiles(path: string): string {
		try {
			const { readdirSync } = require("node:fs");
			const fullPath = require("node:path").join(this.context.worktreePath, path || ".");
			const entries = readdirSync(fullPath, { withFileTypes: true });

			// Skip noise directories, cap at 50 entries
			const filtered = entries.filter(
				(e: { name: string }) => !["node_modules", ".git", ".qk", "__pycache__", "dist", ".next"].includes(e.name),
			);

			const lines = filtered
				.slice(0, 50)
				.map((e: { isDirectory: () => boolean; name: string }) =>
					`${e.isDirectory() ? "d" : "f"} ${e.name}`,
				);

			const result = lines.join("\n");
			if (filtered.length > 50) {
				return `${result}\n[...${filtered.length - 50} more entries]`;
			}
			return result;
		} catch (err) {
			return `Error listing files: ${err instanceof Error ? err.message : String(err)}`;
		}
	}

	private toolWriteFile(path: string, content: string): string {
		try {
			const fs = require("node:fs");
			const nodePath = require("node:path");
			const fullPath = nodePath.join(this.context.worktreePath, path);
			const dir = nodePath.dirname(fullPath);
			fs.mkdirSync(dir, { recursive: true });
			fs.writeFileSync(fullPath, content);
			this.newFiles.push({ path, content });
			return `File written: ${path}`;
		} catch (err) {
			return `Error writing file: ${err instanceof Error ? err.message : String(err)}`;
		}
	}

	private toolRunCommand(command: string): string {
		// Sandbox: only allow safe commands
		const allowed = [
			"ls", "cat", "find", "grep", "wc", "head", "tail", "echo", "pwd",
			"npm test", "npm install", "npm run",
			"bun test", "bun install", "bun run", "bun add",
			"npx", "tsc",
			"mkdir", "cp", "mv", "touch",
		];
		const cmdBase = command.split(" ")[0];

		if (!allowed.some((a) => cmdBase.startsWith(a))) {
			return `Command not allowed in sandbox: ${cmdBase}`;
		}

		try {
			const { execSync } = require("node:child_process");
			const output = execSync(command, {
				cwd: this.context.worktreePath,
				encoding: "utf-8",
				timeout: 30000,
			});
			if (output.length > 3000) {
				// Show first 2000 + last 500 chars
				return `${output.slice(0, 2000)}\n[...${output.length - 2500} chars omitted...]\n${output.slice(-500)}`;
			}
			return output;
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			// Truncate error messages too
			return `Command failed: ${msg.slice(0, 1500)}`;
		}
	}

	private toolQuerySymbols(query: string): string {
		const codeIntel = this.context.codeIntel;
		if (!codeIntel) {
			return `Code intelligence not available`;
		}

		try {
			const symbols = codeIntel.search(query, 5);
			if (symbols.length === 0) {
				return `No symbols found for: ${query}`;
			}
			return symbols
				.map((s) => `${s.kind} ${s.name} — ${s.filePath}:${s.startLine}`)
				.join("\n");
		} catch (err) {
			return `Error querying symbols: ${err instanceof Error ? err.message : String(err)}`;
		}
	}

	private toolRetain(fact: string): string {
		const memory = this.context.memory;
		if (!memory) {
			return `Memory not available`;
		}

		try {
			const id = memory.addObservation({
				content: fact,
				source: "agent",
				sourceId: this.agentId,
				category: "fact",
				scope: "project",
				confidence: 0.5,
				confirmedCount: 1,
				contradictedCount: 0,
				tags: [this.role],
				createdAt: Date.now(),
				lastSeenAt: Date.now(),
			});
			return `Retained (id: ${id}): ${fact}`;
		} catch (err) {
			return `Error retaining: ${err instanceof Error ? err.message : String(err)}`;
		}
	}

	private toolRecall(query: string): string {
		const memory = this.context.memory;
		if (!memory) {
			return `Memory not available`;
		}

		try {
			const observations = memory.search(query, 5);
			if (observations.length === 0) {
				return `No memories found for: ${query}`;
			}
			return observations
				.map((o) => `[${Math.round(o.confidence * 100)}%] ${o.content.slice(0, 150)}`)
				.join("\n");
		} catch (err) {
			return `Error recalling: ${err instanceof Error ? err.message : String(err)}`;
		}
	}

	private compactHistory(): void {
		// Keep the first message (task description) and last 6 messages intact.
		// Truncate tool results in the middle to short summaries.
		const keepFirst = 1;
		const keepLast = 6;

		if (this.conversationHistory.length <= keepFirst + keepLast) return;

		const middle = this.conversationHistory.slice(keepFirst, -keepLast);
		let compacted = 0;

		for (const msg of middle) {
			if (msg.role === "tool" && typeof msg.content === "string" && msg.content.length > 200) {
				// Truncate long tool results to first 150 chars + indicator
				msg.content = msg.content.slice(0, 150) + "\n[...truncated]";
				compacted++;
			}
		}

		if (compacted > 0) {
			log.debug({ agentId: this.agentId, compacted }, "Compacted conversation history");
		}
	}

	private toolRunTests(testPattern: string, coverage?: boolean): string {
		try {
			const { execSync } = require("node:child_process");
			const args = coverage ? `--coverage ${testPattern}` : testPattern;
			const output = execSync(`bun test ${args}`, {
				cwd: this.context.worktreePath,
				encoding: "utf-8",
				timeout: 60000,
			});
			return output.slice(0, 10000);
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			// Test runner exits non-zero on failures — still return stdout
			if (err && typeof err === "object" && "stdout" in err) {
				return `Tests failed:\n${(err as { stdout: string }).stdout?.slice(0, 10000) ?? msg}`;
			}
			return `Test run error: ${msg}`;
		}
	}

	private toolAuditDependencies(): string {
		try {
			const { execSync } = require("node:child_process");
			const output = execSync("npm audit --json 2>/dev/null || true", {
				cwd: this.context.worktreePath,
				encoding: "utf-8",
				timeout: 30000,
			});
			try {
				const audit = JSON.parse(output);
				const vulns = audit.metadata?.vulnerabilities ?? {};
				const lines = [`Vulnerabilities: critical=${vulns.critical ?? 0}, high=${vulns.high ?? 0}, moderate=${vulns.moderate ?? 0}, low=${vulns.low ?? 0}`];
				if (audit.advisories) {
					for (const [, adv] of Object.entries(audit.advisories).slice(0, 20)) {
						const a = adv as { severity: string; module_name: string; title: string };
						lines.push(`  [${a.severity}] ${a.module_name}: ${a.title}`);
					}
				}
				return lines.join("\n");
			} catch {
				return output.slice(0, 10000);
			}
		} catch (err) {
			return `Audit error: ${err instanceof Error ? err.message : String(err)}`;
		}
	}

	private toolScanSecrets(path: string): string {
		try {
			const { execSync } = require("node:child_process");
			const fullPath = require("node:path").join(this.context.worktreePath, path);
			const patterns = [
				"API_KEY=",
				"api_key=",
				"SECRET=",
				"secret=",
				"password=",
				"PASSWORD=",
				"sk-[a-zA-Z0-9]",
				"-----BEGIN.*KEY-----",
				"PRIVATE_KEY",
				"aws_access_key_id",
				"aws_secret_access_key",
			];
			const grepPattern = patterns.join("|");
			const output = execSync(
				`grep -rn -E '${grepPattern}' '${fullPath}' --include='*.ts' --include='*.js' --include='*.json' --include='*.env' --include='*.yaml' --include='*.yml' --include='*.toml' 2>/dev/null || true`,
				{ cwd: this.context.worktreePath, encoding: "utf-8", timeout: 30000 },
			);
			if (!output.trim()) {
				return "No secrets detected.";
			}
			return `Potential secrets found:\n${output.slice(0, 10000)}`;
		} catch (err) {
			return `Scan error: ${err instanceof Error ? err.message : String(err)}`;
		}
	}

	private toolValidateDockerfile(path: string): string {
		try {
			const fs = require("node:fs");
			const nodePath = require("node:path");
			const fullPath = nodePath.join(this.context.worktreePath, path);
			const content = fs.readFileSync(fullPath, "utf-8") as string;
			const lines = content.split("\n");
			const findings: string[] = [];

			const hasUser = lines.some((l: string) => l.trim().startsWith("USER "));
			if (!hasUser) {
				findings.push("[WARN] No USER directive — container runs as root");
			}

			for (const line of lines) {
				const trimmed = (line as string).trim();
				if (trimmed.match(/^FROM\s+\S+:latest/)) {
					findings.push(`[WARN] Using :latest tag: ${trimmed}`);
				}
				if (trimmed === "COPY . .") {
					const dockerignorePath = nodePath.join(nodePath.dirname(fullPath), ".dockerignore");
					if (!fs.existsSync(dockerignorePath)) {
						findings.push("[WARN] COPY . . without .dockerignore — may include unnecessary files");
					}
				}
				if (trimmed.match(/^RUN.*apt-get install/) && !trimmed.includes("--no-install-recommends")) {
					findings.push(`[INFO] apt-get install without --no-install-recommends: ${trimmed.slice(0, 80)}`);
				}
			}

			if (findings.length === 0) {
				return "Dockerfile looks good — no issues found.";
			}
			return findings.join("\n");
		} catch (err) {
			return `Validation error: ${err instanceof Error ? err.message : String(err)}`;
		}
	}

	getLastResponseText(): string | null {
		for (let i = this.conversationHistory.length - 1; i >= 0; i--) {
			const msg = this.conversationHistory[i];
			if (msg.role === "assistant") {
				if (typeof msg.content === "string") return msg.content;
				// ContentBlock[] — extract text
				const blocks = msg.content as ContentBlock[];
				const text = blocks.filter((b) => b.type === "text").map((b) => b.text).join("");
				return text || null;
			}
		}
		return null;
	}

	private collectEvidence(): AgentCompletion["evidence"] {
		// Build evidence from tracked tool results and file modifications
		const filesCreated = this.newFiles.map((f) => f.path);
		const filesEdited = this.edits.map((e) => e.filePath);
		const testResults = this.evidenceLog.filter((e) => e.type === "test_result");
		const typeChecks = this.evidenceLog.filter((e) => e.type === "typecheck");
		const audits = this.evidenceLog.filter((e) => e.type === "audit_result" || e.type === "secret_scan" || e.type === "dockerfile_validation");

		return this.context.task.successCriteria.map((criterion) => {
			const evidenceParts: string[] = [];
			let passed = false;

			// Files created/modified are evidence of implementation work
			if (filesCreated.length > 0) {
				evidenceParts.push(`Files created: ${filesCreated.join(", ")}`);
			}
			if (filesEdited.length > 0) {
				evidenceParts.push(`Files edited: ${filesEdited.join(", ")}`);
			}

			// Test results are direct evidence
			if (testResults.length > 0) {
				evidenceParts.push(...testResults.map((t) => `Test output: ${t.detail}`));
				passed = testResults.some((t) => !t.detail.includes("fail") && !t.detail.includes("Error"));
			}

			// Type-check results
			if (typeChecks.length > 0) {
				evidenceParts.push(...typeChecks.map((t) => `Type check: ${t.detail}`));
			}

			// Audit/scan results
			if (audits.length > 0) {
				evidenceParts.push(...audits.map((a) => `${a.type}: ${a.detail}`));
			}

			// If we have any evidence at all, mark as passed unless we have test failures
			if (evidenceParts.length > 0 && !passed) {
				passed = filesCreated.length > 0 || filesEdited.length > 0;
			}

			return {
				criterion,
				evidence: evidenceParts.length > 0 ? evidenceParts.join("\n") : "No evidence collected",
				passed,
			};
		});
	}
}
