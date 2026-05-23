import { Database } from "bun:sqlite";
import { join } from "node:path";
import { createChildLogger } from "../core/logger";

const log = createChildLogger("code-intel:db");

const SCHEMA = `
CREATE TABLE IF NOT EXISTS symbols (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	name TEXT NOT NULL,
	qualified_name TEXT NOT NULL,
	kind TEXT NOT NULL,
	file_path TEXT NOT NULL,
	start_line INTEGER NOT NULL,
	end_line INTEGER NOT NULL,
	language TEXT NOT NULL,
	signature TEXT,
	docstring TEXT,
	layer TEXT,
	file_hash TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_symbols_name ON symbols(name);
CREATE INDEX IF NOT EXISTS idx_symbols_file ON symbols(file_path);
CREATE INDEX IF NOT EXISTS idx_symbols_kind ON symbols(kind);

CREATE VIRTUAL TABLE IF NOT EXISTS symbols_fts USING fts5(
	name, qualified_name, signature, docstring,
	content=symbols, content_rowid=id
);

CREATE TRIGGER IF NOT EXISTS symbols_ai AFTER INSERT ON symbols BEGIN
	INSERT INTO symbols_fts(rowid, name, qualified_name, signature, docstring)
	VALUES (new.id, new.name, new.qualified_name, new.signature, new.docstring);
END;

CREATE TRIGGER IF NOT EXISTS symbols_ad AFTER DELETE ON symbols BEGIN
	INSERT INTO symbols_fts(symbols_fts, rowid, name, qualified_name, signature, docstring)
	VALUES ('delete', old.id, old.name, old.qualified_name, old.signature, old.docstring);
END;

CREATE TRIGGER IF NOT EXISTS symbols_au AFTER UPDATE ON symbols BEGIN
	INSERT INTO symbols_fts(symbols_fts, rowid, name, qualified_name, signature, docstring)
	VALUES ('delete', old.id, old.name, old.qualified_name, old.signature, old.docstring);
	INSERT INTO symbols_fts(rowid, name, qualified_name, signature, docstring)
	VALUES (new.id, new.name, new.qualified_name, new.signature, new.docstring);
END;

CREATE TABLE IF NOT EXISTS edges (
	from_id INTEGER NOT NULL REFERENCES symbols(id) ON DELETE CASCADE,
	to_id INTEGER NOT NULL REFERENCES symbols(id) ON DELETE CASCADE,
	kind TEXT NOT NULL,
	file_path TEXT NOT NULL,
	line INTEGER NOT NULL,
	PRIMARY KEY (from_id, to_id, kind)
);

CREATE INDEX IF NOT EXISTS idx_edges_from ON edges(from_id);
CREATE INDEX IF NOT EXISTS idx_edges_to ON edges(to_id);

CREATE TABLE IF NOT EXISTS files (
	path TEXT PRIMARY KEY,
	hash TEXT NOT NULL,
	language TEXT NOT NULL,
	last_indexed INTEGER NOT NULL
);
`;

export function openDatabase(qkDir: string): Database {
	const dbPath = join(qkDir, "code-intel.db");
	log.debug({ dbPath }, "Opening code-intel database");

	const db = new Database(dbPath);
	db.exec("PRAGMA journal_mode = WAL");
	db.exec("PRAGMA foreign_keys = ON");
	db.exec(SCHEMA);

	return db;
}

export function clearFileData(db: Database, filePath: string): void {
	const deleteEdges = db.prepare(
		"DELETE FROM edges WHERE file_path = ? OR from_id IN (SELECT id FROM symbols WHERE file_path = ?) OR to_id IN (SELECT id FROM symbols WHERE file_path = ?)"
	);
	const deleteSymbols = db.prepare("DELETE FROM symbols WHERE file_path = ?");
	const deleteFile = db.prepare("DELETE FROM files WHERE path = ?");

	db.transaction(() => {
		deleteEdges.run(filePath, filePath, filePath);
		deleteSymbols.run(filePath);
		deleteFile.run(filePath);
	})();
}

export function getFileHash(db: Database, filePath: string): string | null {
	const row = db.prepare("SELECT hash FROM files WHERE path = ?").get(filePath) as { hash: string } | null;
	return row?.hash ?? null;
}

export function setFileRecord(db: Database, filePath: string, hash: string, language: string): void {
	db.prepare(
		"INSERT OR REPLACE INTO files (path, hash, language, last_indexed) VALUES (?, ?, ?, ?)"
	).run(filePath, hash, language, Date.now());
}
