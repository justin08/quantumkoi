import { GoogleGenAI, type Content, type Part, type FunctionDeclaration, type Tool } from "@google/genai";
import { BaseLLMProvider, chatWithRetry } from "./base";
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
		yield* chatWithRetry(this, this._chat, request);
	}

	private async *_chat(request: CompletionRequest): AsyncGenerator<CompletionChunk> {
		const contents: Content[] = this.buildContents(request);

		// Build tool declarations for Gemini
		const tools: Tool[] | undefined = request.tools && request.tools.length > 0
			? [{
				functionDeclarations: request.tools.map((t): FunctionDeclaration => ({
					name: t.name,
					description: t.description,
					parameters: t.inputSchema as FunctionDeclaration["parameters"],
				})),
			}]
			: undefined;

		try {
			const response = await this.client.models.generateContentStream({
				model: request.model,
				contents,
				config: {
					systemInstruction: request.systemPrompt,
					maxOutputTokens: request.maxTokens,
					temperature: request.temperature,
					...(tools ? { tools } : {}),
				},
			});

			let inputTokens = 0;
			let outputTokens = 0;

			for await (const chunk of response) {
				// Handle text content
				const text = chunk.text;
				if (text) {
					yield { type: "text", text };
				}

				// Handle function calls (tool use)
				const candidates = chunk.candidates;
				if (candidates && candidates.length > 0) {
					const parts = candidates[0].content?.parts;
					if (parts) {
						for (const part of parts) {
							if (part.functionCall) {
								const callId = `gemini_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
								const name = part.functionCall.name ?? "";
								const args = JSON.stringify(part.functionCall.args ?? {});

								yield {
									type: "tool_use_start",
									toolCallId: callId,
									toolName: name,
								};
								yield {
									type: "tool_use_input",
									toolCallId: callId,
									toolInput: args,
								};
								yield {
									type: "tool_use_end",
									toolCallId: callId,
									toolName: name,
									toolInput: args,
								};
							}
						}
					}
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

	private buildContents(request: CompletionRequest): Content[] {
		const contents: Content[] = [];

		for (const m of request.messages) {
			if (m.role === "user") {
				contents.push({
					role: "user",
					parts: [{ text: typeof m.content === "string" ? m.content : JSON.stringify(m.content) }],
				});
			} else if (m.role === "assistant") {
				if (typeof m.content === "string") {
					contents.push({ role: "model", parts: [{ text: m.content }] });
				} else {
					// ContentBlock[] — convert tool_use to functionCall parts
					const parts: Part[] = [];
					for (const block of m.content) {
						if (block.type === "text" && block.text) {
							parts.push({ text: block.text });
						} else if (block.type === "tool_use" && block.toolName) {
							parts.push({
								functionCall: { name: block.toolName, args: block.toolInput ?? {} },
							});
						}
					}
					contents.push({ role: "model", parts });
				}
			} else if (m.role === "tool") {
				// Tool results → functionResponse parts in a user message
				contents.push({
					role: "user",
					parts: [{
						functionResponse: {
							name: m.name || "unknown",
							response: { result: typeof m.content === "string" ? m.content : JSON.stringify(m.content) },
						},
					}],
				});
			}
		}

		return contents;
	}
}
