import { SymbolGraph } from "./structural/graph";
import { ImpactAnalyzer } from "./structural/impact";
import { CodeIntelWatcher } from "./structural/watcher";
import { openDatabase } from "./db";
import { createChildLogger } from "../core/logger";
import type { SymbolNode, ImpactResult } from "../types/code-intel";

const log = createChildLogger("code-intel");

export class CodeIntelEngine {
	private graph: SymbolGraph;
	private watcher: CodeIntelWatcher | null = null;
	private qkDir: string;
	private projectRoot: string;
	private exclude: string[];

	constructor(qkDir: string, projectRoot: string, exclude: string[] = []) {
		this.qkDir = qkDir;
		this.projectRoot = projectRoot;
		this.exclude = exclude;
		this.graph = new SymbolGraph(qkDir, projectRoot, exclude);
	}

	index(): { filesIndexed: number; symbolsFound: number } {
		log.info("Starting code intelligence indexing");
		return this.graph.indexProject();
	}

	startWatching(): void {
		this.watcher = new CodeIntelWatcher(this.graph, this.projectRoot, this.exclude);
		this.watcher.start();
	}

	stopWatching(): void {
		this.watcher?.stop();
		this.watcher = null;
	}

	search(query: string, limit = 20): SymbolNode[] {
		return this.graph.findSymbol(query, limit);
	}

	findByName(name: string): SymbolNode[] {
		return this.graph.findSymbolByName(name);
	}

	findInFile(filePath: string): SymbolNode[] {
		return this.graph.findSymbolsInFile(filePath);
	}

	getCallers(symbolId: number, depth = 2): SymbolNode[] {
		return this.graph.getCallers(symbolId, depth);
	}

	getCallees(symbolId: number, depth = 2): SymbolNode[] {
		return this.graph.getCallees(symbolId, depth);
	}

	analyzeImpact(symbolId: number, maxDepth = 3): ImpactResult {
		const db = openDatabase(this.qkDir);
		const analyzer = new ImpactAnalyzer(db);
		const result = analyzer.analyze(symbolId, maxDepth);
		db.close();
		return result;
	}

	getStats(): { files: number; symbols: number; edges: number } {
		return this.graph.getStats();
	}

	close(): void {
		this.stopWatching();
		this.graph.close();
	}
}
