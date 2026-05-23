import { Command } from "commander";
import { findProjectRoot } from "../../core/project";
import { loadConfig } from "../../core/config";
import { CodeIntelEngine } from "../../code-intel/index";

export const indexCommand = new Command("index")
	.description("Build or rebuild the code intelligence graph")
	.option("-w, --watch", "Watch for file changes and update incrementally")
	.option("--rebuild", "Force full rebuild of the index")
	.action(async (options) => {
		try {
			const { root, qkDir } = findProjectRoot();
			const config = loadConfig();

			const engine = new CodeIntelEngine(qkDir, root, config.code_intel.exclude);

			console.log("Indexing project...");
			const result = engine.index();

			console.log(`Indexed ${result.filesIndexed} files, found ${result.symbolsFound} symbols.`);

			const stats = engine.getStats();
			console.log(`Graph: ${stats.files} files, ${stats.symbols} symbols, ${stats.edges} edges`);

			if (options.watch) {
				console.log("\nWatching for changes (Ctrl+C to stop)...");
				engine.startWatching();

				// Keep process alive
				process.on("SIGINT", () => {
					engine.stopWatching();
					engine.close();
					process.exit(0);
				});
			} else {
				engine.close();
			}
		} catch (err) {
			console.error(err instanceof Error ? err.message : String(err));
			process.exit(1);
		}
	});
