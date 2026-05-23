import { createChildLogger } from "../core/logger";
import type { ModelConfig } from "../types/llm";

const log = createChildLogger("llm:router");

const MODEL_REGISTRY: ModelConfig[] = [
	// ─── Anthropic ───────────────────────────────────────────────
	{
		id: "claude-opus-4-7",
		provider: "anthropic",
		contextWindow: 1000000,
		maxOutput: 128000,
		costPer1kInput: 0.005,
		costPer1kOutput: 0.025,
		supportsTools: true,
		editFormatPreference: "hash_anchored",
		bestFor: ["planning", "architecture", "complex_reasoning", "agentic_coding"],
	},
	{
		id: "claude-sonnet-4-6",
		provider: "anthropic",
		contextWindow: 1000000,
		maxOutput: 64000,
		costPer1kInput: 0.003,
		costPer1kOutput: 0.015,
		supportsTools: true,
		editFormatPreference: "hash_anchored",
		bestFor: ["code_generation", "review", "testing"],
	},
	{
		id: "claude-haiku-4-5-20251001",
		provider: "anthropic",
		contextWindow: 200000,
		maxOutput: 64000,
		costPer1kInput: 0.001,
		costPer1kOutput: 0.005,
		supportsTools: true,
		editFormatPreference: "hash_anchored",
		bestFor: ["simple_tasks", "formatting", "fast_iteration"],
	},
	// ─── OpenAI ──────────────────────────────────────────────────
	{
		id: "gpt-5.5",
		provider: "openai",
		contextWindow: 200000,
		maxOutput: 100000,
		costPer1kInput: 0.005,
		costPer1kOutput: 0.020,
		supportsTools: true,
		editFormatPreference: "hash_anchored",
		bestFor: ["code_generation", "complex_reasoning", "agentic_coding"],
	},
	{
		id: "gpt-5.4",
		provider: "openai",
		contextWindow: 200000,
		maxOutput: 100000,
		costPer1kInput: 0.003,
		costPer1kOutput: 0.012,
		supportsTools: true,
		editFormatPreference: "hash_anchored",
		bestFor: ["code_generation", "review"],
	},
	{
		id: "gpt-5.4-mini",
		provider: "openai",
		contextWindow: 200000,
		maxOutput: 100000,
		costPer1kInput: 0.0004,
		costPer1kOutput: 0.0016,
		supportsTools: true,
		editFormatPreference: "hash_anchored",
		bestFor: ["simple_tasks", "fast_iteration"],
	},
	{
		id: "o3",
		provider: "openai",
		contextWindow: 200000,
		maxOutput: 100000,
		costPer1kInput: 0.002,
		costPer1kOutput: 0.008,
		supportsTools: true,
		editFormatPreference: "hash_anchored",
		bestFor: ["complex_reasoning", "planning", "architecture"],
	},
	// ─── DeepSeek ────────────────────────────────────────────────
	{
		id: "deepseek-v4-flash",
		provider: "deepseek",
		contextWindow: 1000000,
		maxOutput: 384000,
		costPer1kInput: 0.0001,
		costPer1kOutput: 0.0004,
		supportsTools: true,
		editFormatPreference: "hash_anchored",
		bestFor: ["code_generation", "fast_iteration", "simple_tasks"],
	},
	{
		id: "deepseek-v4-pro",
		provider: "deepseek",
		contextWindow: 1000000,
		maxOutput: 384000,
		costPer1kInput: 0.0003,
		costPer1kOutput: 0.0012,
		supportsTools: true,
		editFormatPreference: "hash_anchored",
		bestFor: ["complex_reasoning", "code_generation", "review"],
	},
	// ─── Kimi / Moonshot ─────────────────────────────────────────
	{
		id: "kimi-k2.6",
		provider: "kimi",
		contextWindow: 1000000,
		maxOutput: 128000,
		costPer1kInput: 0.00095,
		costPer1kOutput: 0.004,
		supportsTools: true,
		editFormatPreference: "hash_anchored",
		bestFor: ["agentic_coding", "code_generation", "complex_reasoning"],
	},
	{
		id: "kimi-k2.5",
		provider: "kimi",
		contextWindow: 1000000,
		maxOutput: 128000,
		costPer1kInput: 0.0006,
		costPer1kOutput: 0.002,
		supportsTools: true,
		editFormatPreference: "hash_anchored",
		bestFor: ["code_generation", "review"],
	},
	// ─── xAI Grok ────────────────────────────────────────────────
	{
		id: "grok-4.3",
		provider: "grok",
		contextWindow: 200000,
		maxOutput: 100000,
		costPer1kInput: 0.003,
		costPer1kOutput: 0.015,
		supportsTools: true,
		editFormatPreference: "hash_anchored",
		bestFor: ["code_generation", "complex_reasoning"],
	},
	// ─── Google Gemini ───────────────────────────────────────────
	{
		id: "gemini-2.5-pro",
		provider: "gemini",
		contextWindow: 1000000,
		maxOutput: 65536,
		costPer1kInput: 0.00125,
		costPer1kOutput: 0.01,
		supportsTools: true,
		editFormatPreference: "hash_anchored",
		bestFor: ["complex_reasoning", "planning", "code_generation"],
	},
	{
		id: "gemini-2.5-flash",
		provider: "gemini",
		contextWindow: 1000000,
		maxOutput: 65536,
		costPer1kInput: 0.00015,
		costPer1kOutput: 0.0006,
		supportsTools: true,
		editFormatPreference: "hash_anchored",
		bestFor: ["fast_iteration", "simple_tasks", "code_generation"],
	},
	{
		id: "gemini-3.5-flash",
		provider: "gemini",
		contextWindow: 1000000,
		maxOutput: 65536,
		costPer1kInput: 0.0002,
		costPer1kOutput: 0.0008,
		supportsTools: true,
		editFormatPreference: "hash_anchored",
		bestFor: ["fast_iteration", "code_generation", "review"],
	},
	// ─── Ollama (local) ──────────────────────────────────────────
	// Ollama models are user-configured; these are common defaults.
	// Actual model depends on what the user has pulled locally.
	{
		id: "qwen3:32b",
		provider: "ollama",
		contextWindow: 128000,
		maxOutput: 32000,
		costPer1kInput: 0,
		costPer1kOutput: 0,
		supportsTools: true,
		editFormatPreference: "hash_anchored",
		bestFor: ["code_generation", "review"],
	},
	{
		id: "llama4:scout",
		provider: "ollama",
		contextWindow: 512000,
		maxOutput: 32000,
		costPer1kInput: 0,
		costPer1kOutput: 0,
		supportsTools: true,
		editFormatPreference: "hash_anchored",
		bestFor: ["code_generation", "review", "planning"],
	},
	{
		id: "deepseek-r1:32b",
		provider: "ollama",
		contextWindow: 128000,
		maxOutput: 32000,
		costPer1kInput: 0,
		costPer1kOutput: 0,
		supportsTools: true,
		editFormatPreference: "hash_anchored",
		bestFor: ["complex_reasoning", "code_generation"],
	},
	{
		id: "codellama:70b",
		provider: "ollama",
		contextWindow: 128000,
		maxOutput: 16000,
		costPer1kInput: 0,
		costPer1kOutput: 0,
		supportsTools: false,
		editFormatPreference: "full_file",
		bestFor: ["code_generation"],
	},
];

export function selectModel(
	taskType: string,
	options?: {
		contextNeeded?: number;
		costSensitive?: boolean;
		preferredProvider?: string;
	},
): ModelConfig {
	let candidates = [...MODEL_REGISTRY];

	// Filter by provider
	if (options?.preferredProvider) {
		const providerCandidates = candidates.filter(
			(m) => m.provider === options.preferredProvider,
		);
		if (providerCandidates.length > 0) {
			candidates = providerCandidates;
		}
	}

	// Filter by context window
	if (options?.contextNeeded) {
		candidates = candidates.filter(
			(m) => m.contextWindow >= options.contextNeeded!,
		);
	}

	// Filter by tool support
	candidates = candidates.filter((m) => m.supportsTools);

	// Score by task type match
	const scored = candidates.map((m) => {
		let score = 0;
		if (m.bestFor.includes(taskType)) score += 10;

		// Cost penalty if cost-sensitive
		if (options?.costSensitive) {
			score -= (m.costPer1kInput + m.costPer1kOutput) * 100;
		}

		return { model: m, score };
	});

	scored.sort((a, b) => b.score - a.score);

	const selected = scored[0]?.model || MODEL_REGISTRY[0];

	log.debug(
		{ taskType, selectedModel: selected.id, candidates: candidates.length },
		"Model selected",
	);

	return selected;
}

export function getModel(modelId: string): ModelConfig | undefined {
	return MODEL_REGISTRY.find((m) => m.id === modelId);
}

export function getAllModels(): ModelConfig[] {
	return [...MODEL_REGISTRY];
}

export function getModelsByProvider(provider: string): ModelConfig[] {
	return MODEL_REGISTRY.filter((m) => m.provider === provider);
}
