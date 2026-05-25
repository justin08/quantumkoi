import { describe, test, expect } from "bun:test";
import { DAG } from "../../../src/orchestrator/dag";

describe("DAG", () => {
	test("addNode and getNode", () => {
		const dag = new DAG<string>();
		dag.addNode("a", "task-a");
		expect(dag.getNode("a")).toBe("task-a");
	});

	test("addNode throws on duplicate", () => {
		const dag = new DAG<string>();
		dag.addNode("a", "task-a");
		expect(() => dag.addNode("a", "task-a2")).toThrow("already exists");
	});

	test("addEdge throws on cycle (self-loop)", () => {
		const dag = new DAG<string>();
		dag.addNode("a", "task-a");
		expect(() => dag.addEdge("a", "a")).toThrow("cycle");
	});

	test("addEdge throws on indirect cycle", () => {
		const dag = new DAG<string>();
		dag.addNode("a", "a");
		dag.addNode("b", "b");
		dag.addNode("c", "c");
		dag.addEdge("a", "b");
		dag.addEdge("b", "c");
		expect(() => dag.addEdge("c", "a")).toThrow("cycle");
	});

	test("getReady returns nodes with all deps completed", () => {
		const dag = new DAG<string>();
		dag.addNode("a", "a");
		dag.addNode("b", "b");
		dag.addNode("c", "c");
		dag.addEdge("a", "b"); // b depends on a
		dag.addEdge("a", "c"); // c depends on a

		// Only "a" should be ready (no deps)
		let ready = dag.getReady();
		expect(ready.map((r) => r.id)).toEqual(["a"]);

		// After completing "a", "b" and "c" should be ready
		dag.markCompleted("a");
		ready = dag.getReady();
		const ids = ready.map((r) => r.id).sort();
		expect(ids).toEqual(["b", "c"]);
	});

	test("markPending resets a task for retry", () => {
		const dag = new DAG<string>();
		dag.addNode("a", "a");
		dag.markRunning("a");
		expect(dag.getStatus("a")).toBe("running");

		dag.markFailed("a");
		expect(dag.getStatus("a")).toBe("failed");

		dag.markPending("a");
		expect(dag.getStatus("a")).toBe("pending");

		// Should appear in ready list again
		const ready = dag.getReady();
		expect(ready.map((r) => r.id)).toEqual(["a"]);
	});

	test("isComplete returns true when all completed or failed", () => {
		const dag = new DAG<string>();
		dag.addNode("a", "a");
		dag.addNode("b", "b");
		expect(dag.isComplete()).toBe(false);

		dag.markCompleted("a");
		expect(dag.isComplete()).toBe(false);

		dag.markFailed("b");
		expect(dag.isComplete()).toBe(true);
	});

	test("topologicalSort returns correct order", () => {
		const dag = new DAG<string>();
		dag.addNode("a", "a");
		dag.addNode("b", "b");
		dag.addNode("c", "c");
		dag.addEdge("a", "b"); // b depends on a
		dag.addEdge("b", "c"); // c depends on b

		const sorted = dag.topologicalSort();
		const ids = sorted.map((s) => s.id);
		expect(ids.indexOf("a")).toBeLessThan(ids.indexOf("b"));
		expect(ids.indexOf("b")).toBeLessThan(ids.indexOf("c"));
	});

	test("getParallelism detects independent tasks", () => {
		const dag = new DAG<string>();
		dag.addNode("root", "root");
		dag.addNode("a", "a");
		dag.addNode("b", "b");
		dag.addNode("c", "c");
		dag.addEdge("root", "a");
		dag.addEdge("root", "b");
		dag.addEdge("root", "c");

		// root at level 0, a/b/c at level 1 — parallelism should be 3
		expect(dag.getParallelism()).toBe(3);
	});

	test("getCriticalPath returns longest path", () => {
		const dag = new DAG<string>();
		dag.addNode("a", "a");
		dag.addNode("b", "b");
		dag.addNode("c", "c");
		dag.addEdge("a", "b");
		dag.addEdge("b", "c");

		const path = dag.getCriticalPath();
		expect(path).toEqual(["a", "b", "c"]);
	});
});
