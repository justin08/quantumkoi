import { createChildLogger } from "../core/logger";
import { getCostRates } from "./models";

const log = createChildLogger("llm:cost");

export interface TokenUsage {
	model: string;
	inputTokens: number;
	outputTokens: number;
	timestamp: number;
}

export interface CostReport {
	totalInputTokens: number;
	totalOutputTokens: number;
	totalCostUsd: number;
	byModel: Map<string, { inputTokens: number; outputTokens: number; costUsd: number }>;
	byAgent: Map<string, { inputTokens: number; outputTokens: number; costUsd: number }>;
}

export class CostTracker {
	private usage: Array<TokenUsage & { agentId?: string }> = [];
	private costRates = getCostRates();

	track(model: string, inputTokens: number, outputTokens: number, agentId?: string): void {
		this.usage.push({ model, inputTokens, outputTokens, timestamp: Date.now(), agentId });
	}

	getReport(): CostReport {
		const byModel = new Map<string, { inputTokens: number; outputTokens: number; costUsd: number }>();
		const byAgent = new Map<string, { inputTokens: number; outputTokens: number; costUsd: number }>();
		let totalInput = 0;
		let totalOutput = 0;
		let totalCost = 0;

		for (const u of this.usage) {
			const rates = this.costRates.get(u.model);
			if (!rates) {
				log.warn({ model: u.model }, "Unknown model in cost tracker, using zero cost");
			}
			const { input, output } = rates || { input: 0, output: 0 };
			const cost = (u.inputTokens / 1000) * input + (u.outputTokens / 1000) * output;

			totalInput += u.inputTokens;
			totalOutput += u.outputTokens;
			totalCost += cost;

			// By model
			const modelEntry = byModel.get(u.model) || { inputTokens: 0, outputTokens: 0, costUsd: 0 };
			modelEntry.inputTokens += u.inputTokens;
			modelEntry.outputTokens += u.outputTokens;
			modelEntry.costUsd += cost;
			byModel.set(u.model, modelEntry);

			// By agent
			if (u.agentId) {
				const agentEntry = byAgent.get(u.agentId) || { inputTokens: 0, outputTokens: 0, costUsd: 0 };
				agentEntry.inputTokens += u.inputTokens;
				agentEntry.outputTokens += u.outputTokens;
				agentEntry.costUsd += cost;
				byAgent.set(u.agentId, agentEntry);
			}
		}

		return {
			totalInputTokens: totalInput,
			totalOutputTokens: totalOutput,
			totalCostUsd: Math.round(totalCost * 10000) / 10000,
			byModel,
			byAgent,
		};
	}

	reset(): void {
		this.usage = [];
	}
}
