import type { AnchorHash, ContentHash } from "./core";

export interface LineAnchor {
	hash: AnchorHash;
	lineNumber: number;
	context?: {
		before?: AnchorHash;
		after?: AnchorHash;
	};
}

export type EditAction = "replace" | "insert_before" | "insert_after" | "delete";

export interface HashAnchoredEdit {
	file: string;
	fileHash: ContentHash;
	edits: Array<{
		anchor: AnchorHash;
		anchorContext?: {
			before?: AnchorHash;
			after?: AnchorHash;
		};
		action: EditAction;
		content?: string;
	}>;
}

export interface EditResult {
	file: string;
	success: boolean;
	appliedCount: number;
	failedCount: number;
	conflicts: Array<{
		anchor: AnchorHash;
		reason: string;
	}>;
	newFileHash: ContentHash;
}

export interface FileHashMap {
	file: string;
	lines: LineAnchor[];
	fileHash: ContentHash;
	timestamp: number;
}
