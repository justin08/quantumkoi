import type { AgentId, AgentRole, TaskId } from "./core";
import type { TaskNode } from "./task";
import type { HashAnchoredEdit } from "./edit";

export interface AgentConfig {
	role: AgentRole;
	model: string;
	systemPromptTemplate: string;
	skills: string[];
	maxTokens: number;
	temperature: number;
	tools: string[];
}

export interface AgentContext {
	agentId: AgentId;
	role: AgentRole;
	task: TaskNode;
	worktreePath: string;
	branchName: string;
	codeIntelSnapshot: unknown;
	memories: unknown[];
	skills: unknown[];
	guardrails: string;
}

export interface AgentMessage {
	from: AgentId;
	to: "orchestrator";
	type: "progress" | "question" | "dependency_request" | "completion" | "failure";
	taskId: TaskId;
	payload: Record<string, unknown>;
	timestamp: number;
}

export interface AgentCompletion {
	taskId: TaskId;
	agentId: AgentId;
	edits: HashAnchoredEdit[];
	newFiles: Array<{ path: string; content: string }>;
	evidence: Array<{
		criterion: string;
		evidence: string;
		passed: boolean;
	}>;
	tokensUsed: number;
	duration: number;
}
