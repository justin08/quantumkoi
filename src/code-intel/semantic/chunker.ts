import { createChildLogger } from "../../core/logger";

const log = createChildLogger("code-intel:chunker");

export interface CodeChunk {
	content: string;
	filePath: string;
	startLine: number;
	endLine: number;
	symbolName?: string;
	language: string;
}

export function chunkFile(
	filePath: string,
	content: string,
	language: string,
	targetTokens = 500,
): CodeChunk[] {
	const lines = content.split("\n");
	const chunks: CodeChunk[] = [];

	// Simple strategy: split by function/class boundaries
	// Uses blank-line-separated blocks as a heuristic
	let currentChunk: string[] = [];
	let startLine = 1;

	for (let i = 0; i < lines.length; i++) {
		currentChunk.push(lines[i]);

		const estimatedTokens = currentChunk.join("\n").length / 4;
		const isBlockBoundary = lines[i].trim() === "" && i > 0 && lines[i - 1].trim() === "";
		const atEnd = i === lines.length - 1;

		if ((estimatedTokens >= targetTokens && isBlockBoundary) || atEnd) {
			if (currentChunk.some((l) => l.trim())) {
				chunks.push({
					content: currentChunk.join("\n"),
					filePath,
					startLine,
					endLine: i + 1,
					language,
				});
			}
			currentChunk = [];
			startLine = i + 2;
		}
	}

	return chunks;
}
