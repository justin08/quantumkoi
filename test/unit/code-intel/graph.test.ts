import { describe, test, expect, beforeEach, afterEach } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SymbolGraph } from "../../../src/code-intel/structural/graph";

describe("SymbolGraph", () => {
	let tmpDir: string;
	let qkDir: string;
	let srcDir: string;
	let graph: SymbolGraph;

	beforeEach(() => {
		tmpDir = mkdtempSync(join(tmpdir(), "qk-graph-test-"));
		qkDir = join(tmpDir, ".qk");
		srcDir = join(tmpDir, "src");
		mkdirSync(qkDir, { recursive: true });
		mkdirSync(srcDir, { recursive: true });
		graph = new SymbolGraph(qkDir, srcDir);
	});

	afterEach(() => {
		graph.close();
		rmSync(tmpDir, { recursive: true });
	});

	test("indexes TypeScript file and finds symbols", () => {
		writeFileSync(
			join(srcDir, "example.ts"),
			`export class UserService {
	getUser(id: string) {
		return this.findById(id);
	}

	findById(id: string) {
		return { id, name: "test" };
	}
}
`,
		);

		const result = graph.indexProject();
		expect(result.filesIndexed).toBe(1);
		expect(result.symbolsFound).toBeGreaterThan(0);
	});

	test("findSymbolByName returns matching symbols", () => {
		writeFileSync(
			join(srcDir, "service.ts"),
			`export class OrderService {
	createOrder() {
		return {};
	}
}
`,
		);

		graph.indexProject();

		const symbols = graph.findSymbolByName("OrderService");
		expect(symbols.length).toBe(1);
		expect(symbols[0].kind).toBe("class");
	});

	test("getStats reports edges after indexing", () => {
		writeFileSync(
			join(srcDir, "calls.ts"),
			`function helper() {
	return 42;
}

function main() {
	const x = helper();
	return x;
}
`,
		);

		graph.indexProject();

		const stats = graph.getStats();
		expect(stats.files).toBe(1);
		expect(stats.symbols).toBeGreaterThan(0);
		expect(stats.edges).toBeGreaterThan(0);
	});

	test("getCallers and getCallees work with edges", () => {
		writeFileSync(
			join(srcDir, "graph.ts"),
			`function validate(input: string) {
	return input.length > 0;
}

function process(data: string) {
	if (validate(data)) {
		return data.toUpperCase();
	}
	return data;
}
`,
		);

		graph.indexProject();

		const validateSyms = graph.findSymbolByName("validate");
		expect(validateSyms.length).toBe(1);

		const callers = graph.getCallers(validateSyms[0].id);
		expect(callers.length).toBeGreaterThan(0);
		expect(callers[0].name).toBe("process");
	});

	test("skips unchanged files on re-index", () => {
		writeFileSync(join(srcDir, "stable.ts"), `export function stableFunc() { return 1; }\n`);

		const first = graph.indexProject();
		expect(first.filesIndexed).toBe(1);

		// Re-index without changes
		const second = graph.indexProject();
		expect(second.filesIndexed).toBe(0);
	});

	test("FTS search works", () => {
		writeFileSync(
			join(srcDir, "search.ts"),
			`export class PaymentProcessor {
	processPayment() {}
}
`,
		);

		graph.indexProject();
		const results = graph.findSymbol("Payment*");
		expect(results.length).toBeGreaterThan(0);
	});
});
