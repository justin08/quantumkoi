import { describe, test, expect } from "bun:test";
import { selectModel, getModel, getAllModels, getModelsByProvider } from "../../../src/llm/router";

describe("LLM Router", () => {
	test("selectModel returns a model for a valid task type", () => {
		const model = selectModel("code_generation");
		expect(model).toBeDefined();
		expect(model.id).toBeTruthy();
		expect(model.supportsTools).toBe(true);
	});

	test("selectModel prefers models matching the task type", () => {
		const planning = selectModel("planning");
		expect(planning.bestFor).toContain("planning");
	});

	test("selectModel filters by preferred provider", () => {
		const model = selectModel("code_generation", { preferredProvider: "openai" });
		expect(model.provider).toBe("openai");
	});

	test("selectModel filters by context window", () => {
		const model = selectModel("code_generation", { contextNeeded: 500000 });
		expect(model.contextWindow).toBeGreaterThanOrEqual(500000);
	});

	test("selectModel with cost-sensitive mode prefers cheaper models", () => {
		const expensive = selectModel("code_generation");
		const cheap = selectModel("code_generation", { costSensitive: true });
		expect(cheap.costPer1kInput + cheap.costPer1kOutput).toBeLessThanOrEqual(
			expensive.costPer1kInput + expensive.costPer1kOutput,
		);
	});

	test("selectModel falls back gracefully for unknown task type", () => {
		const model = selectModel("nonexistent_task_type");
		expect(model).toBeDefined();
		expect(model.id).toBeTruthy();
	});

	test("getModel finds a known model", () => {
		const model = getModel("claude-sonnet-4-6");
		expect(model).toBeDefined();
		expect(model!.provider).toBe("anthropic");
	});

	test("getModel returns undefined for unknown model", () => {
		expect(getModel("nonexistent-model")).toBeUndefined();
	});

	test("getAllModels returns all registered models", () => {
		const models = getAllModels();
		expect(models.length).toBeGreaterThan(10);
	});

	test("getModelsByProvider filters correctly", () => {
		const anthropicModels = getModelsByProvider("anthropic");
		expect(anthropicModels.length).toBe(3);
		expect(anthropicModels.every((m) => m.provider === "anthropic")).toBe(true);

		const ollamaModels = getModelsByProvider("ollama");
		expect(ollamaModels.length).toBeGreaterThan(0);
		expect(ollamaModels.every((m) => m.costPer1kInput === 0)).toBe(true);
	});
});
