import { describe, test, expect } from "bun:test";
import { matchSkills, matchSkillsForRole } from "../../../src/skills/matcher";
import type { Skill } from "../../../src/types/skill";

const makeSkill = (name: string, triggers: string[], agents: string[] = []): Skill => ({
	name,
	description: `${name} skill`,
	triggers,
	agents,
	workflow: [],
	antiRationalization: [],
	violationIndicators: [],
	exitCriteria: [],
});

describe("matchSkills", () => {
	test("matches on exact substring", () => {
		const skills = [makeSkill("tdd", ["write tests", "test-driven"])];
		const matches = matchSkills("write tests for the user service", skills);
		expect(matches.length).toBe(1);
		expect(matches[0].skill.name).toBe("tdd");
	});

	test("matches on word overlap", () => {
		const skills = [makeSkill("security", ["security audit", "vulnerability scan"])];
		const matches = matchSkills("run a security audit on the codebase", skills);
		expect(matches.length).toBe(1);
	});

	test("no match for unrelated description", () => {
		const skills = [makeSkill("tdd", ["write tests", "test-driven development"])];
		const matches = matchSkills("deploy the application to production", skills);
		expect(matches.length).toBe(0);
	});

	test("score never exceeds 1.0", () => {
		// Create a trigger that is very long relative to the description
		const skills = [makeSkill("long", ["a very long trigger phrase that covers many words"])];
		const matches = matchSkills("a very long trigger phrase that covers many words", skills);

		for (const match of matches) {
			expect(match.score).toBeLessThanOrEqual(1.0);
		}
	});

	test("results are sorted by score descending", () => {
		const skills = [
			makeSkill("weak", ["code"]),
			makeSkill("strong", ["code review and quality"]),
		];
		const matches = matchSkills("perform code review and quality checks", skills);

		if (matches.length >= 2) {
			expect(matches[0].score).toBeGreaterThanOrEqual(matches[1].score);
		}
	});

	test("threshold filters low-scoring matches", () => {
		const skills = [makeSkill("vague", ["x"])];
		// Single-character trigger word "x" won't get > 0.5 overlap score
		const matches = matchSkills("build an x-ray viewer application", skills);
		// Should be filtered out by the 0.5 threshold
		for (const match of matches) {
			expect(match.score).toBeGreaterThan(0.5);
		}
	});
});

describe("matchSkillsForRole", () => {
	test("filters skills by role", () => {
		const skills = [
			makeSkill("qa-only", ["write tests"], ["qa"]),
			makeSkill("all-roles", ["write tests"], []),
		];

		const qaMatches = matchSkillsForRole("write tests for the API", skills, "qa");
		const backendMatches = matchSkillsForRole("write tests for the API", skills, "backend");

		// QA should see both (qa-only + all-roles)
		expect(qaMatches.length).toBe(2);

		// Backend should only see all-roles
		expect(backendMatches.length).toBe(1);
		expect(backendMatches[0].skill.name).toBe("all-roles");
	});

	test("empty agents array means all roles", () => {
		const skills = [makeSkill("universal", ["deploy app"], [])];
		const matches = matchSkillsForRole("deploy app to production", skills, "devops");
		expect(matches.length).toBe(1);
	});
});
