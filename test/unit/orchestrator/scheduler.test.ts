import { describe, test, expect } from "bun:test";
import { DAG } from "../../../src/orchestrator/dag";

// The Scheduler requires AgentManager + SessionRecorder which are heavy to mock.
// These tests verify the DAG-level retry behavior that the scheduler depends on.

describe("Scheduler retry logic (DAG-level)", () => {
	test("markPending allows a failed task to re-enter the ready queue", () => {
		const dag = new DAG<string>();
		dag.addNode("task-1", "build API");

		// Simulate: task runs, fails, gets retried
		dag.markRunning("task-1");
		expect(dag.getStatus("task-1")).toBe("running");

		dag.markFailed("task-1");
		expect(dag.getStatus("task-1")).toBe("failed");
		expect(dag.isComplete()).toBe(true); // failed counts as complete

		// Retry: reset to pending
		dag.markPending("task-1");
		expect(dag.getStatus("task-1")).toBe("pending");
		expect(dag.isComplete()).toBe(false);

		// Should appear in ready list again
		const ready = dag.getReady();
		expect(ready.length).toBe(1);
		expect(ready[0].id).toBe("task-1");
	});

	test("retried task with completed deps becomes ready", () => {
		const dag = new DAG<string>();
		dag.addNode("dep-1", "setup database");
		dag.addNode("task-1", "build API");
		dag.addEdge("dep-1", "task-1"); // task-1 depends on dep-1

		// Complete the dependency
		dag.markCompleted("dep-1");

		// task-1 runs and fails
		dag.markRunning("task-1");
		dag.markFailed("task-1");

		// Retry
		dag.markPending("task-1");
		const ready = dag.getReady();
		expect(ready.length).toBe(1);
		expect(ready[0].id).toBe("task-1");
	});

	test("retried task with failed deps does NOT become ready", () => {
		const dag = new DAG<string>();
		dag.addNode("dep-1", "setup database");
		dag.addNode("task-1", "build API");
		dag.addEdge("dep-1", "task-1");

		// Dependency fails
		dag.markFailed("dep-1");

		// task-1 also fails
		dag.markRunning("task-1");
		dag.markFailed("task-1");

		// Try to retry task-1
		dag.markPending("task-1");

		// Should NOT be ready because dep-1 is failed, not completed
		const ready = dag.getReady();
		expect(ready.length).toBe(0);
	});

	test("concurrent tasks can be retried independently", () => {
		const dag = new DAG<string>();
		dag.addNode("a", "task a");
		dag.addNode("b", "task b");

		// Both run
		dag.markRunning("a");
		dag.markRunning("b");

		// a fails, b succeeds
		dag.markFailed("a");
		dag.markCompleted("b");

		// Retry a
		dag.markPending("a");
		expect(dag.isComplete()).toBe(false);

		const ready = dag.getReady();
		expect(ready.length).toBe(1);
		expect(ready[0].id).toBe("a");
	});

	test("timeout scenario: all tasks become failed", () => {
		const dag = new DAG<string>();
		dag.addNode("t1", "task 1");
		dag.addNode("t2", "task 2");
		dag.addNode("t3", "task 3");

		dag.markRunning("t1");
		dag.markRunning("t2");
		dag.markRunning("t3");

		// Simulate timeout — all fail
		dag.markFailed("t1");
		dag.markFailed("t2");
		dag.markFailed("t3");

		expect(dag.isComplete()).toBe(true);
		expect(dag.hasFailed()).toBe(true);
	});
});
