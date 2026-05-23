import type { AgentId, SessionId, TaskId } from "./core";

export type EventType =
	| "session_start"
	| "session_end"
	| "task_created"
	| "task_status_change"
	| "agent_spawned"
	| "agent_prompt"
	| "agent_response"
	| "tool_call"
	| "tool_result"
	| "edit_applied"
	| "memory_write"
	| "memory_read"
	| "merge_start"
	| "merge_result"
	| "error"
	| "user_input"
	| "compaction";

export interface SessionEvent {
	sessionId: SessionId;
	eventId: string;
	type: EventType;
	timestamp: number;
	agentId?: AgentId;
	taskId?: TaskId;
	data: Record<string, unknown>;
	compacted?: boolean;
	summary?: string;
}

export interface SessionManifest {
	sessionId: SessionId;
	startedAt: number;
	endedAt?: number;
	taskCount: number;
	agentCount: number;
	eventCount: number;
	status: "running" | "completed" | "failed";
	prompt: string;
}
