import { createChildLogger } from "../core/logger";
import { MemoryStore } from "./store";
import { MemoryHooks } from "./hooks";
import { confirmObservation, contradictObservation, decayAll } from "./confidence";
import { saveLesson, getRelevantLessons, type LessonInput } from "./lessons";
import { buildMemoryContext, writeContextFile, type MemoryContext } from "./context-builder";
import type { Observation, Lesson } from "../types/memory";

const log = createChildLogger("memory");

export class MemoryEngine {
	readonly store: MemoryStore;
	readonly hooks: MemoryHooks;
	private qkDir: string;

	constructor(qkDir: string) {
		this.qkDir = qkDir;
		this.store = new MemoryStore(qkDir);
		this.hooks = new MemoryHooks();
		this.registerDefaultHooks();
	}

	addObservation(obs: Omit<Observation, "id">): string {
		return this.store.addObservation(obs);
	}

	search(query: string, scope?: string): Observation[] {
		return this.store.searchObservations(query, scope);
	}

	confirm(id: string): void {
		confirmObservation(this.store, id);
	}

	contradict(id: string): void {
		contradictObservation(this.store, id);
	}

	applyDecay(decayDays: number = 30): number {
		return decayAll(this.store, decayDays);
	}

	saveLesson(input: LessonInput): string {
		return saveLesson(this.store, input);
	}

	getLessons(agentRole: string, limit = 5): Lesson[] {
		return getRelevantLessons(this.store, agentRole, limit);
	}

	buildContext(agentRole: string, maxMemories = 20): MemoryContext {
		return buildMemoryContext(this.store, agentRole, maxMemories);
	}

	writeContextFile(): void {
		const context = buildMemoryContext(this.store, "all");
		writeContextFile(this.qkDir, context);
	}

	prune(minConfidence: number = 0.2): number {
		return this.store.pruneObservations(minConfidence);
	}

	getStats(): { observations: number; lessons: number; avgConfidence: number } {
		return this.store.getStats();
	}

	close(): void {
		this.store.close();
	}

	private registerDefaultHooks(): void {
		this.hooks.on("task_start", async (ctx) => {
			log.debug({ task: ctx.taskId }, "Task started — loading memories");
		});

		this.hooks.on("agent_complete", async (ctx) => {
			log.debug({ agent: ctx.agentId }, "Agent completed — writing memories");
		});

		this.hooks.on("task_failed", async (ctx) => {
			log.debug({ task: ctx.taskId, error: ctx.error }, "Task failed — recording failure");
		});

		this.hooks.on("session_end", async (ctx) => {
			log.debug({ session: ctx.sessionId }, "Session ended — compressing memories");
		});
	}
}

export { MemoryStore } from "./store";
export { MemoryHooks } from "./hooks";
export { calculateConfidence, confirmObservation, contradictObservation } from "./confidence";
export { extractLesson, saveLesson, getRelevantLessons } from "./lessons";
export { buildMemoryContext, writeContextFile } from "./context-builder";
