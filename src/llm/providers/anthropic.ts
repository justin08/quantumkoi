import Anthropic from "@anthropic-ai/sdk";
import { BaseLLMProvider } from "./base";
import type { CompletionRequest, CompletionChunk, ToolDefinition } from "../../types/llm";
import { createChildLogger } from "../../core/logger";

const log = createChildLogger("llm:anthropic");

export class AnthropicProvider extends BaseLLMProvider {
	name = "anthropic";
	private client: Anthropic;

	constructor(apiKey?: string) {
		super();
		this.client = new Anthropic({
			apiKey: apiKey || process.env.ANTHROPIC_API_KEY,
		});
	}

	async *chat(request: CompletionRequest): AsyncGenerator<CompletionChunk> {
		const messages = request.messages.map((m) => ({
			role: m.role as "user" | "assistant",
			content: typeof m.content === "string" ? m.content : JSON.stringify(m.content),
		}));

		const tools = request.tools?.map((t) => ({
			name: t.name,
			description: t.description,
			input_schema: t.inputSchema as Anthropic.Tool["input_schema"],
		}));

		try {
			const stream = this.client.messages.stream({
				model: request.model,
				max_tokens: request.maxTokens,
				temperature: request.temperature,
				system: request.systemPrompt,
				messages,
				...(tools && tools.length > 0 ? { tools } : {}),
			});

			for await (const event of stream) {
				if (event.type === "content_block_delta") {
					const delta = event.delta;
					if ("text" in delta) {
						yield { type: "text", text: delta.text };
					}
				}
			}

			const finalMessage = await stream.finalMessage();
			yield {
				type: "done",
				usage: {
					inputTokens: finalMessage.usage.input_tokens,
					outputTokens: finalMessage.usage.output_tokens,
				},
			};
		} catch (err) {
			log.error({ error: err, model: request.model }, "Anthropic API error");
			throw err;
		}
	}
}
