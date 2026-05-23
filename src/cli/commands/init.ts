import { Command } from "commander";
import { isQKProject } from "../../core/project";
import { initProject } from "../../core/config";
import { createChildLogger } from "../../core/logger";

const log = createChildLogger("cli:init");

export const initCommand = new Command("init")
	.description("Initialize a QuantumKoi project in the current directory")
	.option("-n, --name <name>", "Project name")
	.action(async (options) => {
		const dir = process.cwd();

		if (isQKProject(dir)) {
			console.log("QuantumKoi project already initialized in this directory.");
			return;
		}

		const qkDir = initProject(dir, options.name);
		log.info({ qkDir }, "Project initialized");

		console.log(`Initialized QuantumKoi project at ${qkDir}`);
		console.log("");
		console.log("Next steps:");
		console.log("  qk index      Build the code intelligence graph");
		console.log("  qk run        Start an agent swarm task");
		console.log("  qk config     View/modify configuration");
	});
