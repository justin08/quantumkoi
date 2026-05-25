export interface LLMProvider {
	name: string;
	chat(request: CompletionRequest): AsyncGenerator<CompletionChunk>;
	estimateTokens(text: string): number;
}

export interface CompletionRequest {
	model: string;
	systemPrompt: string;
	messages: ChatMessage[];
	tools?: ToolDefinition[];
	maxTokens: number;
	temperature: number;
	stopSequences?: string[];
}

export interface ChatMessage {
	role: "user" | "assistant" | "tool";
	content: string | ContentBlock[];
	toolCallId?: string;
	name?: string;
}

export interface ContentBlock {
	type: "text" | "tool_use" | "tool_result";
	text?: string;
	toolName?: string;
	toolInput?: Record<string, unknown>;
	toolCallId?: string;
}

export type StopReason = "end_turn" | "tool_use" | "max_tokens" | "stop_sequence";

export interface CompletionChunk {
	type: "text" | "tool_use_start" | "tool_use_input" | "tool_use_end" | "done";
	text?: string;
	toolName?: string;
	toolInput?: string;
	toolCallId?: string;
	usage?: { inputTokens: number; outputTokens: number };
	stopReason?: StopReason;
}

export interface ModelConfig {
	id: string;
	provider: string;
	contextWindow: number;
	maxOutput: number;
	costPer1kInput: number;
	costPer1kOutput: number;
	supportsTools: boolean;
	editFormatPreference: "hash_anchored" | "full_file";
	bestFor: string[];
}

export interface ToolDefinition {
	name: string;
	description: string;
	inputSchema: Record<string, unknown>;
}
