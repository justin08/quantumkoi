import { Database } from "bun:sqlite";
import type { SymbolNode, ImpactResult } from "../../types/code-intel";

export class ImpactAnalyzer {
	constructor(private db: Database) {}

	analyze(symbolId: number, maxDepth = 3): ImpactResult {
		const directlyAffected: SymbolNode[] = [];
		const transitivelyAffected: SymbolNode[] = [];
		const affectedFiles = new Set<string>();
		const visited = new Set<number>();

		visited.add(symbolId);

		// BFS
		let currentLevel = [symbolId];
		let depth = 0;

		while (currentLevel.length > 0 && depth < maxDepth) {
			depth++;
			const nextLevel: number[] = [];

			for (const id of currentLevel) {
				const dependents = this.getDependents(id);

				for (const dep of dependents) {
					if (visited.has(dep.id)) continue;
					visited.add(dep.id);

					if (depth === 1) {
						directlyAffected.push(dep);
					} else {
						transitivelyAffected.push(dep);
					}

					affectedFiles.add(dep.filePath);
					nextLevel.push(dep.id);
				}
			}

			currentLevel = nextLevel;
		}

		return {
			directlyAffected,
			transitivelyAffected,
			affectedFiles: Array.from(affectedFiles),
			depth,
		};
	}

	private getDependents(symbolId: number): SymbolNode[] {
		const stmt = this.db.prepare(`
			SELECT s.* FROM edges e
			JOIN symbols s ON s.id = e.from_id
			WHERE e.to_id = ?
		`);

		return (stmt.all(symbolId) as Array<Record<string, unknown>>).map((row) => ({
			id: row.id as number,
			name: row.name as string,
			qualifiedName: (row.qualified_name ?? row.qualifiedName) as string,
			kind: row.kind as SymbolNode["kind"],
			filePath: (row.file_path ?? row.filePath) as string,
			startLine: (row.start_line ?? row.startLine) as number,
			endLine: (row.end_line ?? row.endLine) as number,
			language: row.language as string,
			signature: row.signature as string | undefined,
			docstring: row.docstring as string | undefined,
			layer: row.layer as SymbolNode["layer"],
			fileHash: (row.file_hash ?? row.fileHash) as string,
		}));
	}
}
