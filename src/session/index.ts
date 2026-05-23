import { createChildLogger } from "../core/logger";
import { SessionRecorder } from "./recorder";
import { SessionReplayer } from "./replayer";
import type { SessionId } from "../types/core";
import type { SessionManifest } from "../types/session";

const log = createChildLogger("session");

export class SessionManager {
	private activeRecorders = new Map<string, SessionRecorder>();
	private replayer: SessionReplayer;
	private qkDir: string;

	constructor(qkDir: string) {
		this.qkDir = qkDir;
		this.replayer = new SessionReplayer(qkDir);
	}

	startSession(prompt: string): SessionRecorder {
		const recorder = new SessionRecorder(this.qkDir, prompt);
		this.activeRecorders.set(recorder.sessionId, recorder);
		log.info({ sessionId: recorder.sessionId }, "Session started");
		return recorder;
	}

	endSession(sessionId: SessionId, status: "completed" | "failed" = "completed"): void {
		const recorder = this.activeRecorders.get(sessionId);
		if (recorder) {
			recorder.close(status);
			this.activeRecorders.delete(sessionId);
		}
	}

	getRecorder(sessionId: SessionId): SessionRecorder | undefined {
		return this.activeRecorders.get(sessionId);
	}

	listSessions(): SessionManifest[] {
		return this.replayer.listSessions();
	}

	getReplayer(): SessionReplayer {
		return this.replayer;
	}
}

export { SessionRecorder } from "./recorder";
export { SessionReplayer } from "./replayer";
export { shouldCompact, compactMessages } from "./compactor";
