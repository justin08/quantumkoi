import OpenAI from "openai";
import { BaseLLMProvider, chatWithRetry } from "./base";
import type { CompletionRequest, CompletionChunk, StopReason } from "../../types/llm";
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
		yield* chatWithRetry(this, this._chat, request);
	}

	private async *_chat(request: CompletionRequest): AsyncGenerator<CompletionChunk> {
		const messages: OpenAI.ChatCompletionMessageParam[] = [
			{ role: "system", content: request.systemPrompt },
			...this.buildMessages(request),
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

			const activeToolCalls = new Map<number, { id: string; name: string; args: string }>();
			let finishReason: string | null = null;

			for await (const chunk of stream) {
				const delta = chunk.choices[0]?.delta;
				if (delta?.content) {
					yield { type: "text", text: delta.content };
				}

				if (chunk.choices[0]?.finish_reason) {
					finishReason = chunk.choices[0].finish_reason;
				}

				// Handle tool calls
				if (delta?.tool_calls) {
					for (const tc of delta.tool_calls) {
						if (tc.function?.name) {
							const id = tc.id || `call_${tc.index}`;
							activeToolCalls.set(tc.index, { id, name: tc.function.name, args: "" });
							yield {
								type: "tool_use_start",
								toolCallId: id,
								toolName: tc.function.name,
							};
						}
						if (tc.function?.arguments) {
							const active = activeToolCalls.get(tc.index);
							if (active) {
								active.args += tc.function.arguments;
								yield {
									type: "tool_use_input",
									toolCallId: active.id,
									toolInput: tc.function.arguments,
								};
							}
						}
					}
				}

				if (chunk.choices[0]?.finish_reason === "tool_calls") {
					for (const [, active] of activeToolCalls) {
						yield {
							type: "tool_use_end",
							toolCallId: active.id,
							toolName: active.name,
							toolInput: active.args,
						};
					}
					activeToolCalls.clear();
				}

				if (chunk.usage) {
					const stopReason = finishReason === "tool_calls" ? "tool_use"
						: finishReason === "length" ? "max_tokens"
						: "end_turn";
					yield {
						type: "done",
						stopReason: stopReason as CompletionChunk["stopReason"],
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

	private buildMessages(request: CompletionRequest): OpenAI.ChatCompletionMessageParam[] {
		const result: OpenAI.ChatCompletionMessageParam[] = [];

		for (const m of request.messages) {
			if (m.role === "user") {
				result.push({
					role: "user",
					content: typeof m.content === "string" ? m.content : JSON.stringify(m.content),
				});
			} else if (m.role === "assistant") {
				if (typeof m.content === "string") {
					result.push({ role: "assistant", content: m.content });
				} else {
					const textParts = m.content.filter((b) => b.type === "text").map((b) => b.text).join("");
					const toolUseBlocks = m.content.filter((b) => b.type === "tool_use");
					const msg: OpenAI.ChatCompletionAssistantMessageParam = {
						role: "assistant",
						content: textParts || null,
					};
					if (toolUseBlocks.length > 0) {
						msg.tool_calls = toolUseBlocks.map((b) => ({
							id: b.toolCallId || "",
							type: "function" as const,
							function: {
								name: b.toolName || "",
								arguments: JSON.stringify(b.toolInput ?? {}),
							},
						}));
					}
					result.push(msg);
				}
			} else if (m.role === "tool") {
				result.push({
					role: "tool",
					tool_call_id: m.toolCallId || "",
					content: typeof m.content === "string" ? m.content : JSON.stringify(m.content),
				});
			}
		}

		return result;
	}
}
