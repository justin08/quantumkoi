import type { AnchorHash } from "../types/core";
import type { FileHashMap } from "../types/edit";

export interface AnchorResolution {
	lineNumber: number;
	confidence: "exact" | "context" | "fuzzy";
}

export function resolveAnchor(
	hashMap: FileHashMap,
	anchor: AnchorHash,
	context?: { before?: AnchorHash; after?: AnchorHash },
): AnchorResolution | null {
	// Find all lines matching this anchor hash
	const matches = hashMap.lines.filter((line) => line.hash === anchor);

	if (matches.length === 0) {
		return null;
	}

	if (matches.length === 1) {
		return { lineNumber: matches[0].lineNumber, confidence: "exact" };
	}

	// Multiple matches — disambiguate using context
	if (context) {
		for (const match of matches) {
			let contextScore = 0;

			if (context.before && match.context?.before === context.before) {
				contextScore++;
			}
			if (context.after && match.context?.after === context.after) {
				contextScore++;
			}

			if (contextScore > 0) {
				return { lineNumber: match.lineNumber, confidence: "context" };
			}
		}
	}

	// Fallback: return the first match with fuzzy confidence
	return { lineNumber: matches[0].lineNumber, confidence: "fuzzy" };
}

export function resolveAllAnchors(
	hashMap: FileHashMap,
	edits: Array<{
		anchor: AnchorHash;
		anchorContext?: { before?: AnchorHash; after?: AnchorHash };
	}>,
): Map<AnchorHash, AnchorResolution | null> {
	const results = new Map<AnchorHash, AnchorResolution | null>();

	for (const edit of edits) {
		if (!results.has(edit.anchor)) {
			results.set(edit.anchor, resolveAnchor(hashMap, edit.anchor, edit.anchorContext));
		}
	}

	return results;
}
