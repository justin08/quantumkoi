import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { MemoryStore } from "./store";
import type { Observation, Lesson } from "../types/memory";
import { createChildLogger } from "../core/logger";

const log = createChildLogger("memory:context");

export interface MemoryContext {
	observations: Observation[];
	lessons: Lesson[];
	contextText: string;
}

export function buildMemoryContext(
	store: MemoryStore,
	agentRole: string,
	maxMemories: number = 20,
): MemoryContext {
	// Get project-scoped observations
	const projectObs = store.getByScope("project", maxMemories);

	// Get agent-scoped observations
	const agentObs = store
		.getByScope("agent")
		.filter((o) => o.sourceId === agentRole)
		.slice(0, Math.floor(maxMemories / 2));

	// Get relevant lessons
	const lessons = store.getLessonsForRole(agentRole, 5);

	// Combine and sort by confidence
	const allObs = [...projectObs, ...agentObs]
		.sort((a, b) => b.confidence - a.confidence)
		.slice(0, maxMemories);

	const contextText = formatMemoryContext(allObs, lessons);

	return { observations: allObs, lessons, contextText };
}

function formatMemoryContext(observations: Observation[], lessons: Lesson[]): string {
	const parts: string[] = ["## Project Memory\n"];

	if (observations.length > 0) {
		parts.push("### Known Facts\n");
		for (const obs of observations) {
			const confidenceTag =
				obs.confidence >= 0.8
					? "[high confidence]"
					: obs.confidence >= 0.5
						? "[medium confidence]"
						: "[low confidence]";
			parts.push(`- ${confidenceTag} ${obs.content}`);
		}
		parts.push("");
	}

	if (lessons.length > 0) {
		parts.push("### Lessons Learned\n");
		for (const lesson of lessons) {
			const icon = lesson.outcome === "success" ? "+" : lesson.outcome === "failure" ? "!" : "~";
			parts.push(`- [${icon}] ${lesson.whatHappened}`);
			if (lesson.whyItWorked) {
				parts.push(`  Why it worked: ${lesson.whyItWorked}`);
			}
			if (lesson.whyItFailed) {
				parts.push(`  Why it failed: ${lesson.whyItFailed}`);
			}
			if (lesson.whatWasFixed) {
				parts.push(`  Fix applied: ${lesson.whatWasFixed}`);
			}
		}
		parts.push("");
	}

	return parts.join("\n");
}

export function writeContextFile(qkDir: string, context: MemoryContext): void {
	const filePath = join(qkDir, "context.md");
	writeFileSync(filePath, context.contextText);
	log.debug({ filePath }, "Context file written");
}
