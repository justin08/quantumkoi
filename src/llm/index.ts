import { createChildLogger } from "../core/logger";
import type { LLMProvider, CompletionRequest, CompletionChunk } from "../types/llm";
import { AnthropicProvider } from "./providers/anthropic";
import { OpenAIProvider } from "./providers/openai";
import { OpenAICompatibleProvider } from "./providers/openai-compatible";
import { GeminiProvider } from "./providers/gemini";
import { selectModel, getModel, getAllModels, getModelsByProvider } from "./router";
import { CostTracker } from "./cost-tracker";

const log = createChildLogger("llm");

export class LLMRouter implements LLMProvider {
	name = "router";
	private providers = new Map<string, LLMProvider>();
	private costTracker = new CostTracker();

	constructor() {
		// --- Native SDK providers ---

		if (process.env.ANTHROPIC_API_KEY) {
			this.providers.set("anthropic", new AnthropicProvider());
			log.info("Anthropic provider registered");
		}

		if (process.env.OPENAI_API_KEY) {
			this.providers.set("openai", new OpenAIProvider());
			log.info("OpenAI provider registered");
		}

		if (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY) {
			this.providers.set("gemini", new GeminiProvider());
			log.info("Google Gemini provider registered");
		}

		// --- OpenAI-compatible providers (same SDK, different base URL) ---

		if (process.env.DEEPSEEK_API_KEY) {
			this.providers.set("deepseek", new OpenAICompatibleProvider({
				name: "deepseek",
				apiKey: process.env.DEEPSEEK_API_KEY,
				baseURL: "https://api.deepseek.com/v1",
			}));
			log.info("DeepSeek provider registered");
		}

		if (process.env.MOONSHOT_API_KEY) {
			this.providers.set("kimi", new OpenAICompatibleProvider({
				name: "kimi",
				apiKey: process.env.MOONSHOT_API_KEY,
				baseURL: "https://api.moonshot.ai/v1",
			}));
			log.info("Kimi/Moonshot provider registered");
		}

		if (process.env.XAI_API_KEY) {
			this.providers.set("grok", new OpenAICompatibleProvider({
				name: "grok",
				apiKey: process.env.XAI_API_KEY,
				baseURL: "https://api.x.ai/v1",
			}));
			log.info("xAI Grok provider registered");
		}

		// --- Local models ---

		if (process.env.OLLAMA_BASE_URL || process.env.OLLAMA_ENABLED === "true") {
			const baseURL = process.env.OLLAMA_BASE_URL || "http://localhost:11434/v1";
			this.providers.set("ollama", new OpenAICompatibleProvider({
				name: "ollama",
				apiKey: "ollama",
				baseURL,
			}));
			log.info({ baseURL }, "Ollama provider registered");
		}

		if (this.providers.size === 0) {
			log.warn(
				"No LLM providers configured. Set one or more API keys:\n" +
				"  ANTHROPIC_API_KEY, OPENAI_API_KEY, DEEPSEEK_API_KEY,\n" +
				"  MOONSHOT_API_KEY, XAI_API_KEY, GEMINI_API_KEY,\n" +
				"  or OLLAMA_ENABLED=true for local models",
			);
		}
	}

	/**
	 * Register any OpenAI-compatible provider at runtime.
	 */
	registerProvider(name: string, baseURL: string, apiKey?: string): void {
		this.providers.set(name, new OpenAICompatibleProvider({ name, baseURL, apiKey }));
		log.info({ provider: name, baseURL }, "Custom provider registered");
	}

	async *chat(request: CompletionRequest): AsyncGenerator<CompletionChunk> {
		const modelConfig = getModel(request.model);
		const providerName = modelConfig?.provider || this.guessProvider(request.model);
		const provider = this.providers.get(providerName);

		if (!provider) {
			throw new Error(
				`No provider available for model ${request.model} (provider: ${providerName}). ` +
				`Available: ${this.getAvailableProviders().join(", ") || "none"}`,
			);
		}

		log.debug({ model: request.model, provider: providerName }, "Routing LLM request");

		for await (const chunk of provider.chat(request)) {
			if (chunk.usage) {
				this.costTracker.track(
					request.model,
					chunk.usage.inputTokens,
					chunk.usage.outputTokens,
				);
			}
			yield chunk;
		}
	}

	estimateTokens(text: string): number {
		return Math.ceil(text.length / 4);
	}

	getCostReport() {
		return this.costTracker.getReport();
	}

	getAvailableProviders(): string[] {
		return Array.from(this.providers.keys());
	}

	hasProvider(name: string): boolean {
		return this.providers.has(name);
	}

	private guessProvider(modelId: string): string {
		if (modelId.startsWith("claude-")) return "anthropic";
		if (modelId.startsWith("gpt-") || modelId.startsWith("o3") || modelId.startsWith("o4")) return "openai";
		if (modelId.startsWith("deepseek")) return "deepseek";
		if (modelId.startsWith("kimi") || modelId.startsWith("moonshot")) return "kimi";
		if (modelId.startsWith("grok")) return "grok";
		if (modelId.startsWith("gemini")) return "gemini";
		if (this.providers.has("ollama")) return "ollama";

		const first = this.providers.keys().next();
		return first.done ? "anthropic" : first.value;
	}
}

export { AnthropicProvider } from "./providers/anthropic";
export { OpenAIProvider } from "./providers/openai";
export { OpenAICompatibleProvider } from "./providers/openai-compatible";
export { GeminiProvider } from "./providers/gemini";
export { selectModel, getModel, getAllModels, getModelsByProvider } from "./router";
export { CostTracker } from "./cost-tracker";
