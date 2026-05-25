import type { Skill } from "../types/skill";

export interface SkillMatch {
	skill: Skill;
	score: number;
	matchedTrigger: string;
}

export function matchSkills(taskDescription: string, skills: Skill[]): SkillMatch[] {
	const matches: SkillMatch[] = [];
	const descLower = taskDescription.toLowerCase();
	const descWords = new Set(descLower.split(/\s+/));

	for (const skill of skills) {
		let bestScore = 0;
		let bestTrigger = "";

		for (const trigger of skill.triggers) {
			const triggerLower = trigger.toLowerCase();
			const triggerWords = triggerLower.split(/\s+/);

			// Exact substring match
			if (descLower.includes(triggerLower)) {
				const score = Math.min(1.0, triggerLower.length / descLower.length + 0.3);
				if (score > bestScore) {
					bestScore = score;
					bestTrigger = trigger;
				}
				continue;
			}

			// Word overlap score
			const matchedWords = triggerWords.filter((w) => descWords.has(w));
			if (matchedWords.length > 0) {
				const score = matchedWords.length / triggerWords.length;
				if (score > bestScore) {
					bestScore = score;
					bestTrigger = trigger;
				}
			}
		}

		if (bestScore > 0.5) {
			matches.push({ skill, score: bestScore, matchedTrigger: bestTrigger });
		}
	}

	return matches.sort((a, b) => b.score - a.score);
}

export function matchSkillsForRole(
	taskDescription: string,
	skills: Skill[],
	role: string,
): SkillMatch[] {
	const roleSkills = skills.filter(
		(s) => s.agents.length === 0 || s.agents.includes(role),
	);
	return matchSkills(taskDescription, roleSkills);
}
