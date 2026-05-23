import { GoogleGenAI, type Content } from "@google/genai";
import { BaseLLMProvider } from "./base";
import type { CompletionRequest, CompletionChunk } from "../../types/llm";
import { createChildLogger } from "../../core/logger";

const log = createChildLogger("llm:gemini");

export class GeminiProvider extends BaseLLMProvider {
	name = "gemini";
	private client: GoogleGenAI;

	constructor(apiKey?: string) {
		super();
		this.client = new GoogleGenAI({
			apiKey: apiKey || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY,
		});
	}

	async *chat(request: CompletionRequest): AsyncGenerator<CompletionChunk> {
		const contents: Content[] = request.messages.map((m) => ({
			role: m.role === "assistant" ? "model" : "user",
			parts: [{ text: typeof m.content === "string" ? m.content : JSON.stringify(m.content) }],
		}));

		try {
			const response = await this.client.models.generateContentStream({
				model: request.model,
				contents,
				config: {
					systemInstruction: request.systemPrompt,
					maxOutputTokens: request.maxTokens,
					temperature: request.temperature,
				},
			});

			let inputTokens = 0;
			let outputTokens = 0;

			for await (const chunk of response) {
				const text = chunk.text;
				if (text) {
					yield { type: "text", text };
				}

				if (chunk.usageMetadata) {
					inputTokens = chunk.usageMetadata.promptTokenCount ?? 0;
					outputTokens = chunk.usageMetadata.candidatesTokenCount ?? 0;
				}
			}

			yield {
				type: "done",
				usage: { inputTokens, outputTokens },
			};
		} catch (err) {
			log.error({ error: err, model: request.model }, "Gemini API error");
			throw err;
		}
	}
}
