export class DAG<T> {
	private nodes = new Map<string, { data: T; status: "pending" | "running" | "completed" | "failed" }>();
	private edges = new Map<string, Set<string>>(); // node -> dependents
	private reverseEdges = new Map<string, Set<string>>(); // node -> dependencies

	addNode(id: string, data: T): void {
		if (this.nodes.has(id)) {
			throw new Error(`Node ${id} already exists`);
		}
		this.nodes.set(id, { data, status: "pending" });
		if (!this.edges.has(id)) this.edges.set(id, new Set());
		if (!this.reverseEdges.has(id)) this.reverseEdges.set(id, new Set());
	}

	addEdge(from: string, to: string): void {
		if (!this.nodes.has(from)) throw new Error(`Node ${from} not found`);
		if (!this.nodes.has(to)) throw new Error(`Node ${to} not found`);

		// Check for cycles
		if (this.wouldCreateCycle(from, to)) {
			throw new Error(`Edge ${from} -> ${to} would create a cycle`);
		}

		this.edges.get(from)!.add(to);
		this.reverseEdges.get(to)!.add(from);
	}

	getNode(id: string): T | undefined {
		return this.nodes.get(id)?.data;
	}

	getStatus(id: string): "pending" | "running" | "completed" | "failed" | undefined {
		return this.nodes.get(id)?.status;
	}

	markRunning(id: string): void {
		const node = this.nodes.get(id);
		if (node) node.status = "running";
	}

	markCompleted(id: string): void {
		const node = this.nodes.get(id);
		if (node) node.status = "completed";
	}

	markFailed(id: string): void {
		const node = this.nodes.get(id);
		if (node) node.status = "failed";
	}

	markPending(id: string): void {
		const node = this.nodes.get(id);
		if (node) node.status = "pending";
	}

	getReady(): Array<{ id: string; data: T }> {
		const ready: Array<{ id: string; data: T }> = [];

		for (const [id, node] of this.nodes) {
			if (node.status !== "pending") continue;

			const deps = this.reverseEdges.get(id) || new Set();
			const allDepsComplete = Array.from(deps).every(
				(depId) => this.nodes.get(depId)?.status === "completed",
			);

			if (allDepsComplete) {
				ready.push({ id, data: node.data });
			}
		}

		return ready;
	}

	isComplete(): boolean {
		return Array.from(this.nodes.values()).every(
			(n) => n.status === "completed" || n.status === "failed",
		);
	}

	hasFailed(): boolean {
		return Array.from(this.nodes.values()).some((n) => n.status === "failed");
	}

	topologicalSort(): Array<{ id: string; data: T }> {
		const sorted: Array<{ id: string; data: T }> = [];
		const visited = new Set<string>();
		const visiting = new Set<string>();

		const visit = (id: string) => {
			if (visited.has(id)) return;
			if (visiting.has(id)) throw new Error("Cycle detected in DAG");

			visiting.add(id);

			const deps = this.reverseEdges.get(id) || new Set();
			for (const depId of deps) {
				visit(depId);
			}

			visiting.delete(id);
			visited.add(id);
			sorted.push({ id, data: this.nodes.get(id)!.data });
		};

		for (const id of this.nodes.keys()) {
			visit(id);
		}

		return sorted;
	}

	getCriticalPath(): string[] {
		const distances = new Map<string, number>();
		const predecessors = new Map<string, string>();

		// Initialize
		for (const id of this.nodes.keys()) {
			distances.set(id, 0);
		}

		// Process in topological order
		const sorted = this.topologicalSort();
		for (const { id } of sorted) {
			const deps = this.reverseEdges.get(id) || new Set();
			for (const depId of deps) {
				const newDist = (distances.get(depId) || 0) + 1;
				if (newDist > (distances.get(id) || 0)) {
					distances.set(id, newDist);
					predecessors.set(id, depId);
				}
			}
		}

		// Find the node with the longest distance
		let maxId = "";
		let maxDist = -1;
		for (const [id, dist] of distances) {
			if (dist > maxDist) {
				maxDist = dist;
				maxId = id;
			}
		}

		// Trace back
		const path: string[] = [];
		let current: string | undefined = maxId;
		while (current) {
			path.unshift(current);
			current = predecessors.get(current);
		}

		return path;
	}

	getParallelism(): number {
		const sorted = this.topologicalSort();
		const levels = new Map<string, number>();

		for (const { id } of sorted) {
			const deps = this.reverseEdges.get(id) || new Set();
			let maxDepLevel = -1;

			for (const depId of deps) {
				maxDepLevel = Math.max(maxDepLevel, levels.get(depId) || 0);
			}

			levels.set(id, maxDepLevel + 1);
		}

		const levelCounts = new Map<number, number>();
		for (const level of levels.values()) {
			levelCounts.set(level, (levelCounts.get(level) || 0) + 1);
		}

		return Math.max(...Array.from(levelCounts.values()), 0);
	}

	getNodeCount(): number {
		return this.nodes.size;
	}

	getAllNodeIds(): string[] {
		return Array.from(this.nodes.keys());
	}

	private wouldCreateCycle(from: string, to: string): boolean {
		// DFS from 'to' to see if we can reach 'from'
		const visited = new Set<string>();
		const stack = [to];

		// Check if 'from' equals 'to' (self-loop)
		if (from === to) return true;

		while (stack.length > 0) {
			const current = stack.pop()!;
			if (current === from) return true;
			if (visited.has(current)) continue;
			visited.add(current);

			const dependents = this.edges.get(current) || new Set();
			for (const dep of dependents) {
				stack.push(dep);
			}
		}

		return false;
	}
}
