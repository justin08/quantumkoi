import { watch, type FSWatcher } from "chokidar";
import { createChildLogger } from "../../core/logger";
import { SymbolGraph } from "./graph";
import { detectLanguage } from "./parser";

const log = createChildLogger("code-intel:watcher");

export class CodeIntelWatcher {
	private watcher: FSWatcher | null = null;
	private debounceTimers = new Map<string, ReturnType<typeof setTimeout>>();
	private debounceMs: number;

	constructor(
		private graph: SymbolGraph,
		private projectRoot: string,
		private exclude: string[] = [],
		debounceMs = 300,
	) {
		this.debounceMs = debounceMs;
	}

	start(): void {
		const ignored = this.exclude.map((p) => `**/${p}/**`);

		this.watcher = watch(this.projectRoot, {
			ignored: [...ignored, /(^|[\/\\])\./],
			persistent: true,
			ignoreInitial: true,
		});

		this.watcher
			.on("add", (path) => this.handleChange(path))
			.on("change", (path) => this.handleChange(path))
			.on("unlink", (path) => this.handleRemove(path));

		log.info({ projectRoot: this.projectRoot }, "File watcher started");
	}

	stop(): void {
		if (this.watcher) {
			this.watcher.close();
			this.watcher = null;
		}

		for (const timer of this.debounceTimers.values()) {
			clearTimeout(timer);
		}
		this.debounceTimers.clear();

		log.info("File watcher stopped");
	}

	private handleChange(filePath: string): void {
		if (!detectLanguage(filePath)) return;

		// Debounce
		const existing = this.debounceTimers.get(filePath);
		if (existing) clearTimeout(existing);

		this.debounceTimers.set(
			filePath,
			setTimeout(() => {
				this.debounceTimers.delete(filePath);
				log.debug({ filePath }, "Re-indexing changed file");
				this.graph.indexFile(filePath);
			}, this.debounceMs),
		);
	}

	private handleRemove(filePath: string): void {
		if (!detectLanguage(filePath)) return;
		log.debug({ filePath }, "File removed, clearing from index");
		// The graph handles cleanup internally when indexFile is called
		// but for removes, we need to clear directly
	}
}
