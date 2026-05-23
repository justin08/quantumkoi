import { createChildLogger } from "../../core/logger";

const log = createChildLogger("code-intel:embedder");

export interface EmbeddingProvider {
	embed(text: string): Promise<number[]>;
	embedBatch(texts: string[]): Promise<number[][]>;
	dimensions(): number;
}

export class StubEmbedder implements EmbeddingProvider {
	async embed(text: string): Promise<number[]> {
		log.warn("Using stub embedder — install Qdrant and configure embedding model for real semantic search");
		// Return a simple hash-based pseudo-embedding for testing
		const dims = 128;
		const vec = new Array(dims).fill(0);
		for (let i = 0; i < text.length; i++) {
			vec[i % dims] += text.charCodeAt(i) / 1000;
		}
		// Normalize
		const magnitude = Math.sqrt(vec.reduce((sum, v) => sum + v * v, 0));
		return magnitude > 0 ? vec.map((v) => v / magnitude) : vec;
	}

	async embedBatch(texts: string[]): Promise<number[][]> {
		return Promise.all(texts.map((t) => this.embed(t)));
	}

	dimensions(): number {
		return 128;
	}
}
