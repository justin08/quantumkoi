export enum AgentRole {
	Architect = "architect",
	Backend = "backend",
	Frontend = "frontend",
	QA = "qa",
	Security = "security",
	DevOps = "devops",
}

export enum TaskStatus {
	Pending = "pending",
	Blocked = "blocked",
	Assigned = "assigned",
	InProgress = "in_progress",
	Review = "review",
	Completed = "completed",
	Failed = "failed",
}

export enum Priority {
	P0 = 0,
	P1 = 1,
	P2 = 2,
}

export type SessionId = string & { __brand: "SessionId" };
export type TaskId = string & { __brand: "TaskId" };
export type AgentId = string & { __brand: "AgentId" };
export type ContentHash = string & { __brand: "ContentHash" };
export type AnchorHash = string & { __brand: "AnchorHash" };
