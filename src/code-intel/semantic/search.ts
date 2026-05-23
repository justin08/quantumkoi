import { createChildLogger } from "../../core/logger";
import type { SemanticSearchResult } from "../../types/code-intel";
import type { EmbeddingProvider } from "./embedder";
import type { VectorStore } from "./vector-store";

const log = createChildLogger("code-intel:semantic-search");

export class SemanticSearch {
	constructor(
		private embedder: EmbeddingProvider,
		private vectorStore: VectorStore,
	) {}

	async index(chunks: Array<{ id: string; content: string; metadata: Record<string, unknown> }>): Promise<number> {
		const texts = chunks.map((c) => c.content);
		const vectors = await this.embedder.embedBatch(texts);

		const points = chunks.map((chunk, i) => ({
			id: chunk.id,
			vector: vectors[i],
			payload: { ...chunk.metadata, content: chunk.content },
		}));

		await this.vectorStore.upsert(points);

		log.info({ indexed: points.length }, "Semantic index updated");
		return points.length;
	}

	async search(
		query: string,
		limit = 10,
		filter?: Record<string, unknown>,
	): Promise<SemanticSearchResult[]> {
		const queryVector = await this.embedder.embed(query);
		const results = await this.vectorStore.search(queryVector, limit, filter);

		return results.map((r) => ({
			filePath: r.payload.filePath as string,
			startLine: r.payload.startLine as number,
			endLine: r.payload.endLine as number,
			content: r.payload.content as string,
			score: r.score,
		}));
	}

	async remove(ids: string[]): Promise<void> {
		await this.vectorStore.delete(ids);
	}

	async getCount(): Promise<number> {
		return this.vectorStore.count();
	}
}
