import { randomUUID } from "node:crypto";
import type { AgentId, AgentRole } from "../types/core";
import type { AgentContext } from "../types/agent";
import type { TaskNode } from "../types/task";
import type { CodeIntelEngine } from "../code-intel/index";
import type { MemoryEngine } from "../memory/index";
import { createChildLogger } from "../core/logger";

const log = createChildLogger("agent:context");

export interface ContextBuilderOptions {
	worktreePath: string;
	branchName: string;
	codeIntelSnapshot?: unknown;
	memories?: unknown[];
	skills?: unknown[];
	guardrails?: string;
	codeIntel?: CodeIntelEngine;
	memory?: MemoryEngine;
}

export function buildAgentContext(
	role: AgentRole,
	task: TaskNode,
	options: ContextBuilderOptions,
): AgentContext {
	const agentId = randomUUID() as AgentId;

	const context: AgentContext = {
		agentId,
		role,
		task,
		worktreePath: options.worktreePath,
		branchName: options.branchName,
		codeIntelSnapshot: options.codeIntelSnapshot ?? null,
		memories: options.memories ?? [],
		skills: options.skills ?? [],
		guardrails: options.guardrails ?? "",
		codeIntel: options.codeIntel,
		memory: options.memory,
	};

	log.debug({ agentId, role, taskId: task.id }, "Agent context built");

	return context;
}
