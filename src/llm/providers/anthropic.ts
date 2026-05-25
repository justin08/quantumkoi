import Anthropic from "@anthropic-ai/sdk";
import { BaseLLMProvider, chatWithRetry } from "./base";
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
		yield* chatWithRetry(this, this._chat, request);
	}

	private async *_chat(request: CompletionRequest): AsyncGenerator<CompletionChunk> {
		const messages = this.buildMessages(request);

		const tools = request.tools?.map((t) => ({
			name: t.name,
			description: t.description,
			input_schema: t.inputSchema as Anthropic.Tool["input_schema"],
		}));

		try {
			// Extended thinking models (opus) don't accept temperature
			const supportsTemperature = !request.model.includes("opus");

			// Use prompt caching: mark the system prompt as cacheable
			// This saves ~90% on input tokens for multi-turn conversations
			const systemPromptBlocks: Anthropic.TextBlockParam[] = [{
				type: "text",
				text: request.systemPrompt,
				cache_control: { type: "ephemeral" },
			}];

			const stream = this.client.messages.stream({
				model: request.model,
				max_tokens: request.maxTokens,
				...(supportsTemperature ? { temperature: request.temperature } : {}),
				system: systemPromptBlocks,
				messages,
				...(tools && tools.length > 0 ? { tools } : {}),
			});

			let currentToolCallId: string | undefined;
			let currentToolName: string | undefined;
			let currentToolInput = "";

			for await (const event of stream) {
				if (event.type === "content_block_start") {
					const block = event.content_block;
					if (block.type === "tool_use") {
						currentToolCallId = block.id;
						currentToolName = block.name;
						currentToolInput = "";
						yield {
							type: "tool_use_start",
							toolCallId: currentToolCallId,
							toolName: currentToolName,
						};
					}
				} else if (event.type === "content_block_delta") {
					const delta = event.delta;
					if ("text" in delta) {
						yield { type: "text", text: delta.text };
					} else if ("partial_json" in delta) {
						currentToolInput += (delta as { partial_json: string }).partial_json;
						yield {
							type: "tool_use_input",
							toolCallId: currentToolCallId,
							toolInput: (delta as { partial_json: string }).partial_json,
						};
					}
				} else if (event.type === "content_block_stop") {
					if (currentToolCallId) {
						yield {
							type: "tool_use_end",
							toolCallId: currentToolCallId,
							toolName: currentToolName,
							toolInput: currentToolInput,
						};
						currentToolCallId = undefined;
						currentToolName = undefined;
						currentToolInput = "";
					}
				}
			}

			const finalMessage = await stream.finalMessage();
			yield {
				type: "done",
				stopReason: finalMessage.stop_reason as CompletionChunk["stopReason"],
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

	private buildMessages(request: CompletionRequest): Anthropic.MessageParam[] {
		const result: Anthropic.MessageParam[] = [];

		for (let i = 0; i < request.messages.length; i++) {
			const m = request.messages[i];

			if (m.role === "user") {
				result.push({
					role: "user",
					content: typeof m.content === "string" ? m.content : JSON.stringify(m.content),
				});
			} else if (m.role === "assistant") {
				if (typeof m.content === "string") {
					result.push({ role: "assistant", content: m.content });
				} else {
					// ContentBlock[] — convert to Anthropic's message param format
					const blocks: Anthropic.ContentBlockParam[] = [];
					for (const block of m.content) {
						if (block.type === "text" && block.text) {
							blocks.push({ type: "text", text: block.text });
						} else if (block.type === "tool_use" && block.toolCallId && block.toolName) {
							blocks.push({
								type: "tool_use",
								id: block.toolCallId,
								name: block.toolName,
								input: block.toolInput ?? {},
							});
						}
					}
					result.push({ role: "assistant", content: blocks });
				}
			} else if (m.role === "tool") {
				// Tool results → Anthropic requires these as tool_result blocks in a user message
				// Collect consecutive tool results into one user message
				const toolResults: Anthropic.ToolResultBlockParam[] = [];
				let j = i;
				while (j < request.messages.length && request.messages[j].role === "tool") {
					const toolMsg = request.messages[j];
					toolResults.push({
						type: "tool_result",
						tool_use_id: toolMsg.toolCallId || "",
						content: typeof toolMsg.content === "string" ? toolMsg.content : JSON.stringify(toolMsg.content),
					});
					j++;
				}
				result.push({ role: "user", content: toolResults });
				// Skip the messages we already consumed (loop will increment i)
				i = j - 1;
			}
		}

		return result;
	}
}
