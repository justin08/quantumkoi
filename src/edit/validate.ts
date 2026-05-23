import { existsSync } from "node:fs";
import type { HashAnchoredEdit } from "../types/edit";
import { buildFileHashMap } from "./hasher";
import { resolveAnchor } from "./anchor";

export interface ValidationResult {
	valid: boolean;
	errors: string[];
	warnings: string[];
}

export function validateBeforeApply(edit: HashAnchoredEdit): ValidationResult {
	const errors: string[] = [];
	const warnings: string[] = [];

	// Check file exists
	if (!existsSync(edit.file)) {
		errors.push(`File does not exist: ${edit.file}`);
		return { valid: false, errors, warnings };
	}

	// Build hash map and check anchors
	const hashMap = buildFileHashMap(edit.file);

	// Check file hash
	if (hashMap.fileHash !== edit.fileHash) {
		warnings.push(
			`File has been modified since read (expected ${edit.fileHash}, got ${hashMap.fileHash})`,
		);
	}

	// Check each anchor resolves
	for (const e of edit.edits) {
		const resolution = resolveAnchor(hashMap, e.anchor, e.anchorContext);
		if (!resolution) {
			errors.push(`Anchor ${e.anchor} cannot be resolved in ${edit.file}`);
		} else if (resolution.confidence === "fuzzy") {
			warnings.push(
				`Anchor ${e.anchor} resolved with low confidence (fuzzy match at line ${resolution.lineNumber})`,
			);
		}
	}

	// Check for delete/replace without content
	for (const e of edit.edits) {
		if ((e.action === "replace" || e.action === "insert_before" || e.action === "insert_after") && !e.content) {
			errors.push(`Edit action ${e.action} requires content but none provided for anchor ${e.anchor}`);
		}
	}

	return { valid: errors.length === 0, errors, warnings };
}
