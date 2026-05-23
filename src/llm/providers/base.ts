import type { LLMProvider, CompletionRequest, CompletionChunk } from "../../types/llm";

export abstract class BaseLLMProvider implements LLMProvider {
	abstract name: string;
	abstract chat(request: CompletionRequest): AsyncGenerator<CompletionChunk>;

	estimateTokens(text: string): number {
		// Rough estimate: ~4 chars per token
		return Math.ceil(text.length / 4);
	}
}
