import type { HashAnchoredEdit } from "../types/edit";
import type { AnchorHash } from "../types/core";

export interface ConflictReport {
	hasConflicts: boolean;
	conflicts: Array<{
		file: string;
		anchor: AnchorHash;
		editSources: number[];
		reason: string;
	}>;
}

export function detectConflicts(editSets: HashAnchoredEdit[]): ConflictReport {
	const conflicts: ConflictReport["conflicts"] = [];

	// Group edits by file
	const editsByFile = new Map<string, Array<{ setIndex: number; edit: HashAnchoredEdit }>>();

	for (let i = 0; i < editSets.length; i++) {
		const edit = editSets[i];
		const existing = editsByFile.get(edit.file) || [];
		existing.push({ setIndex: i, edit });
		editsByFile.set(edit.file, existing);
	}

	// Check for conflicts within each file
	for (const [file, sets] of editsByFile) {
		if (sets.length <= 1) continue;

		// Check for overlapping anchors
		const anchorOwners = new Map<string, number[]>();

		for (const { setIndex, edit } of sets) {
			for (const e of edit.edits) {
				const key = e.anchor as string;
				const owners = anchorOwners.get(key) || [];
				owners.push(setIndex);
				anchorOwners.set(key, owners);
			}
		}

		for (const [anchor, owners] of anchorOwners) {
			if (owners.length > 1) {
				conflicts.push({
					file,
					anchor: anchor as AnchorHash,
					editSources: owners,
					reason: `Multiple edit sets target the same anchor ${anchor}`,
				});
			}
		}
	}

	return {
		hasConflicts: conflicts.length > 0,
		conflicts,
	};
}
