import { describe, test, expect, beforeEach, afterEach } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MemoryStore } from "../../../src/memory/store";

describe("MemoryStore", () => {
	let tmpDir: string;
	let store: MemoryStore;

	const makeObs = (overrides: Record<string, unknown> = {}) => ({
		content: "Express uses middleware",
		source: "agent" as const,
		sourceId: "test-agent",
		category: "fact" as const,
		scope: "project" as const,
		confidence: 0.5,
		confirmedCount: 1,
		contradictedCount: 0,
		tags: ["framework"],
		createdAt: Date.now(),
		lastSeenAt: Date.now(),
		...overrides,
	});

	beforeEach(() => {
		tmpDir = mkdtempSync(join(tmpdir(), "qk-test-"));
		store = new MemoryStore(tmpDir);
	});

	afterEach(() => {
		store.close();
		rmSync(tmpDir, { recursive: true });
	});

	test("addObservation returns an id and is retrievable", () => {
		const id = store.addObservation(makeObs());
		expect(id).toBeTruthy();

		const obs = store.getObservation(id);
		expect(obs).not.toBeNull();
		expect(obs!.content).toBe("Express uses middleware");
	});

	test("addObservation is searchable via FTS", () => {
		store.addObservation(makeObs({ content: "Express uses middleware pattern" }));
		const results = store.searchObservations("middleware");
		expect(results.length).toBe(1);
		expect(results[0].content).toBe("Express uses middleware pattern");
	});

	test("updateObservation updates content and syncs FTS", () => {
		const id = store.addObservation(makeObs({ content: "old content" }));
		store.updateObservation(id, { content: "new content about Redis" });

		const obs = store.getObservation(id);
		expect(obs!.content).toBe("new content about Redis");

		// FTS should find the new content
		const results = store.searchObservations("Redis");
		expect(results.length).toBe(1);

		// FTS should NOT find the old content
		const oldResults = store.searchObservations("old");
		expect(oldResults.length).toBe(0);
	});

	test("deleteObservation removes from FTS", () => {
		const id = store.addObservation(makeObs({ content: "unique searchable content" }));

		// Verify it exists in FTS
		let results = store.searchObservations("searchable");
		expect(results.length).toBe(1);

		store.deleteObservation(id);

		// Should be gone from main table
		expect(store.getObservation(id)).toBeNull();

		// Should be gone from FTS
		results = store.searchObservations("searchable");
		expect(results.length).toBe(0);
	});

	test("pruneObservations removes low-confidence entries from FTS", () => {
		store.addObservation(makeObs({ content: "high confidence fact", confidence: 0.9 }));
		store.addObservation(makeObs({ content: "low confidence guess", confidence: 0.1 }));

		const pruned = store.pruneObservations(0.5);
		expect(pruned).toBe(1);

		// High-confidence should remain
		const highResults = store.searchObservations("confidence");
		expect(highResults.length).toBe(1);
		expect(highResults[0].content).toBe("high confidence fact");

		// Low-confidence should be gone from FTS
		const lowResults = store.searchObservations("guess");
		expect(lowResults.length).toBe(0);
	});

	test("getByScope filters correctly", () => {
		store.addObservation(makeObs({ content: "project fact", scope: "project" }));
		store.addObservation(makeObs({ content: "agent fact", scope: "agent" }));

		const projectObs = store.getByScope("project");
		expect(projectObs.length).toBe(1);
		expect(projectObs[0].content).toBe("project fact");
	});

	test("addLesson and getLessonsForRole", () => {
		const id = store.addLesson({
			sessionId: "sess-1",
			outcome: "success",
			whatHappened: "Tests passed",
			whyItWorked: "Good coverage",
			agentRole: "qa",
			tags: ["testing"],
			confidence: 0.8,
			createdAt: Date.now(),
		});

		expect(id).toBeTruthy();
		const lessons = store.getLessonsForRole("qa");
		expect(lessons.length).toBe(1);
		expect(lessons[0].whatHappened).toBe("Tests passed");
	});

	test("getStats returns correct counts", () => {
		store.addObservation(makeObs());
		store.addObservation(makeObs({ content: "second obs" }));
		store.addLesson({
			sessionId: "s1",
			outcome: "success",
			whatHappened: "ok",
			agentRole: "backend",
			tags: [],
			confidence: 0.5,
			createdAt: Date.now(),
		});

		const stats = store.getStats();
		expect(stats.observations).toBe(2);
		expect(stats.lessons).toBe(1);
		expect(stats.avgConfidence).toBe(0.5);
	});
});
