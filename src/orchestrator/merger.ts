import { createChildLogger } from "../core/logger";
import { mergeWorktree, commitWorktreeChanges } from "../agent/sandbox";
import { detectConflicts } from "../edit/conflict";
import type { AgentId } from "../types/core";
import type { AgentCompletion } from "../types/agent";

const log = createChildLogger("orchestrator:merger");

export interface MergeResult {
	success: boolean;
	agentId: AgentId;
	conflicts: string[];
}

export async function mergeAgentOutput(
	projectRoot: string,
	qkDir: string,
	agentId: AgentId,
	completion: AgentCompletion,
): Promise<MergeResult> {
	log.info({ agentId, edits: completion.edits.length, newFiles: completion.newFiles.length }, "Merging agent output");

	// Commit changes in the worktree
	commitWorktreeChanges(agentId, qkDir, `Agent ${agentId}: ${completion.taskId}`);

	// Merge into main branch
	const result = mergeWorktree(projectRoot, agentId, qkDir);

	if (!result.success) {
		log.warn({ agentId, conflicts: result.conflicts }, "Merge conflicts detected");
	}

	return {
		success: result.success,
		agentId,
		conflicts: result.conflicts,
	};
}

export async function mergeMultipleAgents(
	projectRoot: string,
	qkDir: string,
	completions: Map<string, { agentId: AgentId; completion: AgentCompletion }>,
): Promise<MergeResult[]> {
	const results: MergeResult[] = [];

	// Check for edit conflicts between agents before merging
	const allEdits = Array.from(completions.values()).flatMap((c) => c.completion.edits);
	const conflictReport = detectConflicts(allEdits);

	if (conflictReport.hasConflicts) {
		log.warn(
			{ conflictCount: conflictReport.conflicts.length },
			"Edit conflicts detected between agents",
		);
	}

	// Merge sequentially (order matters for conflict resolution)
	for (const [taskId, { agentId, completion }] of completions) {
		const result = await mergeAgentOutput(projectRoot, qkDir, agentId, completion);
		results.push(result);

		if (!result.success) {
			log.error({ taskId, agentId, conflicts: result.conflicts }, "Agent merge failed");
		}
	}

	return results;
}
