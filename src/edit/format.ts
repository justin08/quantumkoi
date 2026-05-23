import { z } from "zod";
import type { HashAnchoredEdit } from "../types/edit";
import type { AnchorHash, ContentHash } from "../types/core";

const EditActionSchema = z.enum(["replace", "insert_before", "insert_after", "delete"]);

const HashAnchoredEditSchema = z.object({
	file: z.string(),
	fileHash: z.string(),
	edits: z.array(
		z.object({
			anchor: z.string(),
			anchorContext: z
				.object({
					before: z.string().optional(),
					after: z.string().optional(),
				})
				.optional(),
			action: EditActionSchema,
			content: z.string().optional(),
		}),
	),
});

export function serializeEdit(edit: HashAnchoredEdit): string {
	return JSON.stringify(edit, null, 2);
}

export function parseEdit(raw: string): HashAnchoredEdit {
	const parsed = JSON.parse(raw);
	const validated = HashAnchoredEditSchema.parse(parsed);

	return {
		file: validated.file,
		fileHash: validated.fileHash as ContentHash,
		edits: validated.edits.map((e) => ({
			anchor: e.anchor as AnchorHash,
			anchorContext: e.anchorContext
				? {
						before: e.anchorContext.before as AnchorHash | undefined,
						after: e.anchorContext.after as AnchorHash | undefined,
					}
				: undefined,
			action: e.action,
			content: e.content,
		})),
	};
}

export function formatEditInstructions(): string {
	return `## Edit Format

When editing existing files, use hash-anchored edits. Each line in the file has a hash prefix shown as [h:XXXXXXXX].

To make edits, respond with a JSON object:
{
  "file": "path/to/file.ts",
  "fileHash": "<the file hash shown at the top>",
  "edits": [
    {
      "anchor": "XXXXXXXX",
      "action": "replace",
      "content": "new line content"
    },
    {
      "anchor": "YYYYYYYY",
      "action": "insert_after",
      "content": "new line to insert after this anchor"
    },
    {
      "anchor": "ZZZZZZZZ",
      "action": "delete"
    }
  ]
}

Actions:
- "replace": Replace the anchored line with new content (can be multi-line)
- "insert_before": Insert new content before the anchored line
- "insert_after": Insert new content after the anchored line
- "delete": Remove the anchored line

For new files, use the create_file tool instead.`;
}
