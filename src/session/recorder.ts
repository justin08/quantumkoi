import { appendFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { createChildLogger } from "../core/logger";
import type { SessionId } from "../types/core";
import type { SessionEvent, SessionManifest, EventType } from "../types/session";

const log = createChildLogger("session:recorder");

export type RecordCallback = (event: Omit<SessionEvent, "sessionId" | "eventId">) => void;

export class SessionRecorder {
	readonly sessionId: SessionId;
	private sessionDir: string;
	private eventsPath: string;
	private manifestPath: string;
	private eventCounter = 0;
	private manifest: SessionManifest;
	private closed = false;
	private onRecordCallback: RecordCallback | null = null;

	constructor(qkDir: string, prompt: string, sessionId?: SessionId) {
		this.sessionId = sessionId || (randomUUID() as SessionId);
		this.sessionDir = join(qkDir, "sessions", this.sessionId);
		this.eventsPath = join(this.sessionDir, "events.jsonl");
		this.manifestPath = join(this.sessionDir, "manifest.json");

		if (!existsSync(this.sessionDir)) {
			mkdirSync(this.sessionDir, { recursive: true });
		}

		this.manifest = {
			sessionId: this.sessionId,
			startedAt: Date.now(),
			taskCount: 0,
			agentCount: 0,
			eventCount: 0,
			status: "running",
			prompt,
		};

		this.writeManifest();

		// Record session start event
		this.record({
			type: "session_start",
			timestamp: Date.now(),
			data: { prompt },
		});

		log.info({ sessionId: this.sessionId }, "Session recording started");
	}

	onRecord(callback: RecordCallback): void {
		this.onRecordCallback = callback;
	}

	record(event: Omit<SessionEvent, "sessionId" | "eventId">): void {
		if (this.closed) {
			log.warn("Attempted to record event on closed session");
			return;
		}

		const fullEvent: SessionEvent = {
			...event,
			sessionId: this.sessionId,
			eventId: String(this.eventCounter++),
		};

		const line = JSON.stringify(fullEvent) + "\n";
		appendFileSync(this.eventsPath, line);

		// Update manifest counters
		this.manifest.eventCount++;
		if (event.type === "task_created") this.manifest.taskCount++;
		if (event.type === "agent_spawned") this.manifest.agentCount++;

		// Notify external listener
		if (this.onRecordCallback) {
			try {
				this.onRecordCallback(event);
			} catch {
				// Don't let callback errors break recording
			}
		}
	}

	close(status: "completed" | "failed" = "completed"): void {
		if (this.closed) return;

		this.record({
			type: "session_end",
			timestamp: Date.now(),
			data: { status },
		});

		this.manifest.endedAt = Date.now();
		this.manifest.status = status;
		this.writeManifest();
		this.closed = true;

		log.info(
			{ sessionId: this.sessionId, status, events: this.manifest.eventCount },
			"Session recording closed",
		);
	}

	getManifest(): SessionManifest {
		return { ...this.manifest };
	}

	private writeManifest(): void {
		writeFileSync(this.manifestPath, JSON.stringify(this.manifest, null, 2));
	}
}
