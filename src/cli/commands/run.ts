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
