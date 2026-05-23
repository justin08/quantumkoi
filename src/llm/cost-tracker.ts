import { createChildLogger } from "../core/logger";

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
	private costRates = new Map<string, { input: number; output: number }>([
		// Anthropic
		["claude-opus-4-7", { input: 0.005, output: 0.025 }],
		["claude-sonnet-4-6", { input: 0.003, output: 0.015 }],
		["claude-haiku-4-5-20251001", { input: 0.001, output: 0.005 }],
		// OpenAI
		["gpt-5.5", { input: 0.005, output: 0.020 }],
		["gpt-5.4", { input: 0.003, output: 0.012 }],
		["gpt-5.4-mini", { input: 0.0004, output: 0.0016 }],
		["o3", { input: 0.002, output: 0.008 }],
		// DeepSeek
		["deepseek-v4-flash", { input: 0.0001, output: 0.0004 }],
		["deepseek-v4-pro", { input: 0.0003, output: 0.0012 }],
		// Kimi / Moonshot
		["kimi-k2.6", { input: 0.00095, output: 0.004 }],
		["kimi-k2.5", { input: 0.0006, output: 0.002 }],
		// xAI Grok
		["grok-4.3", { input: 0.003, output: 0.015 }],
		// Google Gemini
		["gemini-2.5-pro", { input: 0.00125, output: 0.01 }],
		["gemini-2.5-flash", { input: 0.00015, output: 0.0006 }],
		["gemini-3.5-flash", { input: 0.0002, output: 0.0008 }],
		// Ollama (local — free)
	]);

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
			const rates = this.costRates.get(u.model) || { input: 0.003, output: 0.015 };
			const cost = (u.inputTokens / 1000) * rates.input + (u.outputTokens / 1000) * rates.output;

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
