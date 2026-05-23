import { Command } from "commander";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { findProjectRoot } from "../../core/project";
import type { SessionManifest } from "../../types/session";

export const statusCommand = new Command("status")
	.description("Show status of running/recent sessions")
	.action(async () => {
		try {
			const { qkDir } = findProjectRoot();
			const sessionsDir = join(qkDir, "sessions");

			if (!existsSync(sessionsDir)) {
				console.log("No sessions found.");
				return;
			}

			const sessions = readdirSync(sessionsDir);

			if (sessions.length === 0) {
				console.log("No sessions found.");
				return;
			}

			console.log("Recent sessions:\n");

			for (const sessionDir of sessions.slice(-10)) {
				const manifestPath = join(sessionsDir, sessionDir, "manifest.json");
				if (!existsSync(manifestPath)) continue;

				const manifest: SessionManifest = JSON.parse(
					readFileSync(manifestPath, "utf-8")
				);

				const date = new Date(manifest.startedAt).toLocaleString();
				const status = manifest.status.toUpperCase();
				const prompt = manifest.prompt.length > 60
					? manifest.prompt.slice(0, 57) + "..."
					: manifest.prompt;

				console.log(`  [${status}] ${date}`);
				console.log(`    ${prompt}`);
				console.log(`    Tasks: ${manifest.taskCount} | Agents: ${manifest.agentCount} | Events: ${manifest.eventCount}`);
				console.log("");
			}
		} catch {
			console.log("No active QuantumKoi project. Run 'qk init' first.");
		}
	});
