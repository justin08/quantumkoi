import { readFileSync, writeFileSync } from "node:fs";
import type { HashAnchoredEdit, EditResult } from "../types/edit";
import type { AnchorHash, ContentHash } from "../types/core";
import { buildFileHashMap, hashFileContent, hashLine } from "./hasher";
import { resolveAnchor } from "./anchor";
import { createChildLogger } from "../core/logger";

const log = createChildLogger("edit:apply");

export function applyEdits(edit: HashAnchoredEdit): EditResult {
	const hashMap = buildFileHashMap(edit.file);
	const content = readFileSync(edit.file, "utf-8");
	const lines = content.split("\n");

	// Warn if file hash changed (but proceed — anchors may still resolve)
	if (hashMap.fileHash !== edit.fileHash) {
		log.warn(
			{ file: edit.file, expected: edit.fileHash, actual: hashMap.fileHash },
			"File hash mismatch — file was modified since read",
		);
	}

	// Resolve all anchors
	const resolvedEdits: Array<{
		lineNumber: number;
		action: typeof edit.edits[number]["action"];
		content?: string;
		anchor: AnchorHash;
	}> = [];

	const conflicts: Array<{ anchor: AnchorHash; reason: string }> = [];

	for (const e of edit.edits) {
		const resolution = resolveAnchor(hashMap, e.anchor, e.anchorContext);

		if (!resolution) {
			conflicts.push({
				anchor: e.anchor,
				reason: `Anchor ${e.anchor} could not be resolved — line may have been deleted or changed`,
			});
			continue;
		}

		resolvedEdits.push({
			lineNumber: resolution.lineNumber,
			action: e.action,
			content: e.content,
			anchor: e.anchor,
		});
	}

	if (resolvedEdits.length === 0) {
		return {
			file: edit.file,
			success: conflicts.length === 0,
			appliedCount: 0,
			failedCount: conflicts.length,
			conflicts,
			newFileHash: hashMap.fileHash,
		};
	}

	// Sort by line number descending (bottom-up) to avoid line number shifts
	resolvedEdits.sort((a, b) => b.lineNumber - a.lineNumber);

	// Apply edits
	for (const e of resolvedEdits) {
		const idx = e.lineNumber - 1;

		switch (e.action) {
			case "replace":
				if (e.content !== undefined) {
					const newLines = e.content.split("\n");
					lines.splice(idx, 1, ...newLines);
				}
				break;

			case "insert_before":
				if (e.content !== undefined) {
					const newLines = e.content.split("\n");
					lines.splice(idx, 0, ...newLines);
				}
				break;

			case "insert_after":
				if (e.content !== undefined) {
					const newLines = e.content.split("\n");
					lines.splice(idx + 1, 0, ...newLines);
				}
				break;

			case "delete":
				lines.splice(idx, 1);
				break;
		}
	}

	const newContent = lines.join("\n");
	writeFileSync(edit.file, newContent);

	const newFileHash = hashFileContent(newContent);

	return {
		file: edit.file,
		success: conflicts.length === 0,
		appliedCount: resolvedEdits.length,
		failedCount: conflicts.length,
		conflicts,
		newFileHash,
	};
}
