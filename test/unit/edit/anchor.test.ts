import { describe, test, expect } from "bun:test";
import { resolveAnchor, resolveAllAnchors } from "../../../src/edit/anchor";
import { hashLine } from "../../../src/edit/hasher";
import type { AnchorHash, ContentHash } from "../../../src/types/core";
import type { FileHashMap, LineAnchor } from "../../../src/types/edit";

function makeHashMap(lines: string[]): FileHashMap {
	const lineAnchors: LineAnchor[] = lines.map((line, i) => ({
		hash: hashLine(line),
		lineNumber: i + 1,
	}));

	// Add context
	for (let i = 0; i < lineAnchors.length; i++) {
		lineAnchors[i].context = {
			before: i > 0 ? lineAnchors[i - 1].hash : undefined,
			after: i < lineAnchors.length - 1 ? lineAnchors[i + 1].hash : undefined,
		};
	}

	return {
		file: "test.ts",
		lines: lineAnchors,
		fileHash: "test" as ContentHash,
		timestamp: Date.now(),
	};
}

describe("resolveAnchor", () => {
	test("resolves unique hash with exact confidence", () => {
		const hashMap = makeHashMap(["const a = 1;", "const b = 2;", "const c = 3;"]);
		const anchor = hashLine("const b = 2;");

		const result = resolveAnchor(hashMap, anchor);

		expect(result).not.toBeNull();
		expect(result!.lineNumber).toBe(2);
		expect(result!.confidence).toBe("exact");
	});

	test("returns null for non-existent anchor", () => {
		const hashMap = makeHashMap(["const a = 1;"]);
		const anchor = hashLine("const z = 99;");

		const result = resolveAnchor(hashMap, anchor);

		expect(result).toBeNull();
	});

	test("disambiguates duplicate lines using context", () => {
		const hashMap = makeHashMap([
			"const a = 1;",
			"}", // duplicate
			"const b = 2;",
			"}", // duplicate
		]);

		const anchor = hashLine("}");
		const contextForSecond = {
			before: hashLine("const b = 2;"),
		};

		const result = resolveAnchor(hashMap, anchor, contextForSecond);

		expect(result).not.toBeNull();
		expect(result!.lineNumber).toBe(4);
		expect(result!.confidence).toBe("context");
	});

	test("falls back to fuzzy for duplicate without context", () => {
		const hashMap = makeHashMap([
			"}",
			"}",
		]);

		const anchor = hashLine("}");
		const result = resolveAnchor(hashMap, anchor);

		expect(result).not.toBeNull();
		expect(result!.confidence).toBe("fuzzy");
	});
});

describe("resolveAllAnchors", () => {
	test("resolves multiple anchors", () => {
		const hashMap = makeHashMap(["const a = 1;", "const b = 2;", "const c = 3;"]);

		const edits = [
			{ anchor: hashLine("const a = 1;") },
			{ anchor: hashLine("const c = 3;") },
		];

		const results = resolveAllAnchors(hashMap, edits);

		expect(results.size).toBe(2);
		expect(results.get(hashLine("const a = 1;"))!.lineNumber).toBe(1);
		expect(results.get(hashLine("const c = 3;"))!.lineNumber).toBe(3);
	});
});
