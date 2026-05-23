import { existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { ProjectNotFoundError } from "./errors";

export interface ProjectRoot {
	root: string;
	qkDir: string;
}

export function findProjectRoot(startDir?: string): ProjectRoot {
	let dir = startDir || process.cwd();

	while (true) {
		const qkDir = join(dir, ".qk");
		if (existsSync(qkDir)) {
			return { root: dir, qkDir };
		}

		const parent = dirname(dir);
		if (parent === dir) {
			throw new ProjectNotFoundError(startDir || process.cwd());
		}
		dir = parent;
	}
}

export function isQKProject(dir?: string): boolean {
	try {
		findProjectRoot(dir);
		return true;
	} catch {
		return false;
	}
}

export function getQKDir(startDir?: string): string {
	return findProjectRoot(startDir).qkDir;
}
