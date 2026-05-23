import { Command } from "commander";
import { join } from "node:path";
import { findProjectRoot } from "../../core/project";
import { SkillManager } from "../../skills/index";

export const skillsCommand = new Command("skills")
	.description("Manage agent skills");

skillsCommand
	.command("list")
	.description("List loaded skills (built-in and user)")
	.action(async () => {
		try {
			const { root } = findProjectRoot();
			const builtInDir = join(import.meta.dir, "../../skills/built-in");
			const userDir = join(root, "skills");

			const manager = new SkillManager(builtInDir, userDir);
			manager.loadAll();

			const skills = manager.getAllSkills();

			if (skills.length === 0) {
				console.log("No skills found.");
				return;
			}

			console.log(`Loaded ${skills.length} skill(s):\n`);

			for (const skill of skills) {
				console.log(`  ${skill.name}`);
				if (skill.description) console.log(`    ${skill.description}`);
				console.log(`    Triggers: ${skill.triggers.join(", ") || "none"}`);
				console.log(`    Agents: ${skill.agents.join(", ") || "all"}`);
				console.log(`    Steps: ${skill.workflow.length} | Anti-rat: ${skill.antiRationalization.length} | Exit criteria: ${skill.exitCriteria.length}`);
				console.log("");
			}
		} catch (err) {
			console.error(err instanceof Error ? err.message : String(err));
			process.exit(1);
		}
	});

skillsCommand
	.command("validate <file>")
	.description("Validate a skill file against the anatomy spec")
	.action(async (file: string) => {
		try {
			const { root } = findProjectRoot();
			const builtInDir = join(import.meta.dir, "../../skills/built-in");

			const manager = new SkillManager(builtInDir);
			const result = manager.validate(file);

			if (result.valid) {
				console.log("Skill file is valid.");
			} else {
				console.log("Skill file has errors:");
				for (const err of result.errors) {
					console.log(`  ERROR: ${err}`);
				}
			}

			if (result.warnings.length > 0) {
				console.log("\nWarnings:");
				for (const warn of result.warnings) {
					console.log(`  WARN: ${warn}`);
				}
			}
		} catch (err) {
			console.error(err instanceof Error ? err.message : String(err));
			process.exit(1);
		}
	});

skillsCommand
	.command("add <file>")
	.description("Add a user skill to the project")
	.action(async (file: string) => {
		try {
			const { root } = findProjectRoot();
			const builtInDir = join(import.meta.dir, "../../skills/built-in");
			const userDir = join(root, "skills");

			const manager = new SkillManager(builtInDir, userDir);
			manager.addUserSkill(file);

			console.log(`Skill added to ${userDir}`);
		} catch (err) {
			console.error(err instanceof Error ? err.message : String(err));
			process.exit(1);
		}
	});
