import { z } from "zod";
import { DAG } from "./dag";
import { createChildLogger } from "../core/logger";
import type { TaskNode } from "../types/task";
import type { TaskId, AgentRole, TaskStatus } from "../types/core";

const log = createChildLogger("orchestrator:planner");

const TaskPlanSchema = z.object({
	tasks: z.array(
		z.object({
			id: z.string(),
			title: z.string(),
			description: z.string().optional().default(""),
			role: z.enum(["architect", "backend", "frontend", "qa", "security", "devops"]),
			dependencies: z.array(z.string()).default([]),
			successCriteria: z.array(z.string()),
			artifacts: z.array(z.string()).default([]),
		}),
	),
});

export type TaskPlan = z.infer<typeof TaskPlanSchema>;

export function parseArchitectOutput(output: string): TaskPlan {
	// Extract JSON from the architect's response
	const jsonMatch = output.match(/```json\s*([\s\S]*?)```/) || output.match(/\{[\s\S]*"tasks"[\s\S]*\}/);

	if (!jsonMatch) {
		throw new Error("Architect output does not contain a valid task plan JSON");
	}

	const jsonStr = jsonMatch[1] || jsonMatch[0];
	const parsed = JSON.parse(jsonStr);
	return TaskPlanSchema.parse(parsed);
}

export function buildTaskDAG(plan: TaskPlan): DAG<TaskNode> {
	const dag = new DAG<TaskNode>();

	// Create task nodes
	for (const task of plan.tasks) {
		const taskNode: TaskNode = {
			id: task.id as TaskId,
			title: task.title,
			description: task.description,
			assignedRole: task.role as AgentRole,
			status: "pending" as TaskStatus,
			dependencies: task.dependencies as TaskId[],
			dependents: [],
			successCriteria: task.successCriteria,
			artifacts: task.artifacts,
			createdAt: Date.now(),
		};

		dag.addNode(task.id, taskNode);
	}

	// Create edges from dependencies
	for (const task of plan.tasks) {
		for (const depId of task.dependencies) {
			// Edge goes from dependency to dependent
			dag.addEdge(depId, task.id);

			// Update dependents list on the dependency node
			const depNode = dag.getNode(depId);
			if (depNode) {
				depNode.dependents.push(task.id as TaskId);
			}
		}
	}

	log.info(
		{
			taskCount: plan.tasks.length,
			parallelism: dag.getParallelism(),
			criticalPath: dag.getCriticalPath(),
		},
		"Task DAG built",
	);

	return dag;
}
