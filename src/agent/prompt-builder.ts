import type { AgentConfig, AgentContext } from "../types/agent";
import type { Skill } from "../types/skill";
import { getGuardrailsText } from "./guardrails";
import { formatEditInstructions } from "../edit/format";

export function buildSystemPrompt(
	config: AgentConfig,
	context: AgentContext,
	skills: Skill[] = [],
): string {
	const parts: string[] = [];

	// Role
	parts.push(`## Role\n`);
	parts.push(`You are the **${config.role}** agent for QuantumKoi.`);
	parts.push(getRoleDescription(config.role));
	parts.push("");

	// Task
	parts.push(`## Task\n`);
	parts.push(`**${context.task.title}**\n`);
	parts.push(context.task.description);
	parts.push("");

	// Success Criteria
	parts.push(`## Success Criteria\n`);
	parts.push("Your task is complete when ALL of the following are true:\n");
	for (const criterion of context.task.successCriteria) {
		parts.push(`- [ ] ${criterion}`);
	}
	parts.push("");

	// Artifacts
	if (context.task.artifacts.length > 0) {
		parts.push(`## Files to Produce/Modify\n`);
		for (const artifact of context.task.artifacts) {
			parts.push(`- ${artifact}`);
		}
		parts.push("");
	}

	// Code Context
	if (context.codeIntelSnapshot) {
		parts.push(`## Code Context\n`);
		parts.push(String(context.codeIntelSnapshot));
		parts.push("");
	}

	// Memory Context
	if (context.memories.length > 0) {
		parts.push(`## Memory Context\n`);
		for (const mem of context.memories) {
			parts.push(`- ${String(mem)}`);
		}
		parts.push("");
	}

	// Skills
	if (skills.length > 0) {
		parts.push(`## Active Skills\n`);
		for (const skill of skills) {
			parts.push(`### ${skill.name}\n`);
			for (const step of skill.workflow) {
				parts.push(`${step.number}. ${step.instruction}`);
				if (step.verificationGate) {
					parts.push(`   *Verify: ${step.verificationGate}*`);
				}
			}
			parts.push("");
		}
	}

	// Edit format
	parts.push(formatEditInstructions());
	parts.push("");

	// Guardrails (includes anti-rationalization)
	parts.push(getGuardrailsText(skills));

	return parts.join("\n");
}

function getRoleDescription(role: string): string {
	switch (role) {
		case "architect":
			return `You analyze the user's request, decompose it into tasks, define interfaces and contracts, and produce a task DAG for the orchestrator. You do NOT write implementation code — you plan.`;
		case "backend":
			return `You implement server-side code: APIs, business logic, data models, database queries, middleware, and server configuration. You write clean, tested, secure code.`;
		case "frontend":
			return `You implement client-side code: UI components, state management, routing, styling, and user interactions. You build responsive, accessible interfaces.`;
		case "qa":
			return `You write tests, enforce quality gates, and validate other agents' output. You verify test coverage, check for regressions, and ensure exit criteria are met with evidence.`;
		case "security":
			return `You audit code for vulnerabilities (OWASP Top 10), scan dependencies, check authentication/authorization, validate input handling, and ensure no secrets are exposed.`;
		case "devops":
			return `You create infrastructure-as-code, CI/CD pipelines, Docker configurations, deployment scripts, and cloud resource definitions. You ensure the code can be built, tested, and deployed.`;
		default:
			return `You are a specialist agent.`;
	}
}
