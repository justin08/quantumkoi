import { readFileSync } from "node:fs";
import type { Skill, WorkflowStep, AntiRationalizationEntry, ExitCriterion } from "../types/skill";

export function parseSkillFile(filePath: string): Skill {
	const content = readFileSync(filePath, "utf-8");
	return parseSkillContent(content);
}

export function parseSkillContent(content: string): Skill {
	const lines = content.split("\n");

	const name = extractTitle(lines);
	const metadata = extractSection(lines, "Metadata");
	const workflow = extractSection(lines, "Workflow");
	const antiRat = extractSection(lines, "Anti-Rationalization");
	const violations = extractSection(lines, "Violation Indicators");
	const exitCriteria = extractSection(lines, "Exit Criteria");

	return {
		name: name || "unnamed-skill",
		description: extractMetadataField(metadata, "description") || "",
		triggers: extractMetadataList(metadata, "triggers"),
		agents: extractMetadataList(metadata, "agents"),
		workflow: parseWorkflow(workflow),
		antiRationalization: parseAntiRationalization(antiRat),
		violationIndicators: parseList(violations),
		exitCriteria: parseExitCriteria(exitCriteria),
	};
}

function extractTitle(lines: string[]): string | null {
	for (const line of lines) {
		const match = line.match(/^#\s+(.+)/);
		if (match) return match[1].trim();
	}
	return null;
}

function extractSection(lines: string[], sectionName: string): string[] {
	const sectionLines: string[] = [];
	let inSection = false;

	for (const line of lines) {
		if (line.match(new RegExp(`^##\\s+${sectionName}`, "i"))) {
			inSection = true;
			continue;
		}

		if (inSection && line.match(/^##\s+/)) {
			break;
		}

		if (inSection) {
			sectionLines.push(line);
		}
	}

	return sectionLines;
}

function extractMetadataField(lines: string[], field: string): string | null {
	for (const line of lines) {
		const match = line.match(new RegExp(`^-\\s*${field}:\\s*(.+)`, "i"));
		if (match) return match[1].trim();
	}
	return null;
}

function extractMetadataList(lines: string[], field: string): string[] {
	for (const line of lines) {
		const match = line.match(new RegExp(`^-\\s*${field}:\\s*\\[(.+)\\]`, "i"));
		if (match) {
			return match[1]
				.split(",")
				.map((s) => s.trim().replace(/^["']|["']$/g, ""));
		}
	}
	return [];
}

function parseWorkflow(lines: string[]): WorkflowStep[] {
	const steps: WorkflowStep[] = [];
	let stepNum = 0;

	for (const line of lines) {
		const match = line.match(/^\d+\.\s+(.+)/);
		if (match) {
			stepNum++;
			const instruction = match[1].trim();

			// Check for verification gate (text in square brackets or after "Verify:")
			const gateMatch = instruction.match(/\[(.+?)\]$/) || instruction.match(/Verify:\s*(.+)$/i);

			steps.push({
				number: stepNum,
				instruction: instruction.replace(/\[.+?\]$/, "").trim(),
				verificationGate: gateMatch ? gateMatch[1].trim() : undefined,
			});
		}
	}

	return steps;
}

function parseAntiRationalization(lines: string[]): AntiRationalizationEntry[] {
	const entries: AntiRationalizationEntry[] = [];

	// Parse markdown table
	let inTable = false;
	for (const line of lines) {
		const trimmed = line.trim();

		// Skip header row and separator
		if (trimmed.match(/^\|.*Excuse.*\|/i)) {
			inTable = true;
			continue;
		}
		if (trimmed.match(/^\|[\s-|]+\|$/)) continue;

		if (inTable && trimmed.startsWith("|") && trimmed.endsWith("|")) {
			const cells = trimmed
				.split("|")
				.filter((c) => c.trim() !== "")
				.map((c) => c.trim());

			if (cells.length >= 2) {
				entries.push({
					excuse: cells[0].replace(/^["']|["']$/g, ""),
					counterArgument: cells[1].replace(/^["']|["']$/g, ""),
				});
			}
		}
	}

	return entries;
}

function parseList(lines: string[]): string[] {
	return lines
		.filter((line) => line.trim().match(/^[-*]\s+/))
		.map((line) => line.trim().replace(/^[-*]\s+/, ""));
}

function parseExitCriteria(lines: string[]): ExitCriterion[] {
	return lines
		.filter((line) => line.trim().match(/^-\s+\[[\sx]\]/i))
		.map((line) => {
			const text = line.trim().replace(/^-\s+\[[\sx]\]\s*/i, "");

			// Detect evidence type from keywords (order matters — more specific first)
			let evidenceType: ExitCriterion["evidenceType"] = "manual";
			if (text.match(/coverage/i)) evidenceType = "coverage_report";
			else if (text.match(/test|spec/i)) evidenceType = "test_output";
			else if (text.match(/build|compile|CI/i)) evidenceType = "build_result";
			else if (text.match(/screenshot|visual/i)) evidenceType = "screenshot";
			else if (text.match(/log|output/i)) evidenceType = "log";

			return { description: text, evidenceType };
		});
}
