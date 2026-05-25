import { Database } from "bun:sqlite";
import { readdirSync, statSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { createChildLogger } from "../../core/logger";
import { openDatabase, clearFileData, getFileHash, setFileRecord } from "../db";
import { parseFile, detectLanguage, type ParseResult } from "./parser";
import type { SymbolNode, SymbolEdge } from "../../types/code-intel";

const log = createChildLogger("code-intel:graph");

export class SymbolGraph {
	private db: Database;
	private projectRoot: string;
	private excludePatterns: string[];

	constructor(qkDir: string, projectRoot: string, exclude: string[] = []) {
		this.db = openDatabase(qkDir);
		this.projectRoot = projectRoot;
		this.excludePatterns = exclude.length > 0 ? exclude : ["node_modules", "dist", ".git", ".qk", "__pycache__"];
	}

	indexProject(): { filesIndexed: number; symbolsFound: number } {
		let filesIndexed = 0;
		let symbolsFound = 0;

		const files = this.collectFiles(this.projectRoot);
		log.info({ fileCount: files.length }, "Starting project indexing");

		const transaction = this.db.transaction(() => {
			for (const filePath of files) {
				const result = this.indexFile(filePath);
				if (result) {
					filesIndexed++;
					symbolsFound += result.symbolCount;
				}
			}
		});

		transaction();

		log.info({ filesIndexed, symbolsFound }, "Indexing complete");
		return { filesIndexed, symbolsFound };
	}

	indexFile(filePath: string): { symbolCount: number } | null {
		const content = readFileSync(filePath, "utf-8");
		const hash = this.quickHash(content);

		// Skip if unchanged
		const existingHash = getFileHash(this.db, filePath);
		if (existingHash === hash) {
			return null;
		}

		const language = detectLanguage(filePath);
		if (!language) return null;

		// Clear old data
		clearFileData(this.db, filePath);

		// Parse
		const result = parseFile(filePath, hash);
		if (!result) return null;

		// Insert symbols
		const insertSymbol = this.db.prepare(`
			INSERT INTO symbols (name, qualified_name, kind, file_path, start_line, end_line, language, signature, docstring, layer, file_hash)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		`);

		const symbolIds = new Map<string, number>();

		for (const sym of result.symbols) {
			const info = insertSymbol.run(
				sym.name,
				sym.qualifiedName,
				sym.kind,
				sym.filePath,
				sym.startLine,
				sym.endLine,
				sym.language,
				sym.signature ?? null,
				sym.docstring ?? null,
				sym.layer ?? null,
				sym.fileHash,
			);
			symbolIds.set(sym.qualifiedName, Number(info.lastInsertRowid));
		}

		// Insert edges (resolve names to IDs where possible)
		const insertEdge = this.db.prepare(`
			INSERT OR IGNORE INTO edges (from_id, to_id, kind, file_path, line)
			VALUES (?, ?, ?, ?, ?)
		`);

		for (const edge of result.edges) {
			const fromId = symbolIds.get(edge.sourceName);
			const toId = symbolIds.get(edge.targetName);
			if (fromId && toId) {
				insertEdge.run(fromId, toId, edge.kind, edge.filePath, edge.line);
			}
		}

		// Record file
		setFileRecord(this.db, filePath, hash, language);

		return { symbolCount: result.symbols.length };
	}

	findSymbol(query: string, limit = 20): SymbolNode[] {
		const stmt = this.db.prepare(`
			SELECT s.* FROM symbols_fts f
			JOIN symbols s ON s.id = f.rowid
			WHERE symbols_fts MATCH ?
			LIMIT ?
		`);

		return (stmt.all(query, limit) as SymbolNode[]).map(this.rowToSymbol);
	}

	findSymbolByName(name: string): SymbolNode[] {
		const stmt = this.db.prepare("SELECT * FROM symbols WHERE name = ? OR qualified_name = ?");
		return (stmt.all(name, name) as SymbolNode[]).map(this.rowToSymbol);
	}

	findSymbolsInFile(filePath: string): SymbolNode[] {
		const stmt = this.db.prepare("SELECT * FROM symbols WHERE file_path = ? ORDER BY start_line");
		return (stmt.all(filePath) as SymbolNode[]).map(this.rowToSymbol);
	}

	getCallers(symbolId: number, depth = 1): SymbolNode[] {
		const results: SymbolNode[] = [];
		const visited = new Set<number>();

		this.getCallersRecursive(symbolId, depth, visited, results);
		return results;
	}

	getCallees(symbolId: number, depth = 1): SymbolNode[] {
		const results: SymbolNode[] = [];
		const visited = new Set<number>();

		this.getCalleesRecursive(symbolId, depth, visited, results);
		return results;
	}

	getImporters(filePath: string): string[] {
		const stmt = this.db.prepare(`
			SELECT DISTINCT e.file_path FROM edges e
			JOIN symbols s ON s.id = e.to_id
			WHERE s.file_path = ? AND e.kind = 'imports'
		`);
		return (stmt.all(filePath) as Array<{ file_path: string }>).map((r) => r.file_path);
	}

	getStats(): { files: number; symbols: number; edges: number } {
		const files = (this.db.prepare("SELECT COUNT(*) as count FROM files").get() as { count: number }).count;
		const symbols = (this.db.prepare("SELECT COUNT(*) as count FROM symbols").get() as { count: number }).count;
		const edges = (this.db.prepare("SELECT COUNT(*) as count FROM edges").get() as { count: number }).count;
		return { files, symbols, edges };
	}

	close(): void {
		this.db.close();
	}

	private getCallersRecursive(symbolId: number, depth: number, visited: Set<number>, results: SymbolNode[]): void {
		if (depth <= 0 || visited.has(symbolId)) return;
		visited.add(symbolId);

		const stmt = this.db.prepare(`
			SELECT s.* FROM edges e
			JOIN symbols s ON s.id = e.from_id
			WHERE e.to_id = ? AND e.kind = 'calls'
		`);

		const callers = (stmt.all(symbolId) as SymbolNode[]).map(this.rowToSymbol);
		for (const caller of callers) {
			results.push(caller);
			this.getCallersRecursive(caller.id, depth - 1, visited, results);
		}
	}

	private getCalleesRecursive(symbolId: number, depth: number, visited: Set<number>, results: SymbolNode[]): void {
		if (depth <= 0 || visited.has(symbolId)) return;
		visited.add(symbolId);

		const stmt = this.db.prepare(`
			SELECT s.* FROM edges e
			JOIN symbols s ON s.id = e.to_id
			WHERE e.from_id = ? AND e.kind = 'calls'
		`);

		const callees = (stmt.all(symbolId) as SymbolNode[]).map(this.rowToSymbol);
		for (const callee of callees) {
			results.push(callee);
			this.getCalleesRecursive(callee.id, depth - 1, visited, results);
		}
	}

	private rowToSymbol(row: Record<string, unknown>): SymbolNode {
		return {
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
		};
	}

	private collectFiles(dir: string): string[] {
		const files: string[] = [];

		const entries = readdirSync(dir, { withFileTypes: true });
		for (const entry of entries) {
			if (this.excludePatterns.includes(entry.name)) continue;
			if (entry.name.startsWith(".")) continue;

			const fullPath = join(dir, entry.name);

			if (entry.isDirectory()) {
				files.push(...this.collectFiles(fullPath));
			} else if (entry.isFile() && detectLanguage(fullPath)) {
				files.push(fullPath);
			}
		}

		return files;
	}

	private quickHash(content: string): string {
		// Bun has a built-in hash function
		const hasher = new Bun.CryptoHasher("md5");
		hasher.update(content);
		return hasher.digest("hex");
	}
}
