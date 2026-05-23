import type { AgentId, AgentRole, TaskId, TaskStatus } from "./core";

export interface TaskNode {
	id: TaskId;
	title: string;
	description: string;
	assignedRole: AgentRole;
	assignedAgent?: AgentId;
	status: TaskStatus;
	dependencies: TaskId[];
	dependents: TaskId[];
	successCriteria: string[];
	artifacts: string[];
	createdAt: number;
	startedAt?: number;
	completedAt?: number;
	error?: string;
}

export interface TaskDAG {
	id: string;
	rootTaskId: TaskId;
	nodes: Map<TaskId, TaskNode>;
	edges: Map<TaskId, Set<TaskId>>;
}

export interface PlannerOutput {
	dag: TaskDAG;
	estimatedParallelism: number;
	criticalPath: TaskId[];
}
