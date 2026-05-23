import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createChildLogger } from "../core/logger";
import type { SessionId, AgentId } from "../types/core";
import type { SessionEvent, SessionManifest, EventType } from "../types/session";

const log = createChildLogger("session:replayer");

export interface ReplayFilter {
	agentId?: AgentId;
	eventTypes?: EventType[];
	startTime?: number;
	endTime?: number;
}

export class SessionReplayer {
	private sessionsDir: string;

	constructor(qkDir: string) {
		this.sessionsDir = join(qkDir, "sessions");
	}

	listSessions(): SessionManifest[] {
		if (!existsSync(this.sessionsDir)) return [];

		const dirs = readdirSync(this.sessionsDir, { withFileTypes: true })
			.filter((d) => d.isDirectory())
			.map((d) => d.name);

		const manifests: SessionManifest[] = [];

		for (const dir of dirs) {
			const manifestPath = join(this.sessionsDir, dir, "manifest.json");
			if (!existsSync(manifestPath)) continue;

			try {
				const manifest: SessionManifest = JSON.parse(
					readFileSync(manifestPath, "utf-8"),
				);
				manifests.push(manifest);
			} catch {
				log.warn({ dir }, "Failed to read session manifest");
			}
		}

		return manifests.sort((a, b) => b.startedAt - a.startedAt);
	}

	*replay(sessionId: SessionId, filter?: ReplayFilter): Generator<SessionEvent> {
		const eventsPath = join(this.sessionsDir, sessionId, "events.jsonl");

		if (!existsSync(eventsPath)) {
			throw new Error(`Session not found: ${sessionId}`);
		}

		const content = readFileSync(eventsPath, "utf-8");
		const lines = content.split("\n").filter((l) => l.trim());

		for (const line of lines) {
			const event: SessionEvent = JSON.parse(line);

			if (filter) {
				if (filter.agentId && event.agentId !== filter.agentId) continue;
				if (filter.eventTypes && !filter.eventTypes.includes(event.type)) continue;
				if (filter.startTime && event.timestamp < filter.startTime) continue;
				if (filter.endTime && event.timestamp > filter.endTime) continue;
			}

			yield event;
		}
	}

	getEvents(sessionId: SessionId, filter?: ReplayFilter): SessionEvent[] {
		return Array.from(this.replay(sessionId, filter));
	}

	getEvent(sessionId: SessionId, eventId: string): SessionEvent | null {
		const events = this.getEvents(sessionId);
		return events.find((e) => e.eventId === eventId) ?? null;
	}

	getEventsByAgent(sessionId: SessionId, agentId: AgentId): SessionEvent[] {
		return this.getEvents(sessionId, { agentId });
	}

	getManifest(sessionId: SessionId): SessionManifest | null {
		const manifestPath = join(this.sessionsDir, sessionId, "manifest.json");
		if (!existsSync(manifestPath)) return null;

		return JSON.parse(readFileSync(manifestPath, "utf-8"));
	}
}
