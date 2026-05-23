import { Command } from "commander";
import { findProjectRoot } from "../../core/project";
import { MemoryEngine } from "../../memory/index";

export const memoryCommand = new Command("memory")
	.description("Manage project memory");

memoryCommand
	.command("list")
	.description("List stored memories with confidence scores")
	.option("--scope <scope>", "Filter by scope: project, user, agent")
	.action(async (options) => {
		try {
			const { qkDir } = findProjectRoot();
			const memory = new MemoryEngine(qkDir);

			const stats = memory.getStats();
			console.log(`Observations: ${stats.observations} | Lessons: ${stats.lessons} | Avg Confidence: ${stats.avgConfidence}\n`);

			const scope = options.scope || "project";
			const observations = memory.store.getByScope(scope);

			if (observations.length === 0) {
				console.log(`No ${scope}-scoped memories found.`);
				memory.close();
				return;
			}

			for (const obs of observations) {
				const conf = (obs.confidence * 100).toFixed(0);
				const date = new Date(obs.lastSeenAt).toLocaleDateString();
				console.log(`  [${conf}%] [${obs.category}] ${obs.content}`);
				console.log(`    Seen: ${obs.confirmedCount}x | Last: ${date} | Tags: ${obs.tags.join(", ") || "none"}`);
				console.log("");
			}

			memory.close();
		} catch (err) {
			console.error(err instanceof Error ? err.message : String(err));
			process.exit(1);
		}
	});

memoryCommand
	.command("search <query>")
	.description("Search memories by content")
	.action(async (query: string) => {
		try {
			const { qkDir } = findProjectRoot();
			const memory = new MemoryEngine(qkDir);

			const results = memory.search(query);

			if (results.length === 0) {
				console.log(`No memories found for: "${query}"`);
				memory.close();
				return;
			}

			console.log(`Found ${results.length} memories:\n`);

			for (const obs of results) {
				const conf = (obs.confidence * 100).toFixed(0);
				console.log(`  [${conf}%] ${obs.content}`);
			}

			memory.close();
		} catch (err) {
			console.error(err instanceof Error ? err.message : String(err));
			process.exit(1);
		}
	});

memoryCommand
	.command("prune")
	.description("Remove low-confidence and stale memories")
	.option("--min-confidence <n>", "Minimum confidence threshold", "0.3")
	.action(async (options) => {
		try {
			const { qkDir } = findProjectRoot();
			const memory = new MemoryEngine(qkDir);

			const threshold = parseFloat(options.minConfidence);
			const removed = memory.prune(threshold);

			console.log(`Pruned ${removed} low-confidence memories (threshold: ${threshold}).`);

			memory.close();
		} catch (err) {
			console.error(err instanceof Error ? err.message : String(err));
			process.exit(1);
		}
	});
