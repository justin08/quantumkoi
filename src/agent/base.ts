import { randomUUID } from "node:crypto";
import { createChildLogger } from "../core/logger";
import type { AgentId, AgentRole, TaskId } from "../types/core";
import type { AgentConfig, AgentContext, AgentCompletion, AgentMessage } from "../types/agent";
import type { HashAnchoredEdit } from "../types/edit";
import type { CompletionRequest, ChatMessage, LLMProvider, ToolDefinition } from "../types/llm";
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
	protected startTime: number = 0;
	protected tokensUsed: number = 0;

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

		const systemPrompt = buildSystemPrompt(this.config, this.context, skills);

		// Initial user message with the task
		this.conversationHistory.push({
			role: "user",
			content: `Execute the following task:\n\n${this.context.task.description}\n\nSuccess criteria:\n${this.context.task.successCriteria.map((c) => `- ${c}`).join("\n")}`,
		});

		let maxIterations = 20;
		let iteration = 0;

		while (iteration < maxIterations) {
			iteration++;
			log.debug({ agentId: this.agentId, iteration }, "Agent iteration");

			const response = await this.callLLM(systemPrompt);

			if (!response) {
				log.error({ agentId: this.agentId }, "Empty LLM response");
				break;
			}

			// Process the response
			const { text, toolCalls, done } = this.parseResponse(response);

			if (text) {
				this.conversationHistory.push({
					role: "assistant",
					content: text,
				});
			}

			// Handle tool calls
			if (toolCalls.length > 0) {
				for (const call of toolCalls) {
					const result = await this.handleToolCall(call.name, call.input);

					this.conversationHistory.push({
						role: "tool",
						content: result,
						toolCallId: call.id,
						name: call.name,
					});
				}
				continue;
			}

			// Check if the agent considers itself done
			if (done || this.checkCompletion(text || "")) {
				break;
			}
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

	private async callLLM(systemPrompt: string): Promise<string> {
		const request: CompletionRequest = {
			model: this.config.model,
			systemPrompt,
			messages: this.conversationHistory,
			tools: this.getTools(),
			maxTokens: this.config.maxTokens,
			temperature: this.config.temperature,
		};

		let fullText = "";

		for await (const chunk of this.llmProvider.chat(request)) {
			if (chunk.type === "text" && chunk.text) {
				fullText += chunk.text;
			}
			if (chunk.usage) {
				this.tokensUsed += chunk.usage.inputTokens + chunk.usage.outputTokens;
			}
		}

		return fullText;
	}

	private parseResponse(text: string): {
		text: string | null;
		toolCalls: Array<{ id: string; name: string; input: Record<string, unknown> }>;
		done: boolean;
	} {
		// Simple parsing — in practice this would handle structured tool calls from the LLM
		const toolCalls: Array<{ id: string; name: string; input: Record<string, unknown> }> = [];

		// Check for tool call patterns in the text
		const toolCallRegex = /```tool_call\n(\{[\s\S]*?\})\n```/g;
		let match;

		while ((match = toolCallRegex.exec(text)) !== null) {
			try {
				const parsed = JSON.parse(match[1]);
				toolCalls.push({
					id: randomUUID(),
					name: parsed.tool || parsed.name,
					input: parsed.input || parsed,
				});
			} catch {
				// Not a valid tool call
			}
		}

		const done = text.toLowerCase().includes("task complete") || text.toLowerCase().includes("all criteria met");

		return {
			text: text.replace(toolCallRegex, "").trim() || null,
			toolCalls,
			done,
		};
	}

	private async handleToolCall(
		name: string,
		input: Record<string, unknown>,
	): Promise<string> {
		log.debug({ agentId: this.agentId, tool: name }, "Handling tool call");

		switch (name) {
			case "read_file":
				return this.toolReadFile(input.path as string);
			case "list_files":
				return this.toolListFiles(input.path as string);
			case "write_file":
				return this.toolWriteFile(input.path as string, input.content as string);
			case "run_command":
				return this.toolRunCommand(input.command as string);
			case "query_symbols":
				return this.toolQuerySymbols(input.query as string);
			case "retain":
				return this.toolRetain(input.fact as string);
			case "recall":
				return this.toolRecall(input.query as string);
			default:
				return `Unknown tool: ${name}`;
		}
	}

	private toolReadFile(path: string): string {
		try {
			const { readFileSync } = require("node:fs");
			const fullPath = require("node:path").join(this.context.worktreePath, path);
			return readFileSync(fullPath, "utf-8");
		} catch (err) {
			return `Error reading file: ${err instanceof Error ? err.message : String(err)}`;
		}
	}

	private toolListFiles(path: string): string {
		try {
			const { readdirSync } = require("node:fs");
			const fullPath = require("node:path").join(this.context.worktreePath, path || ".");
			const entries = readdirSync(fullPath, { withFileTypes: true });
			return entries
				.map((e: { isDirectory: () => boolean; name: string }) =>
					`${e.isDirectory() ? "d" : "f"} ${e.name}`,
				)
				.join("\n");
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
		const allowed = ["ls", "cat", "find", "grep", "wc", "head", "tail", "echo", "pwd", "npm test", "bun test", "npx", "tsc"];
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
			return output.slice(0, 10000); // Limit output size
		} catch (err) {
			return `Command failed: ${err instanceof Error ? err.message : String(err)}`;
		}
	}

	private toolQuerySymbols(query: string): string {
		// Stub — will be connected to CodeIntelEngine
		return `Symbol query not yet connected: ${query}`;
	}

	private toolRetain(fact: string): string {
		// Stub — will be connected to MemoryEngine
		return `Retained: ${fact}`;
	}

	private toolRecall(query: string): string {
		// Stub — will be connected to MemoryEngine
		return `No memories found for: ${query}`;
	}

	private checkCompletion(responseText: string): boolean {
		// Check if the response indicates completion
		return (
			responseText.includes("TASK_COMPLETE") ||
			responseText.includes("All success criteria met")
		);
	}

	private collectEvidence(): AgentCompletion["evidence"] {
		// Stub — agents will populate this during execution
		return this.context.task.successCriteria.map((criterion) => ({
			criterion,
			evidence: "Pending verification",
			passed: false,
		}));
	}
}
