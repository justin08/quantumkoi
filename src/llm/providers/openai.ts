import OpenAI from "openai";
import { BaseLLMProvider } from "./base";
import type { CompletionRequest, CompletionChunk } from "../../types/llm";
import { createChildLogger } from "../../core/logger";

const log = createChildLogger("llm:openai");

export class OpenAIProvider extends BaseLLMProvider {
	name = "openai";
	private client: OpenAI;

	constructor(apiKey?: string) {
		super();
		this.client = new OpenAI({
			apiKey: apiKey || process.env.OPENAI_API_KEY,
		});
	}

	async *chat(request: CompletionRequest): AsyncGenerator<CompletionChunk> {
		const messages: OpenAI.ChatCompletionMessageParam[] = [
			{ role: "system", content: request.systemPrompt },
			...request.messages.map((m) => ({
				role: m.role as "user" | "assistant",
				content: typeof m.content === "string" ? m.content : JSON.stringify(m.content),
			})),
		];

		const tools = request.tools?.map((t) => ({
			type: "function" as const,
			function: {
				name: t.name,
				description: t.description,
				parameters: t.inputSchema,
			},
		}));

		try {
			const stream = await this.client.chat.completions.create({
				model: request.model,
				max_tokens: request.maxTokens,
				temperature: request.temperature,
				messages,
				...(tools && tools.length > 0 ? { tools } : {}),
				stream: true,
				stream_options: { include_usage: true },
			});

			for await (const chunk of stream) {
				const delta = chunk.choices[0]?.delta;
				if (delta?.content) {
					yield { type: "text", text: delta.content };
				}

				if (chunk.usage) {
					yield {
						type: "done",
						usage: {
							inputTokens: chunk.usage.prompt_tokens,
							outputTokens: chunk.usage.completion_tokens ?? 0,
						},
					};
				}
			}
		} catch (err) {
			log.error({ error: err, model: request.model }, "OpenAI API error");
			throw err;
		}
	}
}
