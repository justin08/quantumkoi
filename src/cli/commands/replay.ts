import { Command } from "commander";
import { findProjectRoot } from "../../core/project";
import { SessionReplayer } from "../../session/replayer";
import type { SessionId, AgentId } from "../../types/core";
import type { EventType } from "../../types/session";

export const replayCommand = new Command("replay")
	.description("Replay a session's event stream")
	.argument("[session-id]", "Session ID to replay")
	.option("-l, --list", "List available sessions")
	.option("--agent <role>", "Filter events by agent ID")
	.option("--type <type>", "Filter events by event type")
	.action(async (sessionId: string | undefined, options) => {
		try {
			const { qkDir } = findProjectRoot();
			const replayer = new SessionReplayer(qkDir);

			if (options.list || !sessionId) {
				const sessions = replayer.listSessions();

				if (sessions.length === 0) {
					console.log("No sessions found.");
					return;
				}

				console.log("Sessions:\n");
				for (const s of sessions) {
					const date = new Date(s.startedAt).toLocaleString();
					const duration = s.endedAt
						? `${((s.endedAt - s.startedAt) / 1000).toFixed(1)}s`
						: "running";
					const prompt =
						s.prompt.length > 50 ? s.prompt.slice(0, 47) + "..." : s.prompt;

					console.log(`  ${s.sessionId}`);
					console.log(`    ${date} [${s.status.toUpperCase()}] ${duration}`);
					console.log(`    "${prompt}"`);
					console.log(
						`    Tasks: ${s.taskCount} | Agents: ${s.agentCount} | Events: ${s.eventCount}`,
					);
					console.log("");
				}
				return;
			}

			const events = replayer.getEvents(sessionId as SessionId, {
				agentId: options.agent as AgentId | undefined,
				eventTypes: options.type ? [options.type as EventType] : undefined,
			});

			if (events.length === 0) {
				console.log("No events found.");
				return;
			}

			console.log(`Replaying session ${sessionId} (${events.length} events):\n`);

			for (const event of events) {
				const time = new Date(event.timestamp).toISOString().slice(11, 23);
				const agent = event.agentId ? ` [${event.agentId.slice(0, 8)}]` : "";
				const task = event.taskId ? ` task:${event.taskId}` : "";

				console.log(`  ${time}${agent}${task} ${event.type}`);

				// Show relevant data
				const data = event.data;
				if (data && Object.keys(data).length > 0) {
					const summary = JSON.stringify(data).slice(0, 100);
					console.log(`    ${summary}${JSON.stringify(data).length > 100 ? "..." : ""}`);
				}
			}
		} catch (err) {
			console.error(err instanceof Error ? err.message : String(err));
			process.exit(1);
		}
	});
