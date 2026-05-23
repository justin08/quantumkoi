import { createChildLogger } from "../core/logger";
import type { MemoryStore } from "./store";
import type { Lesson } from "../types/memory";

const log = createChildLogger("memory:lessons");

export interface LessonInput {
	sessionId: string;
	agentRole: string;
	outcome: "success" | "failure" | "retry";
	taskDescription: string;
	result: string;
	errorMessage?: string;
	fixApplied?: string;
	tags?: string[];
}

export function extractLesson(input: LessonInput): Omit<Lesson, "id"> {
	const lesson: Omit<Lesson, "id"> = {
		sessionId: input.sessionId,
		outcome: input.outcome,
		whatHappened: `Task: ${input.taskDescription}\nResult: ${input.result}`,
		agentRole: input.agentRole,
		tags: input.tags || [],
		confidence: input.outcome === "success" ? 0.7 : 0.5,
		createdAt: Date.now(),
	};

	if (input.outcome === "success") {
		lesson.whyItWorked = input.result;
	} else if (input.outcome === "failure") {
		lesson.whyItFailed = input.errorMessage || input.result;
	} else if (input.outcome === "retry") {
		lesson.whyItFailed = input.errorMessage;
		lesson.whatWasFixed = input.fixApplied;
	}

	return lesson;
}

export function saveLesson(store: MemoryStore, input: LessonInput): string {
	const lesson = extractLesson(input);
	const id = store.addLesson(lesson);
	log.info({ id, outcome: input.outcome, role: input.agentRole }, "Lesson saved");
	return id;
}

export function getRelevantLessons(
	store: MemoryStore,
	agentRole: string,
	limit = 5,
): Lesson[] {
	return store.getLessonsForRole(agentRole, limit);
}

export function getFailureLessons(store: MemoryStore, limit = 10): Lesson[] {
	return store.getLessonsByOutcome("failure", limit);
}
