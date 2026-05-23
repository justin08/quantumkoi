import { createChildLogger } from "../core/logger";
import { loadConfig } from "../core/config";
import { findProjectRoot } from "../core/project";
import { AgentManager } from "../agent/index";
import { SessionManager, SessionRecorder } from "../session/index";
import { MemoryEngine } from "../memory/index";
import { SkillManager } from "../skills/index";
import { CodeIntelEngine } from "../code-intel/index";
import { Scheduler, type SchedulerResult } from "./scheduler";
import { Communicator } from "./communicator";
import { parseArchitectOutput, buildTaskDAG } from "./planner";
import { mergeMultipleAgents } from "./merger";
import type { AgentMessage, AgentCompletion } from "../types/agent";
import type { AgentRole, AgentId, SessionId } from "../types/core";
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

	async run(prompt: string, options: OrchestratorOptions = {}): Promise<OrchestratorResult> {
		const startTime = Date.now();

		log.info({ prompt, options }, "Orchestrator run started");

		// Start session recording
		const recorder = this.sessionManager.startSession(prompt);
		const sessionId = recorder.sessionId;

		try {
			// Step 1: Create agent manager
			const agentManager = new AgentManager(
				this.projectRoot,
				this.qkDir,
				this.llmProvider,
				(msg: AgentMessage) => this.communicator.handleMessage(msg),
			);

			// Step 2: Run Architect agent to produce task plan
			recorder.record({
				type: "task_created",
				timestamp: Date.now(),
				data: { phase: "planning", prompt },
			});

			log.info("Running Architect agent for task planning");

			// For now, we'll create a simple plan directly
			// In full implementation, the Architect agent would produce this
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
				await mergeMultipleAgents(this.projectRoot, this.qkDir, completionsWithAgents);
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
		// Stub: In full implementation, this spawns the Architect agent
		// and waits for its structured output
		// For now, return a minimal single-task plan
		return JSON.stringify({
			tasks: [
				{
					id: "t1",
					title: prompt,
					description: prompt,
					role: "backend",
					dependencies: [],
					successCriteria: ["Task completed as described"],
					artifacts: [],
				},
			],
		});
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
