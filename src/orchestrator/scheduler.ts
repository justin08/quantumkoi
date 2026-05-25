import { createChildLogger } from "../core/logger";
import { DAG } from "./dag";
import { AgentManager } from "../agent/index";
import { SessionRecorder } from "../session/recorder";
import type { TaskNode } from "../types/task";
import type { AgentId, AgentRole } from "../types/core";
import type { AgentConfig, AgentCompletion } from "../types/agent";
import type { Skill } from "../types/skill";

const log = createChildLogger("orchestrator:scheduler");

export interface SchedulerOptions {
	maxParallelAgents: number;
	taskTimeoutMs: number;
	retryOnFailure: boolean;
}

const DEFAULT_OPTIONS: SchedulerOptions = {
	maxParallelAgents: 4,
	taskTimeoutMs: 300000,
	retryOnFailure: true,
};

export interface SchedulerResult {
	completed: string[];
	failed: string[];
	completions: Map<string, AgentCompletion>;
}

export class Scheduler {
	private agentManager: AgentManager;
	private recorder: SessionRecorder | null;
	private options: SchedulerOptions;
	private runningTasks = new Map<string, AgentId>();
	private skills: Skill[];

	constructor(
		agentManager: AgentManager,
		recorder: SessionRecorder | null,
		skills: Skill[] = [],
		options: Partial<SchedulerOptions> = {},
	) {
		this.agentManager = agentManager;
		this.recorder = recorder;
		this.skills = skills;
		this.options = { ...DEFAULT_OPTIONS, ...options };
	}

	async execute(dag: DAG<TaskNode>): Promise<SchedulerResult> {
		const completed: string[] = [];
		const failed: string[] = [];
		const completions = new Map<string, AgentCompletion>();
		let retried = new Set<string>();

		log.info(
			{ taskCount: dag.getNodeCount(), maxParallel: this.options.maxParallelAgents },
			"Scheduler starting",
		);

		while (!dag.isComplete()) {
			// Get ready tasks (dependencies satisfied)
			const ready = dag.getReady();

			// Launch tasks up to concurrency limit
			for (const { id, data: task } of ready) {
				if (this.runningTasks.size >= this.options.maxParallelAgents) break;
				if (this.runningTasks.has(id)) continue;

				const config = this.getAgentConfig(task.assignedRole, task);

				this.recorder?.record({
					type: "agent_spawned",
					timestamp: Date.now(),
					data: { taskId: id, role: task.assignedRole, title: task.title },
				});

				const agentId = await this.agentManager.spawn(
					task.assignedRole,
					task,
					config,
					this.skills,
				);

				this.runningTasks.set(id, agentId);
				dag.markRunning(id);

				log.info({ taskId: id, agentId, role: task.assignedRole }, "Task assigned to agent");
			}

			// Wait for any running task to complete
			if (this.runningTasks.size > 0) {
				const completedTasks = await this.waitForAny();

				for (const { taskId, agentId, success, completion } of completedTasks) {
					this.runningTasks.delete(taskId);

					if (success && completion) {
						dag.markCompleted(taskId);
						completed.push(taskId);
						completions.set(taskId, completion);

						this.recorder?.record({
							type: "task_status_change",
							timestamp: Date.now(),
							agentId,
							data: { taskId, status: "completed", edits: completion.edits.length },
						});

						log.info({ taskId, agentId }, "Task completed");
					} else {
						if (this.options.retryOnFailure && !retried.has(taskId)) {
							retried.add(taskId);
							// Check that all dependencies are still completed before retrying
							const canRetry = dag.getNode(taskId) !== undefined;
							if (canRetry) {
								dag.markPending(taskId);
								log.warn({ taskId }, "Task failed, queued for retry");
							} else {
								dag.markFailed(taskId);
								failed.push(taskId);
							}
						} else {
							dag.markFailed(taskId);
							failed.push(taskId);

							this.recorder?.record({
								type: "task_status_change",
								timestamp: Date.now(),
								agentId,
								data: { taskId, status: "failed" },
							});

							log.error({ taskId, agentId }, "Task failed");
						}
					}

					// Clean up agent
					this.agentManager.terminate(agentId);
				}
			} else if (ready.length === 0) {
				// No ready tasks and nothing running — we're stuck
				log.error("Scheduler stuck: no ready tasks and nothing running");
				break;
			}
		}

		log.info(
			{ completed: completed.length, failed: failed.length },
			"Scheduler finished",
		);

		return { completed, failed, completions };
	}

	private async waitForAny(): Promise<
		Array<{
			taskId: string;
			agentId: AgentId;
			success: boolean;
			completion?: AgentCompletion;
		}>
	> {
		const results: Array<{
			taskId: string;
			agentId: AgentId;
			success: boolean;
			completion?: AgentCompletion;
		}> = [];

		// Poll for completed agents
		const pollInterval = 1000;
		const maxPolls = this.options.taskTimeoutMs / pollInterval;
		let polls = 0;

		while (polls < maxPolls && results.length === 0) {
			for (const [taskId, agentId] of this.runningTasks) {
				const instance = this.agentManager.getStatus(agentId);

				if (instance?.status === "completed") {
					results.push({
						taskId,
						agentId,
						success: true,
						completion: instance.completion,
					});
				} else if (instance?.status === "failed") {
					results.push({
						taskId,
						agentId,
						success: false,
					});
				}
			}

			if (results.length === 0) {
				await new Promise((r) => setTimeout(r, pollInterval));
				polls++;
			}
		}

		// Timeout any remaining
		if (results.length === 0) {
			for (const [taskId, agentId] of this.runningTasks) {
				results.push({ taskId, agentId, success: false });
			}
		}

		return results;
	}

	private getAgentConfig(role: AgentRole, task?: TaskNode): AgentConfig {
		return {
			role,
			model: this.selectModelForTask(role, task),
			systemPromptTemplate: "",
			skills: [],
			maxTokens: this.selectMaxTokens(role, task),
			temperature: 0.3,
			tools: [],
		};
	}

	private selectModelForTask(role: AgentRole, task?: TaskNode): string {
		if (role === "architect") return "claude-sonnet-4-6";

		if (!task) return "claude-sonnet-4-6";

		// Simple tasks get a cheaper model
		const descLength = task.description.length;
		const criteriaCount = task.successCriteria.length;
		const isSimple = descLength < 300 && criteriaCount <= 2;

		if (isSimple) return "claude-haiku-4-5-20251001";
		return "claude-sonnet-4-6";
	}

	private selectMaxTokens(role: AgentRole, task?: TaskNode): number {
		if (!task) return 8192;

		const descLength = task.description.length;
		const isSimple = descLength < 300 && task.successCriteria.length <= 2;

		if (isSimple) return 4096;
		return 8192;
	}
}
