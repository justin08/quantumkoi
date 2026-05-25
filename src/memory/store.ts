import { Database } from "bun:sqlite";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { createChildLogger } from "../core/logger";
import type { Observation, Lesson } from "../types/memory";

const log = createChildLogger("memory:store");

const SCHEMA = `
CREATE TABLE IF NOT EXISTS observations (
	id TEXT PRIMARY KEY,
	content TEXT NOT NULL,
	source TEXT NOT NULL,
	source_id TEXT,
	category TEXT NOT NULL,
	scope TEXT NOT NULL,
	confidence REAL NOT NULL DEFAULT 0.5,
	confirmed_count INTEGER NOT NULL DEFAULT 1,
	contradicted_count INTEGER NOT NULL DEFAULT 0,
	created_at INTEGER NOT NULL,
	last_seen_at INTEGER NOT NULL,
	tags TEXT NOT NULL DEFAULT '[]',
	metadata TEXT
);

CREATE INDEX IF NOT EXISTS idx_obs_scope ON observations(scope);
CREATE INDEX IF NOT EXISTS idx_obs_category ON observations(category);
CREATE INDEX IF NOT EXISTS idx_obs_confidence ON observations(confidence);

CREATE VIRTUAL TABLE IF NOT EXISTS observations_fts USING fts5(content, tags);

CREATE TABLE IF NOT EXISTS lessons (
	id TEXT PRIMARY KEY,
	session_id TEXT NOT NULL,
	outcome TEXT NOT NULL,
	what_happened TEXT NOT NULL,
	why_it_worked TEXT,
	why_it_failed TEXT,
	what_was_fixed TEXT,
	agent_role TEXT NOT NULL,
	tags TEXT NOT NULL DEFAULT '[]',
	confidence REAL NOT NULL DEFAULT 0.5,
	created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_lessons_role ON lessons(agent_role);
CREATE INDEX IF NOT EXISTS idx_lessons_outcome ON lessons(outcome);
`;

export class MemoryStore {
	private db: Database;

	constructor(qkDir: string) {
		const dbPath = join(qkDir, "memory.db");
		this.db = new Database(dbPath);
		this.db.exec("PRAGMA journal_mode = WAL");
		this.db.exec(SCHEMA);
		log.debug({ dbPath }, "Memory store opened");
	}

	addObservation(obs: Omit<Observation, "id">): string {
		const id = randomUUID();

		const txn = this.db.transaction(() => {
			this.db.prepare(`
				INSERT INTO observations (id, content, source, source_id, category, scope, confidence, confirmed_count, contradicted_count, created_at, last_seen_at, tags, metadata)
				VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
			`).run(
				id,
				obs.content,
				obs.source,
				obs.sourceId ?? null,
				obs.category,
				obs.scope,
				obs.confidence,
				obs.confirmedCount,
				obs.contradictedCount,
				obs.createdAt,
				obs.lastSeenAt,
				JSON.stringify(obs.tags),
				obs.metadata ? JSON.stringify(obs.metadata) : null,
			);

			this.db.prepare(
				"INSERT INTO observations_fts (rowid, content, tags) VALUES ((SELECT rowid FROM observations WHERE id = ?), ?, ?)",
			).run(id, obs.content, JSON.stringify(obs.tags));
		});

		txn();
		return id;
	}

	getObservation(id: string): Observation | null {
		const row = this.db.prepare("SELECT * FROM observations WHERE id = ?").get(id);
		return row ? this.rowToObservation(row as Record<string, unknown>) : null;
	}

	searchObservations(query: string, scope?: string, limit = 20): Observation[] {
		let sql: string;
		const params: unknown[] = [];

		if (scope) {
			sql = `
				SELECT o.* FROM observations_fts f
				JOIN observations o ON o.rowid = f.rowid
				WHERE observations_fts MATCH ? AND o.scope = ?
				ORDER BY o.confidence DESC
				LIMIT ?
			`;
			params.push(query, scope, limit);
		} else {
			sql = `
				SELECT o.* FROM observations_fts f
				JOIN observations o ON o.rowid = f.rowid
				WHERE observations_fts MATCH ?
				ORDER BY o.confidence DESC
				LIMIT ?
			`;
			params.push(query, limit);
		}

		return (this.db.prepare(sql).all(...params) as Array<Record<string, unknown>>).map(
			this.rowToObservation,
		);
	}

	getByScope(scope: string, limit = 50): Observation[] {
		return (
			this.db
				.prepare("SELECT * FROM observations WHERE scope = ? ORDER BY confidence DESC LIMIT ?")
				.all(scope, limit) as Array<Record<string, unknown>>
		).map(this.rowToObservation);
	}

	getByTags(tags: string[]): Observation[] {
		// Simple approach: search FTS for any of the tags
		const query = tags.join(" OR ");
		return this.searchObservations(query);
	}

	updateObservation(id: string, partial: Partial<Observation>): void {
		const existing = this.getObservation(id);
		if (!existing) return;

		const fields: string[] = [];
		const values: unknown[] = [];

		if (partial.confidence !== undefined) {
			fields.push("confidence = ?");
			values.push(partial.confidence);
		}
		if (partial.confirmedCount !== undefined) {
			fields.push("confirmed_count = ?");
			values.push(partial.confirmedCount);
		}
		if (partial.contradictedCount !== undefined) {
			fields.push("contradicted_count = ?");
			values.push(partial.contradictedCount);
		}
		if (partial.lastSeenAt !== undefined) {
			fields.push("last_seen_at = ?");
			values.push(partial.lastSeenAt);
		}
		if (partial.content !== undefined) {
			fields.push("content = ?");
			values.push(partial.content);
		}
		if (partial.tags !== undefined) {
			fields.push("tags = ?");
			values.push(JSON.stringify(partial.tags));
		}

		if (fields.length === 0) return;

		values.push(id);
		this.db.prepare(`UPDATE observations SET ${fields.join(", ")} WHERE id = ?`).run(...values);

		// Sync FTS when content or tags change
		if (partial.content !== undefined) {
			this.db.prepare(
				"UPDATE observations_fts SET content = ? WHERE rowid = (SELECT rowid FROM observations WHERE id = ?)",
			).run(partial.content, id);
		}
		if (partial.tags !== undefined) {
			this.db.prepare(
				"UPDATE observations_fts SET tags = ? WHERE rowid = (SELECT rowid FROM observations WHERE id = ?)",
			).run(JSON.stringify(partial.tags), id);
		}
	}

	deleteObservation(id: string): void {
		const txn = this.db.transaction(() => {
			this.db.prepare(
				"DELETE FROM observations_fts WHERE rowid = (SELECT rowid FROM observations WHERE id = ?)",
			).run(id);
			this.db.prepare("DELETE FROM observations WHERE id = ?").run(id);
		});
		txn();
	}

	pruneObservations(minConfidence: number): number {
		const txn = this.db.transaction(() => {
			this.db.prepare(
				"DELETE FROM observations_fts WHERE rowid IN (SELECT rowid FROM observations WHERE confidence < ?)",
			).run(minConfidence);
			return this.db.prepare("DELETE FROM observations WHERE confidence < ?").run(minConfidence);
		});
		const result = txn();
		return result.changes;
	}

	// Lessons

	addLesson(lesson: Omit<Lesson, "id">): string {
		const id = randomUUID();

		this.db.prepare(`
			INSERT INTO lessons (id, session_id, outcome, what_happened, why_it_worked, why_it_failed, what_was_fixed, agent_role, tags, confidence, created_at)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		`).run(
			id,
			lesson.sessionId,
			lesson.outcome,
			lesson.whatHappened,
			lesson.whyItWorked ?? null,
			lesson.whyItFailed ?? null,
			lesson.whatWasFixed ?? null,
			lesson.agentRole,
			JSON.stringify(lesson.tags),
			lesson.confidence,
			lesson.createdAt,
		);

		return id;
	}

	getLessonsForRole(role: string, limit = 10): Lesson[] {
		return (
			this.db
				.prepare("SELECT * FROM lessons WHERE agent_role = ? ORDER BY created_at DESC LIMIT ?")
				.all(role, limit) as Array<Record<string, unknown>>
		).map(this.rowToLesson);
	}

	getLessonsByOutcome(outcome: string, limit = 10): Lesson[] {
		return (
			this.db
				.prepare("SELECT * FROM lessons WHERE outcome = ? ORDER BY created_at DESC LIMIT ?")
				.all(outcome, limit) as Array<Record<string, unknown>>
		).map(this.rowToLesson);
	}

	getStats(): { observations: number; lessons: number; avgConfidence: number } {
		const obs = (
			this.db.prepare("SELECT COUNT(*) as count FROM observations").get() as {
				count: number;
			}
		).count;
		const les = (
			this.db.prepare("SELECT COUNT(*) as count FROM lessons").get() as { count: number }
		).count;
		const avg = (
			this.db.prepare("SELECT AVG(confidence) as avg FROM observations").get() as {
				avg: number | null;
			}
		).avg ?? 0;

		return { observations: obs, lessons: les, avgConfidence: Math.round(avg * 100) / 100 };
	}

	close(): void {
		this.db.close();
	}

	private rowToObservation(row: Record<string, unknown>): Observation {
		return {
			id: row.id as string,
			content: row.content as string,
			source: row.source as Observation["source"],
			sourceId: row.source_id as string | undefined,
			category: row.category as Observation["category"],
			scope: row.scope as Observation["scope"],
			confidence: row.confidence as number,
			confirmedCount: (row.confirmed_count ?? row.confirmedCount) as number,
			contradictedCount: (row.contradicted_count ?? row.contradictedCount) as number,
			createdAt: (row.created_at ?? row.createdAt) as number,
			lastSeenAt: (row.last_seen_at ?? row.lastSeenAt) as number,
			tags: JSON.parse((row.tags as string) || "[]"),
			metadata: row.metadata ? JSON.parse(row.metadata as string) : undefined,
		};
	}

	private rowToLesson(row: Record<string, unknown>): Lesson {
		return {
			id: row.id as string,
			sessionId: (row.session_id ?? row.sessionId) as string,
			outcome: row.outcome as Lesson["outcome"],
			whatHappened: (row.what_happened ?? row.whatHappened) as string,
			whyItWorked: (row.why_it_worked ?? row.whyItWorked) as string | undefined,
			whyItFailed: (row.why_it_failed ?? row.whyItFailed) as string | undefined,
			whatWasFixed: (row.what_was_fixed ?? row.whatWasFixed) as string | undefined,
			agentRole: (row.agent_role ?? row.agentRole) as string,
			tags: JSON.parse((row.tags as string) || "[]"),
			confidence: row.confidence as number,
			createdAt: (row.created_at ?? row.createdAt) as number,
		};
	}
}
