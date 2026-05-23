import { execSync } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { createChildLogger } from "../core/logger";
import type { AgentId } from "../types/core";

const log = createChildLogger("agent:sandbox");

export interface WorktreeInfo {
	path: string;
	branch: string;
	agentId: AgentId;
}

export function createWorktree(
	projectRoot: string,
	qkDir: string,
	agentId: AgentId,
	baseBranch?: string,
): WorktreeInfo {
	const branchName = `qk/agent-${agentId}`;
	const worktreePath = join(qkDir, "worktrees", agentId);

	log.info({ agentId, branchName, worktreePath }, "Creating worktree");

	// Create branch from current HEAD or specified base
	const base = baseBranch || "HEAD";

	try {
		execSync(`git worktree add -b "${branchName}" "${worktreePath}" ${base}`, {
			cwd: projectRoot,
			stdio: "pipe",
		});
	} catch (err) {
		// Branch may already exist — try without -b
		try {
			execSync(`git worktree add "${worktreePath}" "${branchName}"`, {
				cwd: projectRoot,
				stdio: "pipe",
			});
		} catch {
			throw new Error(
				`Failed to create worktree for agent ${agentId}: ${err instanceof Error ? err.message : String(err)}`,
			);
		}
	}

	log.info({ agentId, worktreePath }, "Worktree created");

	return { path: worktreePath, branch: branchName, agentId };
}

export function destroyWorktree(
	projectRoot: string,
	agentId: AgentId,
	qkDir: string,
): void {
	const worktreePath = join(qkDir, "worktrees", agentId);
	const branchName = `qk/agent-${agentId}`;

	log.info({ agentId, worktreePath }, "Destroying worktree");

	try {
		execSync(`git worktree remove "${worktreePath}" --force`, {
			cwd: projectRoot,
			stdio: "pipe",
		});
	} catch {
		// Manual cleanup if git command fails
		if (existsSync(worktreePath)) {
			rmSync(worktreePath, { recursive: true, force: true });
		}
		try {
			execSync("git worktree prune", { cwd: projectRoot, stdio: "pipe" });
		} catch {
			// Ignore prune errors
		}
	}

	// Clean up the branch
	try {
		execSync(`git branch -D "${branchName}"`, {
			cwd: projectRoot,
			stdio: "pipe",
		});
	} catch {
		// Branch may not exist
	}
}

export function getWorktreeDiff(
	projectRoot: string,
	agentId: AgentId,
	qkDir: string,
): string {
	const worktreePath = join(qkDir, "worktrees", agentId);

	try {
		const diff = execSync("git diff HEAD", {
			cwd: worktreePath,
			encoding: "utf-8",
		});
		return diff;
	} catch {
		return "";
	}
}

export function commitWorktreeChanges(
	agentId: AgentId,
	qkDir: string,
	message: string,
): void {
	const worktreePath = join(qkDir, "worktrees", agentId);

	try {
		execSync("git add -A", { cwd: worktreePath, stdio: "pipe" });
		execSync(`git commit -m "${message.replace(/"/g, '\\"')}"`, {
			cwd: worktreePath,
			stdio: "pipe",
		});
	} catch {
		log.warn({ agentId }, "No changes to commit");
	}
}

export function mergeWorktree(
	projectRoot: string,
	agentId: AgentId,
	qkDir: string,
): { success: boolean; conflicts: string[] } {
	const branchName = `qk/agent-${agentId}`;

	try {
		execSync(`git merge "${branchName}" --no-ff -m "Merge agent ${agentId} output"`, {
			cwd: projectRoot,
			stdio: "pipe",
		});
		return { success: true, conflicts: [] };
	} catch (err) {
		// Check for merge conflicts
		try {
			const conflictOutput = execSync("git diff --name-only --diff-filter=U", {
				cwd: projectRoot,
				encoding: "utf-8",
			});
			const conflicts = conflictOutput.split("\n").filter(Boolean);

			// Abort the merge
			execSync("git merge --abort", { cwd: projectRoot, stdio: "pipe" });

			return { success: false, conflicts };
		} catch {
			return { success: false, conflicts: ["Unknown merge error"] };
		}
	}
}
