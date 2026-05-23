import { Command } from "commander";
import { getConfigValue, setConfigValue, loadConfig } from "../../core/config";

export const configCommand = new Command("config")
	.description("View or modify project configuration");

configCommand
	.command("get <key>")
	.description("Get a configuration value")
	.action((key: string) => {
		try {
			const value = getConfigValue(key);
			if (value === undefined) {
				console.error(`Config key not found: ${key}`);
				process.exit(1);
			}
			console.log(typeof value === "object" ? JSON.stringify(value, null, 2) : String(value));
		} catch (err) {
			console.error(err instanceof Error ? err.message : String(err));
			process.exit(1);
		}
	});

configCommand
	.command("set <key> <value>")
	.description("Set a configuration value")
	.action((key: string, value: string) => {
		try {
			setConfigValue(key, value);
			console.log(`Set ${key} = ${value}`);
		} catch (err) {
			console.error(err instanceof Error ? err.message : String(err));
			process.exit(1);
		}
	});

configCommand
	.command("show")
	.description("Show full configuration")
	.action(() => {
		try {
			const config = loadConfig();
			console.log(JSON.stringify(config, null, 2));
		} catch (err) {
			console.error(err instanceof Error ? err.message : String(err));
			process.exit(1);
		}
	});
