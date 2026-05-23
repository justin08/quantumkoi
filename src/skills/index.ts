import { readdirSync, existsSync, copyFileSync, mkdirSync } from "node:fs";
import { join, basename } from "node:path";
import { createChildLogger } from "../core/logger";
import { parseSkillFile } from "./parser";
import { validateSkill, type SkillValidationResult } from "./validator";
import { matchSkills, matchSkillsForRole, type SkillMatch } from "./matcher";
import type { Skill } from "../types/skill";

const log = createChildLogger("skills");

export class SkillManager {
	private builtInSkills: Skill[] = [];
	private userSkills: Skill[] = [];

	constructor(
		private builtInDir: string,
		private userDir?: string,
	) {}

	loadAll(): void {
		this.builtInSkills = this.loadFromDir(this.builtInDir);
		if (this.userDir && existsSync(this.userDir)) {
			this.userSkills = this.loadFromDir(this.userDir);
		}
		log.info(
			{ builtIn: this.builtInSkills.length, user: this.userSkills.length },
			"Skills loaded",
		);
	}

	getAllSkills(): Skill[] {
		return [...this.builtInSkills, ...this.userSkills];
	}

	getForTask(taskDescription: string): SkillMatch[] {
		return matchSkills(taskDescription, this.getAllSkills());
	}

	getForRole(taskDescription: string, role: string): SkillMatch[] {
		return matchSkillsForRole(taskDescription, this.getAllSkills(), role);
	}

	validate(filePath: string): SkillValidationResult {
		const skill = parseSkillFile(filePath);
		return validateSkill(skill);
	}

	addUserSkill(filePath: string): void {
		if (!this.userDir) {
			throw new Error("No user skills directory configured");
		}

		if (!existsSync(this.userDir)) {
			mkdirSync(this.userDir, { recursive: true });
		}

		const dest = join(this.userDir, basename(filePath));
		copyFileSync(filePath, dest);

		const skill = parseSkillFile(dest);
		this.userSkills.push(skill);

		log.info({ skill: skill.name, dest }, "User skill added");
	}

	private loadFromDir(dir: string): Skill[] {
		if (!existsSync(dir)) return [];

		const files = readdirSync(dir).filter((f) => f.endsWith(".md"));
		const skills: Skill[] = [];

		for (const file of files) {
			try {
				const skill = parseSkillFile(join(dir, file));
				skills.push(skill);
			} catch (err) {
				log.warn({ file, error: err }, "Failed to parse skill file");
			}
		}

		return skills;
	}
}

export { parseSkillFile, parseSkillContent } from "./parser";
export { validateSkill } from "./validator";
export { matchSkills, matchSkillsForRole } from "./matcher";
