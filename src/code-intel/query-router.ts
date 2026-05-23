import { createChildLogger } from "../core/logger";

const log = createChildLogger("code-intel:router");

export type QueryMode = "structural" | "semantic" | "hybrid";

export function routeQuery(query: string): QueryMode {
	// Heuristics to determine query type

	// Symbol-like patterns: PascalCase, camelCase, dot-separated, contains::
	if (query.match(/^[A-Z][a-zA-Z0-9]+$/)) return "structural"; // PascalCase
	if (query.match(/^[a-z][a-zA-Z0-9]+$/)) return "structural"; // camelCase
	if (query.includes(".") && !query.includes(" ")) return "structural"; // dot.notation
	if (query.includes("::")) return "structural"; // namespace::symbol
	if (query.match(/^[a-z_][a-z0-9_]+$/)) return "structural"; // snake_case

	// Natural language patterns: contains spaces, question words, verbs
	if (query.includes(" ")) {
		const words = query.toLowerCase().split(/\s+/);
		const nlWords = ["find", "where", "how", "what", "show", "get", "list", "related", "like", "similar"];
		if (words.some((w) => nlWords.includes(w))) return "semantic";
	}

	// Mixed: has both symbol-like and natural language characteristics
	if (query.includes(" ") && query.match(/[A-Z]/)) return "hybrid";

	// Default to structural for short queries, semantic for long
	return query.length > 30 ? "semantic" : "structural";
}
