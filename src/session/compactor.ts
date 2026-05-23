import type { ChatMessage } from "../types/llm";
import { createChildLogger } from "../core/logger";

const log = createChildLogger("session:compactor");

export interface CompactionOptions {
	maxTokens: number;
	preserveRecentTurns: number;
	preservePatterns: string[];
}

const DEFAULT_OPTIONS: CompactionOptions = {
	maxTokens: 100000,
	preserveRecentTurns: 4,
	preservePatterns: [
		"success criteria",
		"interface",
		"type ",
		"error",
		"failed",
		"import",
		"export",
	],
};

export function shouldCompact(
	messages: ChatMessage[],
	maxTokens: number,
): boolean {
	const estimatedTokens = estimateTokenCount(messages);
	return estimatedTokens > maxTokens * 0.8;
}

export function compactMessages(
	messages: ChatMessage[],
	options: Partial<CompactionOptions> = {},
): ChatMessage[] {
	const opts = { ...DEFAULT_OPTIONS, ...options };

	if (!shouldCompact(messages, opts.maxTokens)) {
		return messages;
	}

	const totalMessages = messages.length;
	const preserveCount = Math.min(opts.preserveRecentTurns * 2, totalMessages);
	const cutoff = totalMessages - preserveCount;

	if (cutoff <= 0) return messages;

	// Split into compactable and preserved
	const toCompact = messages.slice(0, cutoff);
	const toPreserve = messages.slice(cutoff);

	// Extract key information from compactable messages
	const summaryParts: string[] = ["[COMPACTED CONTEXT - Earlier conversation compressed]\n"];

	for (const msg of toCompact) {
		const content = typeof msg.content === "string" ? msg.content : JSON.stringify(msg.content);

		// Preserve lines matching important patterns
		const lines = content.split("\n");
		const importantLines = lines.filter((line) =>
			opts.preservePatterns.some((pattern) =>
				line.toLowerCase().includes(pattern.toLowerCase()),
			),
		);

		if (importantLines.length > 0) {
			summaryParts.push(`[${msg.role}] Key information:`);
			for (const line of importantLines.slice(0, 10)) {
				summaryParts.push(`  ${line.trim()}`);
			}
		}
	}

	// Build the compacted message
	const compactedMessage: ChatMessage = {
		role: "user",
		content: summaryParts.join("\n"),
	};

	log.info(
		{
			originalMessages: totalMessages,
			compacted: cutoff,
			preserved: preserveCount,
		},
		"Context compacted",
	);

	return [compactedMessage, ...toPreserve];
}

function estimateTokenCount(messages: ChatMessage[]): number {
	let chars = 0;
	for (const msg of messages) {
		const content =
			typeof msg.content === "string" ? msg.content : JSON.stringify(msg.content);
		chars += content.length;
	}
	// Rough estimate: 1 token ≈ 4 characters
	return Math.ceil(chars / 4);
}
