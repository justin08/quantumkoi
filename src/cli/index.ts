import { Command } from "commander";
import { initCommand } from "./commands/init";
import { statusCommand } from "./commands/status";
import { configCommand } from "./commands/config";
import { indexCommand } from "./commands/index-cmd";
import { queryCommand } from "./commands/query";
import { runCommand } from "./commands/run";
import { replayCommand } from "./commands/replay";
import { memoryCommand } from "./commands/memory";
import { skillsCommand } from "./commands/skills";

export const cli = new Command()
	.name("qk")
	.description("QuantumKoi — parallel autonomous agent swarm for software engineering")
	.version("0.1.0");

cli.addCommand(initCommand);
cli.addCommand(statusCommand);
cli.addCommand(configCommand);
cli.addCommand(indexCommand);
cli.addCommand(queryCommand);
cli.addCommand(runCommand);
cli.addCommand(replayCommand);
cli.addCommand(memoryCommand);
cli.addCommand(skillsCommand);
