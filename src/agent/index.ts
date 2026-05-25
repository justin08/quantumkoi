import { randomUUID } from "node:crypto";
import { createChildLogger } from "../core/logger";
import type { AgentId, AgentRole } from "../types/core";
import type { AgentConfig, AgentContext, AgentCompletion } from "../types/agent";
import type { TaskNode } from "../types/task";
import type { LLMProvider } from "../types/llm";
import type { Skill } from "../types/skill";
import type { CodeIntelEngine } from "../code-intel/index";
import type { MemoryEngine } from "../memory/index";
import { BaseAgent, type MessageHandler } from "./base";
import { ArchitectAgent } from "./roles/architect";
import { BackendAgent, FrontendAgent, QAAgent, SecurityAgent, DevOpsAgent } from "./roles/backend";
import { createWorktree, destroyWorktree, type WorktreeInfo } from "./sandbox";
import { buildAgentContext } from "./context";

const log = createChildLogger("agent:manager");

export interface AgentInstance {
	agent: BaseAgent;
	worktree: WorktreeInfo;
	status: "running" | "completed" | "failed";
	completion?: AgentCompletion;
}

export class AgentManager {
	private agents = new Map<string, AgentInstance>();
	private projectRoot: string;
	private qkDir: string;
	private llmProvider: LLMProvider;
	private messageHandler: MessageHandler;
	private codeIntel?: CodeIntelEngine;
	private memory?: MemoryEngine;

	constructor(
		projectRoot: string,
		qkDir: string,
		llmProvider: LLMProvider,
		messageHandler: MessageHandler,
		codeIntel?: CodeIntelEngine,
		memory?: MemoryEngine,
	) {
		this.projectRoot = projectRoot;
		this.qkDir = qkDir;
		this.llmProvider = llmProvider;
		this.messageHandler = messageHandler;
		this.codeIntel = codeIntel;
		this.memory = memory;
	}

	async spawn(
		role: AgentRole,
		task: TaskNode,
		config: AgentConfig,
		skills: Skill[] = [],
	): Promise<AgentId> {
		const agentId = randomUUID() as AgentId;

		// Create isolated worktree
		const worktree = createWorktree(this.projectRoot, this.qkDir, agentId);

		// Build context
		const context = buildAgentContext(role, task, {
			worktreePath: worktree.path,
			branchName: worktree.branch,
			codeIntel: this.codeIntel,
			memory: this.memory,
		});
		// Override with our generated ID
		(context as { agentId: AgentId }).agentId = agentId;

		// Instantiate the right agent class
		const agent = this.createAgent(role, config, context);

		this.agents.set(agentId, {
			agent,
			worktree,
			status: "running",
		});

		log.info({ agentId, role, task: task.title }, "Agent spawned");

		// Execute asynchronously
		agent
			.execute(skills)
			.then((completion) => {
				const instance = this.agents.get(agentId);
				if (instance) {
					instance.status = "completed";
					instance.completion = completion;
				}
			})
			.catch((err) => {
				log.error({ agentId, error: err }, "Agent execution failed");
				const instance = this.agents.get(agentId);
				if (instance) {
					instance.status = "failed";
				}
			});

		return agentId;
	}

	getStatus(agentId: AgentId): AgentInstance | undefined {
		return this.agents.get(agentId);
	}

	async waitForCompletion(agentId: AgentId, timeoutMs = 300000): Promise<AgentCompletion | null> {
		const deadline = Date.now() + timeoutMs;

		while (Date.now() < deadline) {
			const instance = this.agents.get(agentId);
			if (!instance) return null;

			if (instance.status === "completed") return instance.completion!;
			if (instance.status === "failed") return null;

			await new Promise((r) => setTimeout(r, 500));
		}

		return null;
	}

	terminate(agentId: AgentId): void {
		const instance = this.agents.get(agentId);
		if (!instance) return;

		destroyWorktree(this.projectRoot, agentId, this.qkDir);
		this.agents.delete(agentId);

		log.info({ agentId }, "Agent terminated");
	}

	terminateAll(): void {
		for (const [agentId] of this.agents) {
			this.terminate(agentId as AgentId);
		}
	}

	getActiveCount(): number {
		return Array.from(this.agents.values()).filter((a) => a.status === "running").length;
	}

	private createAgent(
		role: AgentRole,
		config: AgentConfig,
		context: AgentContext,
	): BaseAgent {
		switch (role) {
			case "architect":
				return new ArchitectAgent(config, context, this.llmProvider, this.messageHandler);
			case "backend":
				return new BackendAgent(config, context, this.llmProvider, this.messageHandler);
			case "frontend":
				return new FrontendAgent(config, context, this.llmProvider, this.messageHandler);
			case "qa":
				return new QAAgent(config, context, this.llmProvider, this.messageHandler);
			case "security":
				return new SecurityAgent(config, context, this.llmProvider, this.messageHandler);
			case "devops":
				return new DevOpsAgent(config, context, this.llmProvider, this.messageHandler);
			default:
				throw new Error(`Unknown agent role: ${role}`);
		}
	}
}

export { BaseAgent } from "./base";
export { ArchitectAgent } from "./roles/architect";
export { BackendAgent, FrontendAgent, QAAgent, SecurityAgent, DevOpsAgent } from "./roles/backend";
export { createWorktree, destroyWorktree, mergeWorktree } from "./sandbox";
export { buildAgentContext } from "./context";
export { buildSystemPrompt } from "./prompt-builder";
export { getGuardrailsText } from "./guardrails";
