import OpenAI from "openai";
import { BaseLLMProvider } from "./base";
import type { CompletionRequest, CompletionChunk } from "../../types/llm";
import { createChildLogger } from "../../core/logger";

/**
 * Generic OpenAI-compatible provider.
 * Works with any API that implements the OpenAI chat completions spec:
 * OpenAI, DeepSeek, Kimi/Moonshot, xAI Grok, Ollama, Together, Groq, etc.
 */
export class OpenAICompatibleProvider extends BaseLLMProvider {
	name: string;
	private client: OpenAI;
	private log: ReturnType<typeof createChildLogger>;

	constructor(options: {
		name: string;
		apiKey?: string;
		baseURL: string;
	}) {
		super();
		this.name = options.name;
		this.log = createChildLogger(`llm:${options.name}`);

		this.client = new OpenAI({
			apiKey: options.apiKey || "not-needed",
			baseURL: options.baseURL,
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
			this.log.error({ error: err, model: request.model }, `${this.name} API error`);
			throw err;
		}
	}
}
