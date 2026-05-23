import { Command } from "commander";
import { findProjectRoot } from "../../core/project";
import { loadConfig } from "../../core/config";
import { CodeIntelEngine } from "../../code-intel/index";

export const queryCommand = new Command("query")
	.description("Query the code intelligence graph")
	.argument("<question>", "Query string (symbol name or natural language)")
	.option("--structural", "Force structural graph query")
	.option("--semantic", "Force semantic search query")
	.option("-d, --depth <depth>", "Traversal depth for callers/callees", "2")
	.action(async (question: string, options) => {
		try {
			const { root, qkDir } = findProjectRoot();
			const config = loadConfig();

			const engine = new CodeIntelEngine(qkDir, root, config.code_intel.exclude);

			const results = engine.search(question);

			if (results.length === 0) {
				console.log(`No symbols found for: "${question}"`);
				engine.close();
				return;
			}

			console.log(`Found ${results.length} symbol(s):\n`);

			for (const sym of results) {
				console.log(`  ${sym.kind} ${sym.qualifiedName}`);
				console.log(`    File: ${sym.filePath}:${sym.startLine}-${sym.endLine}`);
				if (sym.signature) console.log(`    Signature: ${sym.signature}`);
				if (sym.layer) console.log(`    Layer: ${sym.layer}`);

				const depth = parseInt(options.depth);
				const callers = engine.getCallers(sym.id, depth);
				const callees = engine.getCallees(sym.id, depth);

				if (callers.length > 0) {
					console.log(`    Callers: ${callers.map((c) => c.qualifiedName).join(", ")}`);
				}
				if (callees.length > 0) {
					console.log(`    Callees: ${callees.map((c) => c.qualifiedName).join(", ")}`);
				}
				console.log("");
			}

			engine.close();
		} catch (err) {
			console.error(err instanceof Error ? err.message : String(err));
			process.exit(1);
		}
	});
