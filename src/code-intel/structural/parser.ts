import { readFileSync } from "node:fs";
import { extname, basename } from "node:path";
import { createChildLogger } from "../../core/logger";
import type { SymbolNode, SymbolEdge, SymbolKind, EdgeKind } from "../../types/code-intel";

const log = createChildLogger("code-intel:parser");

export interface ParseResult {
	symbols: Omit<SymbolNode, "id">[];
	edges: Array<{ kind: EdgeKind; filePath: string; line: number; sourceName: string; targetName: string }>;
	imports: Array<{ name: string; from: string; line: number }>;
}

const LANGUAGE_MAP: Record<string, string> = {
	".ts": "typescript",
	".tsx": "typescript",
	".js": "javascript",
	".jsx": "javascript",
	".py": "python",
	".go": "go",
	".rs": "rust",
	".java": "java",
	".cs": "csharp",
	".swift": "swift",
	".kt": "kotlin",
};

export function detectLanguage(filePath: string): string | null {
	const ext = extname(filePath);
	return LANGUAGE_MAP[ext] ?? null;
}

export function parseFile(filePath: string, fileHash: string): ParseResult | null {
	const language = detectLanguage(filePath);
	if (!language) return null;

	const content = readFileSync(filePath, "utf-8");
	const lines = content.split("\n");

	switch (language) {
		case "typescript":
		case "javascript":
			return parseTypeScript(filePath, lines, language, fileHash);
		case "python":
			return parsePython(filePath, lines, fileHash);
		default:
			log.debug({ filePath, language }, "No parser for language");
			return null;
	}
}

function parseTypeScript(
	filePath: string,
	lines: string[],
	language: string,
	fileHash: string,
): ParseResult {
	const symbols: Omit<SymbolNode, "id">[] = [];
	const edges: Omit<SymbolEdge, "fromId" | "toId">[] = [];
	const imports: Array<{ name: string; from: string; line: number }> = [];

	let currentClass: string | null = null;
	let braceDepth = 0;
	let classStartDepth = 0;

	for (let i = 0; i < lines.length; i++) {
		const line = lines[i];
		const lineNum = i + 1;
		const trimmed = line.trim();

		// Skip comments and empty lines
		if (trimmed.startsWith("//") || trimmed.startsWith("/*") || trimmed === "") continue;

		// Track brace depth for class scope
		for (const ch of line) {
			if (ch === "{") braceDepth++;
			if (ch === "}") {
				braceDepth--;
				if (currentClass && braceDepth < classStartDepth) {
					currentClass = null;
				}
			}
		}

		// Import statements
		const importMatch = trimmed.match(
			/^import\s+(?:(?:type\s+)?(?:\{([^}]+)\}|(\w+))(?:\s*,\s*(?:\{([^}]+)\}|(\w+)))?)\s+from\s+["']([^"']+)["']/
		);
		if (importMatch) {
			const names = [importMatch[1], importMatch[2], importMatch[3], importMatch[4]]
				.filter(Boolean)
				.flatMap((n) => n!.split(",").map((s) => s.trim().split(/\s+as\s+/)[0].trim()))
				.filter(Boolean);

			const from = importMatch[5];
			for (const name of names) {
				imports.push({ name, from, line: lineNum });
			}
			continue;
		}

		// Export statements
		const reExportMatch = trimmed.match(/^export\s+(?:type\s+)?\{[^}]+\}\s+from\s+["']([^"']+)["']/);
		if (reExportMatch) continue;

		// Class/Interface declarations
		const classMatch = trimmed.match(
			/^(?:export\s+)?(?:abstract\s+)?(?:class|interface)\s+(\w+)(?:\s+extends\s+(\w+))?(?:\s+implements\s+([\w,\s]+))?/
		);
		if (classMatch) {
			const name = classMatch[1];
			const extendsName = classMatch[2];
			const implementsNames = classMatch[3]?.split(",").map((s) => s.trim());

			const endLine = findBlockEnd(lines, i);
			const kind: SymbolKind = trimmed.includes("interface") ? "interface" : "class";

			symbols.push({
				name,
				qualifiedName: name,
				kind,
				filePath,
				startLine: lineNum,
				endLine,
				language,
				signature: trimmed.replace(/\{.*$/, "").trim(),
				fileHash,
			});

			if (extendsName) {
				edges.push({
					kind: "extends" as EdgeKind,
					filePath,
					line: lineNum,
					sourceName: name,
					targetName: extendsName,
				});
			}

			if (implementsNames) {
				for (const impl of implementsNames) {
					edges.push({
						kind: "implements" as EdgeKind,
						filePath,
						line: lineNum,
						sourceName: name,
						targetName: impl,
					});
				}
			}

			currentClass = name;
			classStartDepth = braceDepth;
			continue;
		}

		// Function/method declarations
		const funcMatch = trimmed.match(
			/^(?:export\s+)?(?:async\s+)?(?:function\s+)?(\w+)\s*(?:<[^>]*>)?\s*\([^)]*\)(?:\s*:\s*[^{]+)?\s*\{?/
		);
		if (
			funcMatch &&
			!trimmed.startsWith("if") &&
			!trimmed.startsWith("for") &&
			!trimmed.startsWith("while") &&
			!trimmed.startsWith("switch") &&
			!trimmed.startsWith("catch") &&
			!trimmed.startsWith("return") &&
			(trimmed.includes("function") || trimmed.includes("=>") || (currentClass && trimmed.match(/^\w+\s*\(/)))
		) {
			const name = funcMatch[1];
			const endLine = findBlockEnd(lines, i);
			const kind: SymbolKind = currentClass ? "method" : "function";
			const qualifiedName = currentClass ? `${currentClass}.${name}` : name;

			symbols.push({
				name,
				qualifiedName,
				kind,
				filePath,
				startLine: lineNum,
				endLine,
				language,
				signature: trimmed.replace(/\{.*$/, "").trim(),
				fileHash,
			});

			// Extract function calls within the body
			for (let j = i; j < Math.min(endLine, lines.length); j++) {
				const bodyLine = lines[j];
				const callMatches = bodyLine.matchAll(/(?<!function\s)(\w+(?:\.\w+)*)\s*\(/g);
				for (const callMatch of callMatches) {
					const calledName = callMatch[1];
					if (
						calledName !== name &&
						calledName !== "if" &&
						calledName !== "for" &&
						calledName !== "while" &&
						calledName !== "switch" &&
						calledName !== "catch" &&
						calledName !== "console.log" &&
						calledName !== "console.error"
					) {
						edges.push({
							kind: "calls" as EdgeKind,
							filePath,
							line: j + 1,
							sourceName: qualifiedName,
							targetName: calledName,
						});
					}
				}
			}
			continue;
		}

		// Const/let/var with arrow functions or exports
		const constFuncMatch = trimmed.match(
			/^(?:export\s+)?(?:const|let|var)\s+(\w+)\s*(?::\s*[^=]+)?\s*=\s*(?:async\s*)?\(/
		);
		if (constFuncMatch) {
			const name = constFuncMatch[1];
			const endLine = findBlockEnd(lines, i);
			const qualifiedName = currentClass ? `${currentClass}.${name}` : name;

			symbols.push({
				name,
				qualifiedName,
				kind: "function",
				filePath,
				startLine: lineNum,
				endLine,
				language,
				signature: trimmed.replace(/\{.*$/, "").replace(/=>.*$/, "=> ...").trim(),
				fileHash,
			});
			continue;
		}

		// Type/enum declarations
		const typeMatch = trimmed.match(/^(?:export\s+)?(?:type|enum)\s+(\w+)/);
		if (typeMatch) {
			const name = typeMatch[1];
			const kind: SymbolKind = trimmed.includes("enum") ? "enum" : "type";
			const endLine = findBlockEnd(lines, i);

			symbols.push({
				name,
				qualifiedName: name,
				kind,
				filePath,
				startLine: lineNum,
				endLine,
				language,
				signature: trimmed.replace(/\{.*$/, "").replace(/=.*$/, "").trim(),
				fileHash,
			});
		}
	}

	return { symbols, edges, imports };
}

function parsePython(
	filePath: string,
	lines: string[],
	fileHash: string,
): ParseResult {
	const symbols: Omit<SymbolNode, "id">[] = [];
	const edges: Omit<SymbolEdge, "fromId" | "toId">[] = [];
	const imports: Array<{ name: string; from: string; line: number }> = [];
	let currentClass: string | null = null;

	for (let i = 0; i < lines.length; i++) {
		const line = lines[i];
		const lineNum = i + 1;
		const trimmed = line.trim();

		if (trimmed.startsWith("#") || trimmed === "") continue;

		// Import statements
		const importMatch = trimmed.match(/^from\s+(\S+)\s+import\s+(.+)/);
		if (importMatch) {
			const from = importMatch[1];
			const names = importMatch[2].split(",").map((s) => s.trim().split(/\s+as\s+/)[0]);
			for (const name of names) {
				imports.push({ name, from, line: lineNum });
			}
			continue;
		}

		const simpleImport = trimmed.match(/^import\s+(\S+)/);
		if (simpleImport) {
			imports.push({ name: simpleImport[1], from: simpleImport[1], line: lineNum });
			continue;
		}

		// Class declarations
		const classMatch = trimmed.match(/^class\s+(\w+)(?:\(([^)]+)\))?/);
		if (classMatch && !line.startsWith(" ") && !line.startsWith("\t")) {
			const name = classMatch[1];
			const bases = classMatch[2]?.split(",").map((s) => s.trim()) ?? [];
			const endLine = findPythonBlockEnd(lines, i);

			symbols.push({
				name,
				qualifiedName: name,
				kind: "class",
				filePath,
				startLine: lineNum,
				endLine,
				language: "python",
				signature: trimmed.replace(/:$/, "").trim(),
				fileHash,
			});

			for (const base of bases) {
				edges.push({ kind: "extends", filePath, line: lineNum, sourceName: name, targetName: base });
			}

			currentClass = name;
			continue;
		}

		// Function/method declarations
		const funcMatch = trimmed.match(/^(?:async\s+)?def\s+(\w+)\s*\(([^)]*)\)/);
		if (funcMatch) {
			const name = funcMatch[1];
			const indent = line.length - line.trimStart().length;
			const isMethod = indent > 0 && currentClass;
			const endLine = findPythonBlockEnd(lines, i);
			const qualifiedName = isMethod ? `${currentClass}.${name}` : name;

			symbols.push({
				name,
				qualifiedName,
				kind: isMethod ? "method" : "function",
				filePath,
				startLine: lineNum,
				endLine,
				language: "python",
				signature: trimmed.replace(/:$/, "").trim(),
				fileHash,
			});
		}

		// Reset class scope at top-level non-indented lines
		if (!line.startsWith(" ") && !line.startsWith("\t") && !trimmed.startsWith("#") && trimmed !== "") {
			if (!classMatch) currentClass = null;
		}
	}

	return { symbols, edges, imports };
}

function findBlockEnd(lines: string[], startIndex: number): number {
	let depth = 0;
	let foundOpen = false;

	for (let i = startIndex; i < lines.length; i++) {
		for (const ch of lines[i]) {
			if (ch === "{") {
				depth++;
				foundOpen = true;
			}
			if (ch === "}") {
				depth--;
				if (foundOpen && depth === 0) {
					return i + 1;
				}
			}
		}
	}

	return startIndex + 1;
}

function findPythonBlockEnd(lines: string[], startIndex: number): number {
	const startIndent = lines[startIndex].length - lines[startIndex].trimStart().length;

	for (let i = startIndex + 1; i < lines.length; i++) {
		const line = lines[i];
		if (line.trim() === "") continue;

		const indent = line.length - line.trimStart().length;
		if (indent <= startIndent) {
			return i;
		}
	}

	return lines.length;
}
