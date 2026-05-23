import { readFileSync } from "node:fs";
import type { AnchorHash, ContentHash } from "../types/core";
import type { LineAnchor, FileHashMap } from "../types/edit";

// Use Bun's built-in hashing for speed
function hashString(input: string): string {
	const hasher = new Bun.CryptoHasher("md5");
	hasher.update(input);
	return hasher.digest("hex").slice(0, 8);
}

export function normalizeLine(line: string): string {
	return line.trim().replace(/\s+/g, " ");
}

export function hashLine(content: string): AnchorHash {
	const normalized = normalizeLine(content);
	return hashString(normalized) as AnchorHash;
}

export function hashFileContent(content: string): ContentHash {
	const hasher = new Bun.CryptoHasher("md5");
	hasher.update(content);
	return hasher.digest("hex") as ContentHash;
}

export function buildFileHashMap(filePath: string): FileHashMap {
	const content = readFileSync(filePath, "utf-8");
	const lines = content.split("\n");

	const lineAnchors: LineAnchor[] = lines.map((line, index) => {
		const hash = hashLine(line);
		return {
			hash,
			lineNumber: index + 1,
		};
	});

	// Add context (before/after hashes) for disambiguation
	for (let i = 0; i < lineAnchors.length; i++) {
		lineAnchors[i].context = {
			before: i > 0 ? lineAnchors[i - 1].hash : undefined,
			after: i < lineAnchors.length - 1 ? lineAnchors[i + 1].hash : undefined,
		};
	}

	return {
		file: filePath,
		lines: lineAnchors,
		fileHash: hashFileContent(content),
		timestamp: Date.now(),
	};
}

export function formatFileWithAnchors(filePath: string): string {
	const content = readFileSync(filePath, "utf-8");
	const lines = content.split("\n");

	return lines
		.map((line, i) => {
			const hash = hashLine(line);
			return `[h:${hash}] ${line}`;
		})
		.join("\n");
}

export function formatContentWithAnchors(content: string): string {
	const lines = content.split("\n");
	return lines
		.map((line) => {
			const hash = hashLine(line);
			return `[h:${hash}] ${line}`;
		})
		.join("\n");
}
