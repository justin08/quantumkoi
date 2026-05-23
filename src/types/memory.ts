export interface Observation {
	id: string;
	content: string;
	source: "agent" | "user" | "system";
	sourceId?: string;
	category: "fact" | "preference" | "lesson" | "pattern" | "error";
	scope: "project" | "user" | "agent";
	confidence: number;
	confirmedCount: number;
	contradictedCount: number;
	createdAt: number;
	lastSeenAt: number;
	tags: string[];
	metadata?: Record<string, unknown>;
}

export interface Lesson {
	id: string;
	sessionId: string;
	outcome: "success" | "failure" | "retry";
	whatHappened: string;
	whyItWorked?: string;
	whyItFailed?: string;
	whatWasFixed?: string;
	agentRole: string;
	tags: string[];
	confidence: number;
	createdAt: number;
}

export type LifecycleEvent =
	| "task_start"
	| "agent_assigned"
	| "tool_invocation"
	| "agent_complete"
	| "merge_complete"
	| "task_failed"
	| "session_end";

export interface LifecycleHook {
	event: LifecycleEvent;
	handler: (context: Record<string, unknown>) => Promise<void>;
}
