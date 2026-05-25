import { createChildLogger } from "../core/logger";
import { MODEL_REGISTRY } from "./models";
import type { ModelConfig } from "../types/llm";

const log = createChildLogger("llm:router");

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
