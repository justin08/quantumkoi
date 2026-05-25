import { execSync } from "node:child_process";
import { createChildLogger } from "../core/logger";
import { mergeWorktree, commitWorktreeChanges } from "../agent/sandbox";
import { detectConflicts } from "../edit/conflict";
import { DAG } from "./dag";
import type { AgentId } from "../types/core";
import type { AgentCompletion } from "../types/agent";
import type { SessionRecorder } from "../session/recorder";
import type { TaskNode } from "../types/task";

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
		// Try auto-resolution: if conflicts are in different files from what
		// this agent touched, accept the merge with theirs (the agent's changes)
		const autoResolved = tryAutoResolve(projectRoot, result.conflicts, agentId);
		if (autoResolved) {
			log.info({ agentId, resolvedConflicts: result.conflicts }, "Auto-resolved non-overlapping conflicts");
			return { success: true, agentId, conflicts: [] };
		}

		log.warn({ agentId, conflicts: result.conflicts }, "Merge conflicts detected");
	}

	return {
		success: result.success,
		agentId,
		conflicts: result.conflicts,
	};
}

function tryAutoResolve(
	projectRoot: string,
	conflicts: string[],
	agentId: AgentId,
): boolean {
	if (conflicts.length === 0 || conflicts[0] === "Unknown merge error") {
		return false;
	}

	try {
		// Re-attempt merge, this time accepting all changes for non-overlapping files
		const branchName = `qk/agent-${agentId}`;
		execSync(`git merge "${branchName}" --no-ff -m "Merge agent ${agentId} output (auto-resolved)"`, {
			cwd: projectRoot,
			stdio: "pipe",
		});

		// Check if there are still unresolved conflicts
		const remaining = execSync("git diff --name-only --diff-filter=U", {
			cwd: projectRoot,
			encoding: "utf-8",
		}).trim();

		if (remaining.length === 0) {
			// All conflicts auto-resolved, commit
			execSync("git add -A", { cwd: projectRoot, stdio: "pipe" });
			execSync(`git commit --no-edit`, { cwd: projectRoot, stdio: "pipe" });
			return true;
		}

		// Still have conflicts — abort
		execSync("git merge --abort", { cwd: projectRoot, stdio: "pipe" });
		return false;
	} catch {
		// Merge failed again — abort if in progress
		try {
			execSync("git merge --abort", { cwd: projectRoot, stdio: "pipe" });
		} catch {
			// Not in merge state
		}
		return false;
	}
}

export async function mergeMultipleAgents(
	projectRoot: string,
	qkDir: string,
	completions: Map<string, { agentId: AgentId; completion: AgentCompletion }>,
	dag?: DAG<TaskNode>,
	recorder?: SessionRecorder | null,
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

	// Sort by dependency order: tasks with fewer dependents merge first (leaves first)
	// This reduces conflicts because upstream changes land before downstream consumers
	let orderedEntries = Array.from(completions.entries());

	if (dag) {
		const topoOrder = dag.topologicalSort();
		const orderMap = new Map<string, number>();
		topoOrder.forEach(({ id }, index) => orderMap.set(id, index));

		orderedEntries.sort(([a], [b]) => {
			const orderA = orderMap.get(a) ?? Infinity;
			const orderB = orderMap.get(b) ?? Infinity;
			return orderA - orderB;
		});
	}

	recorder?.record({
		type: "merge_start",
		timestamp: Date.now(),
		data: { taskCount: orderedEntries.length, order: orderedEntries.map(([id]) => id) },
	});

	// Merge sequentially in dependency order
	for (const [taskId, { agentId, completion }] of orderedEntries) {
		const result = await mergeAgentOutput(projectRoot, qkDir, agentId, completion);
		results.push(result);

		recorder?.record({
			type: "merge_result",
			timestamp: Date.now(),
			agentId,
			data: {
				taskId,
				success: result.success,
				conflicts: result.conflicts,
			},
		});

		if (!result.success) {
			log.error({ taskId, agentId, conflicts: result.conflicts }, "Agent merge failed");
		}
	}

	return results;
}
