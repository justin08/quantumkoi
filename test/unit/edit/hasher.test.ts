import { describe, test, expect } from "bun:test";
import { hashLine, normalizeLine, hashFileContent, formatContentWithAnchors } from "../../../src/edit/hasher";

describe("normalizeLine", () => {
	test("trims whitespace", () => {
		expect(normalizeLine("  hello  ")).toBe("hello");
	});

	test("collapses internal whitespace", () => {
		expect(normalizeLine("hello   world")).toBe("hello world");
	});

	test("handles empty string", () => {
		expect(normalizeLine("")).toBe("");
	});

	test("handles tabs", () => {
		expect(normalizeLine("\t\thello\t\tworld")).toBe("hello world");
	});
});

describe("hashLine", () => {
	test("produces 8-char hex hash", () => {
		const hash = hashLine("const x = 1;");
		expect(hash).toHaveLength(8);
		expect(hash).toMatch(/^[0-9a-f]{8}$/);
	});

	test("same content produces same hash", () => {
		const h1 = hashLine("const x = 1;");
		const h2 = hashLine("const x = 1;");
		expect(h1).toBe(h2);
	});

	test("different content produces different hash", () => {
		const h1 = hashLine("const x = 1;");
		const h2 = hashLine("const y = 2;");
		expect(h1).not.toBe(h2);
	});

	test("is whitespace-insensitive", () => {
		const h1 = hashLine("  const x = 1;  ");
		const h2 = hashLine("const x = 1;");
		expect(h1).toBe(h2);
	});

	test("collapses internal whitespace for hashing", () => {
		const h1 = hashLine("const   x   =   1;");
		const h2 = hashLine("const x = 1;");
		expect(h1).toBe(h2);
	});
});

describe("hashFileContent", () => {
	test("produces consistent hash", () => {
		const content = "line 1\nline 2\n";
		const h1 = hashFileContent(content);
		const h2 = hashFileContent(content);
		expect(h1).toBe(h2);
	});

	test("different content produces different hash", () => {
		const h1 = hashFileContent("line 1\n");
		const h2 = hashFileContent("line 2\n");
		expect(h1).not.toBe(h2);
	});
});

describe("formatContentWithAnchors", () => {
	test("prefixes each line with anchor hash", () => {
		const content = "line 1\nline 2\nline 3";
		const formatted = formatContentWithAnchors(content);
		const lines = formatted.split("\n");

		expect(lines).toHaveLength(3);
		for (const line of lines) {
			expect(line).toMatch(/^\[h:[0-9a-f]{8}\] /);
		}
	});

	test("preserves original content after prefix", () => {
		const content = "const x = 1;";
		const formatted = formatContentWithAnchors(content);
		expect(formatted).toContain("const x = 1;");
	});
});
