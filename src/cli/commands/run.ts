import { Command } from "commander";
import { findProjectRoot } from "../../core/project";
import { Orchestrator } from "../../orchestrator/index";
import { LLMRouter } from "../../llm/index";

export const runCommand = new Command("run")
	.description("Execute a task with the agent swarm")
	.argument("<prompt>", "Task description for the agent swarm")
	.option("--detail <level>", "Output detail level: dev, lead, exec", "dev")
	.option("--max-agents <n>", "Maximum parallel agents", "4")
	.option("--dry-run", "Plan only, don't execute")
	.action(async (prompt: string, options) => {
		try {
			findProjectRoot(); // Verify we're in a QK project

			const llm = new LLMRouter();

			if (llm.getAvailableProviders().length === 0) {
				console.error("No LLM providers configured.");
				console.error("Set ANTHROPIC_API_KEY or OPENAI_API_KEY environment variable.");
				process.exit(1);
			}

			const orchestrator = new Orchestrator(llm);

			// Wire up real-time feedback from communicator
			const startTimes = new Map<string, number>();

			orchestrator.onEvent("agent_spawned", (event) => {
				const { taskId, role, title } = event.data as { taskId: string; role: string; title: string };
				startTimes.set(taskId, Date.now());
				console.log(`\u25b6 [${role}] Starting: "${title}"`);
			});

			if (options.detail === "dev") {
				orchestrator.onEvent("tool_call", (event) => {
					const { tool, args } = event.data as { tool: string; args?: string };
					const agentId = event.agentId ?? "?";
					console.log(`  \u21b3 ${tool}${args ? " " + args : ""}`);
				});
			}

			orchestrator.onEvent("task_status_change", (event) => {
				const { taskId, status, edits } = event.data as { taskId: string; status: string; edits?: number };
				if (status === "completed") {
					const elapsed = startTimes.has(taskId)
						? ((Date.now() - startTimes.get(taskId)!) / 1000).toFixed(1)
						: "?";
					console.log(`\u2713 [${taskId}] Completed (${elapsed}s${edits ? `, ${edits} edits` : ""})`);
				} else if (status === "failed") {
					console.log(`\u2717 [${taskId}] Failed`);
				}
			});

			console.log(`Running agent swarm: "${prompt}"\n`);

			const result = await orchestrator.run(prompt, {
				maxParallelAgents: parseInt(options.maxAgents),
				dryRun: options.dryRun,
				detailLevel: options.detail,
			});

			console.log(`\nSession: ${result.sessionId}`);
			console.log(`Status: ${result.success ? "SUCCESS" : "FAILED"}`);
			console.log(`Completed: ${result.completed.length} tasks`);
			console.log(`Failed: ${result.failed.length} tasks`);
			console.log(`Duration: ${(result.duration / 1000).toFixed(1)}s`);

			if (result.failed.length > 0) {
				console.log(`\nFailed tasks: ${result.failed.join(", ")}`);
			}

			orchestrator.close();
			process.exit(result.success ? 0 : 1);
		} catch (err) {
			console.error(err instanceof Error ? err.message : String(err));
			process.exit(1);
		}
	});
