import { describe, test, expect } from "bun:test";
import { calculateConfidence } from "../../../src/memory/confidence";

describe("calculateConfidence", () => {
	test("new observation starts at 0.5", () => {
		const conf = calculateConfidence(1, 0, 0);
		expect(conf).toBe(0.5);
	});

	test("confirmed observations increase confidence", () => {
		const c1 = calculateConfidence(1, 0, 0);
		const c2 = calculateConfidence(2, 0, 0);
		const c3 = calculateConfidence(3, 0, 0);

		expect(c2).toBeGreaterThan(c1);
		expect(c3).toBeGreaterThan(c2);
	});

	test("confidence caps at 1.0", () => {
		const conf = calculateConfidence(100, 0, 0);
		expect(conf).toBeLessThanOrEqual(1.0);
	});

	test("contradictions decrease confidence", () => {
		const base = calculateConfidence(2, 0, 0);
		const contradicted = calculateConfidence(2, 2, 0);

		expect(contradicted).toBeLessThan(base);
	});

	test("confidence doesn't go below 0", () => {
		const conf = calculateConfidence(1, 100, 0);
		expect(conf).toBeGreaterThanOrEqual(0);
	});

	test("time decay reduces confidence", () => {
		const fresh = calculateConfidence(2, 0, 0);
		const stale = calculateConfidence(2, 0, 31, 30);

		expect(stale).toBeLessThan(fresh);
	});

	test("no decay within threshold", () => {
		const fresh = calculateConfidence(2, 0, 0, 30);
		const within = calculateConfidence(2, 0, 15, 30);

		expect(within).toBe(fresh);
	});
});
