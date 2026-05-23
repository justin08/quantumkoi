import { createChildLogger } from "../../core/logger";

const log = createChildLogger("code-intel:vector-store");

export interface VectorPoint {
	id: string;
	vector: number[];
	payload: Record<string, unknown>;
}

export interface VectorSearchResult {
	id: string;
	score: number;
	payload: Record<string, unknown>;
}

export interface VectorStore {
	upsert(points: VectorPoint[]): Promise<void>;
	search(vector: number[], limit: number, filter?: Record<string, unknown>): Promise<VectorSearchResult[]>;
	delete(ids: string[]): Promise<void>;
	count(): Promise<number>;
}

/**
 * In-memory vector store for development.
 * Replace with Qdrant client for production.
 */
export class InMemoryVectorStore implements VectorStore {
	private points = new Map<string, VectorPoint>();

	async upsert(points: VectorPoint[]): Promise<void> {
		for (const point of points) {
			this.points.set(point.id, point);
		}
	}

	async search(
		vector: number[],
		limit: number,
		_filter?: Record<string, unknown>,
	): Promise<VectorSearchResult[]> {
		const scored: VectorSearchResult[] = [];

		for (const [id, point] of this.points) {
			const score = cosineSimilarity(vector, point.vector);
			scored.push({ id, score, payload: point.payload });
		}

		scored.sort((a, b) => b.score - a.score);
		return scored.slice(0, limit);
	}

	async delete(ids: string[]): Promise<void> {
		for (const id of ids) {
			this.points.delete(id);
		}
	}

	async count(): Promise<number> {
		return this.points.size;
	}
}

function cosineSimilarity(a: number[], b: number[]): number {
	if (a.length !== b.length) return 0;

	let dot = 0;
	let magA = 0;
	let magB = 0;

	for (let i = 0; i < a.length; i++) {
		dot += a[i] * b[i];
		magA += a[i] * a[i];
		magB += b[i] * b[i];
	}

	const magnitude = Math.sqrt(magA) * Math.sqrt(magB);
	return magnitude === 0 ? 0 : dot / magnitude;
}
