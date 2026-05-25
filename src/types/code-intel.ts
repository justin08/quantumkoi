export type SymbolKind =
	| "function"
	| "method"
	| "class"
	| "interface"
	| "type"
	| "variable"
	| "constant"
	| "enum"
	| "module"
	| "route"
	| "component";

export type EdgeKind =
	| "calls"
	| "imports"
	| "extends"
	| "implements"
	| "uses"
	| "exports"
	| "overrides"
	| "type_of";

export interface SymbolNode {
	id: number;
	name: string;
	qualifiedName: string;
	kind: SymbolKind;
	filePath: string;
	startLine: number;
	endLine: number;
	language: string;
	signature?: string;
	docstring?: string;
	layer?: ArchitecturalLayer;
	fileHash: string;
}

export interface SymbolEdge {
	fromId: number;
	toId: number;
	kind: EdgeKind;
	filePath: string;
	line: number;
	sourceName?: string;
	targetName?: string;
}

export type ArchitecturalLayer =
	| "api"
	| "service"
	| "data"
	| "ui"
	| "infrastructure"
	| "utility"
	| "test";

export interface ImpactResult {
	directlyAffected: SymbolNode[];
	transitivelyAffected: SymbolNode[];
	affectedFiles: string[];
	depth: number;
}

export interface SemanticSearchResult {
	symbolNode?: SymbolNode;
	filePath: string;
	startLine: number;
	endLine: number;
	content: string;
	score: number;
	explanation?: string;
}
