import { describe, test, expect } from "bun:test";
import { shouldCompact, compactMessages } from "../../../src/session/compactor";
import type { ChatMessage } from "../../../src/types/llm";

describe("shouldCompact", () => {
	test("returns false for small conversations", () => {
		const messages: ChatMessage[] = [
			{ role: "user", content: "Hello" },
			{ role: "assistant", content: "Hi there" },
		];
		expect(shouldCompact(messages, 100000)).toBe(false);
	});

	test("returns true when approaching limit", () => {
		const longContent = "x".repeat(400000); // ~100k tokens
		const messages: ChatMessage[] = [
			{ role: "user", content: longContent },
		];
		expect(shouldCompact(messages, 100000)).toBe(true);
	});
});

describe("compactMessages", () => {
	test("preserves recent messages", () => {
		const messages: ChatMessage[] = Array.from({ length: 20 }, (_, i) => ({
			role: (i % 2 === 0 ? "user" : "assistant") as "user" | "assistant",
			content: `Message ${i}: ${"x".repeat(20000)}`,
		}));

		const compacted = compactMessages(messages, {
			maxTokens: 10000,
			preserveRecentTurns: 2,
		});

		// Should have compacted message + preserved recent
		expect(compacted.length).toBeLessThan(messages.length);
		expect(compacted.length).toBeGreaterThan(0);

		// Last messages should be preserved
		const lastOriginal = messages[messages.length - 1];
		const lastCompacted = compacted[compacted.length - 1];
		expect(lastCompacted.content).toBe(lastOriginal.content);
	});

	test("returns original if no compaction needed", () => {
		const messages: ChatMessage[] = [
			{ role: "user", content: "Hello" },
			{ role: "assistant", content: "Hi" },
		];

		const result = compactMessages(messages, { maxTokens: 100000 });
		expect(result).toEqual(messages);
	});

	test("preserves important patterns in compacted text", () => {
		const messages: ChatMessage[] = [
			{ role: "user", content: "Some text\nsuccess criteria: must pass tests\nmore text" },
			{ role: "assistant", content: "interface User { id: string }\nrandom filler text" },
			...Array.from({ length: 20 }, (_, i) => ({
				role: (i % 2 === 0 ? "user" : "assistant") as "user" | "assistant",
				content: `Filler ${i}: ${"y".repeat(20000)}`,
			})),
		];

		const compacted = compactMessages(messages, {
			maxTokens: 10000,
			preserveRecentTurns: 2,
		});

		const compactedText = compacted[0].content;
		expect(typeof compactedText).toBe("string");
		expect(compactedText as string).toContain("success criteria");
	});
});
