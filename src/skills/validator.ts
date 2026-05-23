import type { Skill } from "../types/skill";

export interface SkillValidationResult {
	valid: boolean;
	errors: string[];
	warnings: string[];
}

export function validateSkill(skill: Skill): SkillValidationResult {
	const errors: string[] = [];
	const warnings: string[] = [];

	if (!skill.name || skill.name === "unnamed-skill") {
		errors.push("Skill must have a name (# Title)");
	}

	if (skill.triggers.length === 0) {
		warnings.push("No trigger phrases defined — skill won't auto-activate");
	}

	if (skill.agents.length === 0) {
		warnings.push("No agent roles specified — skill applies to all agents");
	}

	if (skill.workflow.length === 0) {
		errors.push("Skill must have at least one workflow step");
	}

	if (skill.antiRationalization.length < 2) {
		warnings.push("Anti-rationalization table should have at least 2 entries for effectiveness");
	}

	if (skill.exitCriteria.length === 0) {
		errors.push("Skill must have at least one exit criterion");
	}

	if (skill.violationIndicators.length === 0) {
		warnings.push("No violation indicators defined — harder to detect skill violations");
	}

	// Check that exit criteria have varied evidence types
	const evidenceTypes = new Set(skill.exitCriteria.map((c) => c.evidenceType));
	if (evidenceTypes.size === 1 && evidenceTypes.has("manual")) {
		warnings.push("All exit criteria are manual — consider adding automated evidence requirements");
	}

	return {
		valid: errors.length === 0,
		errors,
		warnings,
	};
}
