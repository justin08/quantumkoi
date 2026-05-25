import { randomUUID } from "node:crypto";
import { createChildLogger } from "../core/logger";
import { loadConfig } from "../core/config";
import { findProjectRoot } from "../core/project";
import { AgentManager } from "../agent/index";
import { ArchitectAgent } from "../agent/roles/architect";
import { buildAgentContext } from "../agent/context";
import { SessionManager, SessionRecorder } from "../session/index";
import { MemoryEngine } from "../memory/index";
import { SkillManager } from "../skills/index";
import { CodeIntelEngine } from "../code-intel/index";
import { Scheduler, type SchedulerResult } from "./scheduler";
import { Communicator } from "./communicator";
import { parseArchitectOutput, buildTaskDAG } from "./planner";
import { mergeMultipleAgents } from "./merger";
import type { AgentMessage, AgentConfig, AgentCompletion } from "../types/agent";
import type { AgentRole, AgentId, TaskId, SessionId, TaskStatus } from "../types/core";
import type { TaskNode } from "../types/task";
import type { SessionEvent, EventType } from "../types/session";
import type { LLMProvider } from "../types/llm";

const log = createChildLogger("orchestrator");

export interface OrchestratorOptions {
	maxParallelAgents?: number;
	dryRun?: boolean;
	detailLevel?: "dev" | "lead" | "exec";
}

export interface OrchestratorResult {
	sessionId: SessionId;
	success: boolean;
	completed: string[];
	failed: string[];
	completions: Map<string, AgentCompletion>;
	duration: number;
}

export class Orchestrator {
	private projectRoot: string;
	private qkDir: string;
	private sessionManager: SessionManager;
	private memory: MemoryEngine;
	private skills: SkillManager;
	private codeIntel: CodeIntelEngine;
	private communicator: Communicator;
	private llmProvider: LLMProvider;
	private eventListeners = new Map<string, Array<(event: Omit<SessionEvent, "sessionId" | "eventId">) => void>>();

	constructor(llmProvider: LLMProvider) {
		const { root, qkDir } = findProjectRoot();
		const config = loadConfig();

		this.projectRoot = root;
		this.qkDir = qkDir;
		this.llmProvider = llmProvider;
		this.sessionManager = new SessionManager(qkDir);
		this.memory = new MemoryEngine(qkDir);
		this.codeIntel = new CodeIntelEngine(qkDir, root, config.code_intel.exclude);
		this.communicator = new Communicator();

		// Load skills
		const builtInDir = new URL("../skills/built-in", import.meta.url).pathname;
		this.skills = new SkillManager(builtInDir, `${root}/skills`);
		this.skills.loadAll();
	}

	onEvent(type: string, callback: (event: Omit<SessionEvent, "sessionId" | "eventId">) => void): void {
		const listeners = this.eventListeners.get(type) || [];
		listeners.push(callback);
		this.eventListeners.set(type, listeners);
	}

	private emitEvent(event: Omit<SessionEvent, "sessionId" | "eventId">): void {
		const listeners = this.eventListeners.get(event.type) || [];
		for (const cb of listeners) {
			try {
				cb(event);
			} catch {
				// Don't let listener errors break the orchestrator
			}
		}
	}

	async run(prompt: string, options: OrchestratorOptions = {}): Promise<OrchestratorResult> {
		const startTime = Date.now();

		log.info({ prompt, options }, "Orchestrator run started");

		// Start session recording
		const recorder = this.sessionManager.startSession(prompt);
		const sessionId = recorder.sessionId;

		// Forward recorded events to external listeners
		recorder.onRecord((event) => this.emitEvent(event));

		try {
			// Step 1: Create agent manager
			const agentManager = new AgentManager(
				this.projectRoot,
				this.qkDir,
				this.llmProvider,
				(msg: AgentMessage) => this.communicator.handleMessage(msg),
				this.codeIntel,
				this.memory,
			);

			// Fast path: simple tasks skip architect decomposition entirely
			if (this.isSimpleTask(prompt) && !options.dryRun) {
				log.info("Simple task detected — running single agent");
				return await this.runSingleAgent(prompt, agentManager, recorder, sessionId, startTime);
			}

			// Step 2: Run Architect agent to produce task plan
			recorder.record({
				type: "task_created",
				timestamp: Date.now(),
				data: { phase: "planning", prompt },
			});

			log.info("Running Architect agent for task planning");

			const architectOutput = await this.runArchitect(prompt, agentManager);

			if (options.dryRun) {
				log.info("Dry run — plan generated but not executed");
				this.sessionManager.endSession(sessionId);
				return {
					sessionId,
					success: true,
					completed: [],
					failed: [],
					completions: new Map(),
					duration: Date.now() - startTime,
				};
			}

			// Step 3: Build DAG from architect output
			const plan = parseArchitectOutput(architectOutput);
			const dag = buildTaskDAG(plan);

			recorder.record({
				type: "task_created",
				timestamp: Date.now(),
				data: {
					taskCount: plan.tasks.length,
					parallelism: dag.getParallelism(),
					criticalPath: dag.getCriticalPath(),
				},
			});

			// Step 4: Execute DAG with scheduler
			const allSkills = this.skills.getAllSkills();
			const scheduler = new Scheduler(agentManager, recorder, allSkills, {
				maxParallelAgents: options.maxParallelAgents || 4,
			});

			const result = await scheduler.execute(dag);

			// Step 5: Merge results
			const completionsWithAgents = new Map<string, { agentId: AgentId; completion: AgentCompletion }>();
			for (const [taskId, completion] of result.completions) {
				completionsWithAgents.set(taskId, {
					agentId: completion.agentId,
					completion,
				});
			}

			if (completionsWithAgents.size > 0) {
				await mergeMultipleAgents(this.projectRoot, this.qkDir, completionsWithAgents, dag, recorder);
			}

			// Step 6: Record session end
			const success = result.failed.length === 0;
			this.sessionManager.endSession(sessionId, success ? "completed" : "failed");

			// Step 7: Extract lessons
			this.memory.writeContextFile();

			const duration = Date.now() - startTime;
			log.info(
				{ sessionId, success, completed: result.completed.length, failed: result.failed.length, duration },
				"Orchestrator run completed",
			);

			return {
				sessionId,
				success,
				completed: result.completed,
				failed: result.failed,
				completions: result.completions,
				duration,
			};
		} catch (err) {
			log.error({ sessionId, error: err }, "Orchestrator run failed");
			this.sessionManager.endSession(sessionId, "failed");

			return {
				sessionId,
				success: false,
				completed: [],
				failed: [],
				completions: new Map(),
				duration: Date.now() - startTime,
			};
		}
	}

	private async runArchitect(prompt: string, agentManager: AgentManager): Promise<string> {
		const config = loadConfig();

		// Use the default model for the architect — extended thinking models
		// (like opus) have restrictions (no temperature, no prefill) that
		// complicate tool-use flows. Sonnet handles planning well.
		const architectModel = config.llm.architect_model.includes("opus")
			? config.llm.default_model
			: config.llm.architect_model;

		const architectConfig: AgentConfig = {
			role: "architect" as AgentRole,
			model: architectModel,
			systemPromptTemplate: "",
			skills: [],
			maxTokens: 4096,
			temperature: 0.3,
			tools: ["read_file", "list_files", "query_symbols"],
		};

		// Architect doesn't need a worktree — it plans, not codes.
		// Use the project root directly.
		const planningTask: TaskNode = {
			id: "architect-planning" as TaskId,
			title: "Decompose prompt into task DAG",
			description: `Analyze the following request and decompose it into a structured task plan.\n\nUser request: ${prompt}\n\nYou MUST output valid JSON matching this schema:\n{\n  "tasks": [\n    {\n      "id": "t1",\n      "title": "Short task title",\n      "description": "Detailed description",\n      "role": "backend|frontend|qa|security|devops",\n      "dependencies": [],\n      "successCriteria": ["criterion 1"],\n      "artifacts": ["path/to/file.ts"]\n    }\n  ]\n}\n\nMaximize parallelism. Keep tasks focused. Include QA tasks.`,
			assignedRole: "architect" as AgentRole,
			status: "in_progress" as TaskStatus,
			dependencies: [],
			dependents: [],
			successCriteria: ["Produce a valid JSON task plan"],
			artifacts: [],
			createdAt: Date.now(),
			startedAt: Date.now(),
		};

		const context = buildAgentContext("architect" as AgentRole, planningTask, {
			worktreePath: this.projectRoot,
			branchName: "main",
			codeIntel: this.codeIntel,
			memory: this.memory,
		});

		const architect = new ArchitectAgent(
			architectConfig,
			context,
			this.llmProvider,
			async (msg: AgentMessage) => {
				// Architect messages go to the communicator but we don't need to act on them
				log.debug({ msg }, "Architect agent message");
			},
		);

		log.info("Executing Architect agent");
		await architect.execute();

		// Extract the JSON plan from the architect's last response
		const responseText = architect.getLastResponseText();
		if (!responseText) {
			throw new Error("Architect agent produced no output");
		}

		// Extract JSON from the response (it may be wrapped in markdown code fences)
		const jsonMatch = responseText.match(/```(?:json)?\s*\n?([\s\S]*?)\n?```/) ||
			responseText.match(/(\{[\s\S]*"tasks"[\s\S]*\})/);

		if (jsonMatch) {
			return jsonMatch[1].trim();
		}

		// Try the raw response as JSON
		return responseText.trim();
	}

	private isSimpleTask(prompt: string): boolean {
		// Simple tasks: short prompt, single concern, no multi-role keywords
		const wordCount = prompt.split(/\s+/).length;
		if (wordCount > 80) return false;

		const multiRoleKeywords = [
			"and test", "and deploy", "with ci", "with docker",
			"frontend and backend", "full stack", "end to end",
			"security audit", "with monitoring",
		];
		const lower = prompt.toLowerCase();
		const hasMultiRole = multiRoleKeywords.some((k) => lower.includes(k));
		if (hasMultiRole) return false;

		return true;
	}

	private async runSingleAgent(
		prompt: string,
		agentManager: AgentManager,
		recorder: SessionRecorder,
		sessionId: SessionId,
		startTime: number,
	): Promise<OrchestratorResult> {
		const taskId = "single-1" as TaskId;

		const task: TaskNode = {
			id: taskId,
			title: prompt.slice(0, 80),
			description: prompt,
			assignedRole: "backend" as AgentRole,
			status: "in_progress" as TaskStatus,
			dependencies: [],
			dependents: [],
			successCriteria: ["Task completed as described"],
			artifacts: [],
			createdAt: Date.now(),
			startedAt: Date.now(),
		};

		recorder.record({
			type: "agent_spawned",
			timestamp: Date.now(),
			data: { taskId, role: "backend", title: task.title },
		});

		const allSkills = this.skills.getAllSkills();

		const agentId = await agentManager.spawn(
			"backend" as AgentRole,
			task,
			{
				role: "backend" as AgentRole,
				model: "claude-sonnet-4-6",
				systemPromptTemplate: "",
				skills: [],
				maxTokens: 8192,
				temperature: 0.3,
				tools: [],
			},
			allSkills,
		);

		// Wait for agent to complete
		const pollInterval = 1000;
		const timeout = 300000;
		let elapsed = 0;

		while (elapsed < timeout) {
			const status = agentManager.getStatus(agentId);
			if (status?.status === "completed" || status?.status === "failed") {
				const success = status.status === "completed";
				const completions = new Map<string, AgentCompletion>();
				if (status.completion) {
					completions.set(taskId, status.completion);

					// Merge worktree changes back to main branch
					if (success) {
						const { mergeAgentOutput } = await import("./merger");
						await mergeAgentOutput(this.projectRoot, this.qkDir, agentId, status.completion);
					}
				}

				recorder.record({
					type: "task_status_change",
					timestamp: Date.now(),
					agentId,
					data: { taskId, status: status.status },
				});

				agentManager.terminate(agentId);
				this.sessionManager.endSession(sessionId, success ? "completed" : "failed");

				const duration = Date.now() - startTime;
				log.info({ sessionId, success, duration }, "Single-agent run completed");

				return {
					sessionId,
					success,
					completed: success ? [taskId] : [],
					failed: success ? [] : [taskId],
					completions,
					duration,
				};
			}
			await new Promise((r) => setTimeout(r, pollInterval));
			elapsed += pollInterval;
		}

		// Timeout
		agentManager.terminate(agentId);
		this.sessionManager.endSession(sessionId, "failed");
		return {
			sessionId,
			success: false,
			completed: [],
			failed: [taskId],
			completions: new Map(),
			duration: Date.now() - startTime,
		};
	}

	close(): void {
		this.memory.close();
		this.codeIntel.close();
	}
}

export { DAG } from "./dag";
export { parseArchitectOutput, buildTaskDAG } from "./planner";
export { Scheduler } from "./scheduler";
export { Communicator } from "./communicator";
export { mergeAgentOutput, mergeMultipleAgents } from "./merger";
