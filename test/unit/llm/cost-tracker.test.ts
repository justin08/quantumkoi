import { describe, test, expect } from "bun:test";
import { CostTracker } from "../../../src/llm/cost-tracker";

describe("CostTracker", () => {
	test("track and getReport basic usage", () => {
		const tracker = new CostTracker();
		tracker.track("claude-sonnet-4-6", 1000, 500);

		const report = tracker.getReport();
		expect(report.totalInputTokens).toBe(1000);
		expect(report.totalOutputTokens).toBe(500);
		expect(report.totalCostUsd).toBeGreaterThan(0);
	});

	test("tracks by model", () => {
		const tracker = new CostTracker();
		tracker.track("claude-sonnet-4-6", 1000, 500);
		tracker.track("gpt-5.4", 2000, 1000);

		const report = tracker.getReport();
		expect(report.byModel.size).toBe(2);
		expect(report.byModel.get("claude-sonnet-4-6")!.inputTokens).toBe(1000);
		expect(report.byModel.get("gpt-5.4")!.inputTokens).toBe(2000);
	});

	test("tracks by agent", () => {
		const tracker = new CostTracker();
		tracker.track("claude-sonnet-4-6", 1000, 500, "agent-1");
		tracker.track("claude-sonnet-4-6", 2000, 1000, "agent-2");

		const report = tracker.getReport();
		expect(report.byAgent.size).toBe(2);
		expect(report.byAgent.get("agent-1")!.inputTokens).toBe(1000);
		expect(report.byAgent.get("agent-2")!.inputTokens).toBe(2000);
	});

	test("unknown model uses zero cost", () => {
		const tracker = new CostTracker();
		tracker.track("some-unknown-model", 1000, 500);

		const report = tracker.getReport();
		expect(report.totalCostUsd).toBe(0);
	});

	test("Ollama models have zero cost", () => {
		const tracker = new CostTracker();
		tracker.track("qwen3:32b", 10000, 5000);

		const report = tracker.getReport();
		expect(report.totalCostUsd).toBe(0);
	});

	test("reset clears all usage", () => {
		const tracker = new CostTracker();
		tracker.track("claude-sonnet-4-6", 1000, 500);
		tracker.reset();

		const report = tracker.getReport();
		expect(report.totalInputTokens).toBe(0);
		expect(report.totalOutputTokens).toBe(0);
		expect(report.totalCostUsd).toBe(0);
	});

	test("cost calculation is correct for known model", () => {
		const tracker = new CostTracker();
		// claude-sonnet-4-6: input=0.003/1k, output=0.015/1k
		tracker.track("claude-sonnet-4-6", 1000, 1000);

		const report = tracker.getReport();
		// (1000/1000 * 0.003) + (1000/1000 * 0.015) = 0.018
		expect(report.totalCostUsd).toBe(0.018);
	});
});
