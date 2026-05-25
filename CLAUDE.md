# QuantumKoi — Technical Guidelines

## What This Project Is

QuantumKoi is a CLI tool (`qk`) that orchestrates multiple specialized AI agents working in parallel to ship complete software features. Unlike single-agent tools (Claude Code, Cursor, Devin), QuantumKoi decomposes a task into a DAG, spawns agents in isolated git worktrees, and merges their output.

**Runtime:** Bun + TypeScript  
**Database:** bun:sqlite (FTS5 for search)  
**CLI framework:** Commander.js  
**Validation:** Zod v4  
**Entry point:** `bin/qk.ts` → `src/cli/index.ts`

---

## Current State (as of May 2026)

### What's Built and Working

| System | Status | Key Files |
|---|---|---|
| CLI skeleton (9 commands) | **Working** — all commands wired to real implementations | `src/cli/commands/*.ts` |
| Type definitions | **Complete** — all core types defined | `src/types/*.ts` |
| Code Intelligence (structural) | **Working** — indexes TS/JS/Python, FTS5 search, callers/callees | `src/code-intel/` |
| Hash-Anchored Edit System | **Working** — hasher, anchor resolver, edit applier, conflict detection | `src/edit/` |
| Agent Framework | **Working** — structured tool-call loop, real code-intel/memory integration, 6 roles, worktree isolation | `src/agent/` |
| DAG Orchestrator | **Working** — DAG, planner, scheduler with retry, merger with dependency-ordered merge + auto-resolve, communicator | `src/orchestrator/` |
| Memory System | **Working** — SQLite store, confidence scoring, FTS sync, lifecycle hooks, lesson extraction | `src/memory/` |
| Skills System | **Working** — markdown parser, validator, matcher with relevance filtering, 4 built-in skills | `src/skills/` |
| Session Replay | **Working** — JSONL recorder with onRecord callback, replayer with filtering | `src/session/` |
| LLM Router | **Working** — 7 providers, structured tool-call streaming, shared model registry, cost tracking, smart model routing | `src/llm/` |
| Token Efficiency | **Working** — prompt caching, preventive rate limiter, tool result truncation, in-agent compaction, token budget | `src/llm/rate-limiter.ts`, `src/agent/base.ts` |
| Context Compaction | **Basic** — simple turn compression, preserves key patterns | `src/session/compactor.ts` |
| Tests | **92 passing** — edit system, skills parser/matcher, memory store/confidence, DAG, scheduler, LLM router/cost-tracker, code-intel graph, compactor | `test/` |

### What's a Stub / Needs Real Implementation

1. **Structural parser** — `src/code-intel/structural/parser.ts` uses regex-based extraction, not tree-sitter. Works for basic symbol extraction but misses complex patterns (nested functions, decorators, computed properties).

2. **Semantic search** — `src/code-intel/semantic/` has an in-memory vector store and stub embedder. No real embedding model integration. Works as scaffolding only.

3. **Context compaction** — `src/session/compactor.ts` does simple turn truncation with pattern matching. Should use an LLM call to intelligently summarize.

### What Was Fixed (May 2026)

These were all previously broken/stub and are now working:

- **Edge insertion in code-intel graph** — Edges now inserted with sourceName/targetName resolution. `qk index` shows edges > 0.
- **Scheduler retry logic** — `DAG.markPending()` added, failed tasks actually re-enter the ready queue.
- **Memory store FTS sync** — All CRUD operations wrapped in transactions, FTS stays in sync on update/delete/prune.
- **Merge conflict resolution** — Dependency-ordered merge (topological sort), auto-resolve attempted for non-overlapping conflicts, merge results recorded in session.
- **Agent role differentiation** — QA has `run_tests`, Security has `audit_dependencies`/`scan_secrets`, DevOps has `validate_dockerfile`.
- **Evidence collection** — Real evidence tracked from tool calls (test results, file changes, type-check output).
- **Cost tracker** — Shared model registry (`src/llm/models.ts`), unknown models warn + zero cost instead of silent Sonnet fallback.
- **Skill matcher** — Score capped at 1.0, threshold raised to 0.5, only matched skills injected into prompts.
- **Confidence decay** — Now iterates all scopes (project, agent, user), not just project.
- **CLI real-time feedback** — `run.ts` subscribes to recorder events, shows agent spawns/completions/failures live.

---

## Architecture

```
bin/qk.ts                    CLI entry point
  └── src/cli/index.ts       Commander.js setup, registers all commands
        └── src/cli/commands/ Each command imports from the relevant system

src/types/                   All TypeScript types (branded types, interfaces, enums, Zod schemas)
src/core/                    Config (TOML), project detection, logger (pino), error hierarchy

src/orchestrator/            THE BRAIN — coordinates everything
  ├── index.ts               Orchestrator class: run() is the main entry
  ├── dag.ts                 Generic DAG<T> with topological sort, cycle detection, parallelism
  ├── planner.ts             Parses Architect JSON output → TaskDAG
  ├── scheduler.ts           Parallel execution loop (polls agents, manages concurrency)
  ├── merger.ts              Git merge coordination
  └── communicator.ts        Message queue between agents and orchestrator

src/agent/                   Agent lifecycle
  ├── base.ts                BaseAgent abstract class with tool-use conversation loop
  ├── roles/architect.ts     Plans tasks, outputs JSON DAG (does NOT write code)
  ├── roles/backend.ts       Backend + Frontend + QA + Security + DevOps agents
  ├── sandbox.ts             Git worktree create/destroy/merge
  ├── guardrails.ts          Karpathy behavioral rules + anti-rationalization injection
  ├── prompt-builder.ts      Assembles system prompt from role + task + skills + guardrails + edit format
  └── context.ts             Builds AgentContext with code intel, memories, skills

src/code-intel/              Two-layer code intelligence
  ├── db.ts                  SQLite schema (symbols, edges, files tables + FTS5)
  ├── structural/graph.ts    SymbolGraph: index, search, callers/callees
  ├── structural/parser.ts   Regex-based symbol extractor (TS/JS/Python)
  ├── structural/impact.ts   BFS blast-radius computation
  ├── structural/watcher.ts  Chokidar file watcher with debounce
  ├── semantic/              Stub: chunker, embedder, vector store, search
  └── query-router.ts        Routes queries to structural vs semantic

src/edit/                    Hash-anchored edit system
  ├── hasher.ts              Line-level MD5 hashing (8-char hex), normalization
  ├── anchor.ts              Hash → line number resolution with context disambiguation
  ├── apply.ts               Bottom-up edit application (replace, insert, delete)
  ├── conflict.ts            Cross-agent edit conflict detection
  ├── format.ts              Zod-validated serialization + LLM format instructions
  └── validate.ts            Pre-apply validation (file exists, anchors resolve)

src/memory/                  Confidence-scored memory
  ├── store.ts               SQLite: observations + lessons tables with FTS5
  ├── confidence.ts          Score calculation: confirmation, contradiction, time decay
  ├── hooks.ts               EventEmitter for lifecycle events
  ├── lessons.ts             Lesson extraction from success/failure
  └── context-builder.ts     Builds memory context string for agent prompts

src/skills/                  Addy Osmani format skills
  ├── parser.ts              Markdown → Skill object (workflow, anti-rat, exit criteria)
  ├── validator.ts           Validates skill anatomy completeness
  ├── matcher.ts             Trigger phrase matching against task descriptions
  └── built-in/              4 markdown skill files

src/session/                 Event recording and replay
  ├── recorder.ts            Append-only JSONL writer + manifest
  ├── replayer.ts            Session listing, event iteration with filters
  └── compactor.ts           Context window compression (basic)

src/llm/                     Multi-provider LLM routing
  ├── index.ts               LLMRouter: auto-registers providers from env vars
  ├── models.ts              Shared MODEL_REGISTRY + getCostRates() (single source of truth)
  ├── router.ts              Model selection by task type, cost sensitivity, provider preference
  ├── cost-tracker.ts        Per-model, per-agent token/cost tracking (uses shared registry)
  ├── rate-limiter.ts        Preventive sliding-window rate limiter (blocks before 429)
  └── providers/
        ├── anthropic.ts     Native Anthropic SDK (streaming, prompt caching)
        ├── openai.ts        Native OpenAI SDK (streaming)
        ├── gemini.ts        Native @google/genai SDK (streaming, tool calls)
        ├── openai-compatible.ts  Generic: DeepSeek, Kimi, Grok, Ollama (just set baseURL)
        └── base.ts          Abstract base, chatWithRetry (exponential backoff), error classification
```

---

## Key Design Decisions

1. **Two SQLite databases** — `code-intel.db` is rebuildable from source (safe to delete). `memory.db` is precious (observations, lessons). Never auto-delete memory.

2. **Git worktrees for isolation** — Each agent gets `git worktree add` in `.qk/worktrees/<agentId>/`. True filesystem isolation, no file locking. The orchestrator merges branches after completion.

3. **Orchestrator as sole hub** — Agents never communicate directly. All messages route through `Communicator`. This prevents deadlocks and makes the system testable.

4. **Hash-anchored edits enforced** — The `write_file` tool in `base.ts` is for new files only. Existing file edits must use hash anchors. This is what makes parallel agent edits possible.

5. **Skills as markdown** — Not TypeScript modules. Portable, editable, compatible with Addy Osmani's format. Parsed at runtime by `src/skills/parser.ts`.

6. **OpenAI-compatible as the universal adapter** — DeepSeek, Kimi, Grok, Ollama all use the same `OpenAICompatibleProvider` with different base URLs. No wrapper files per provider.

7. **Provider auto-registration** — Set an env var, the provider appears. `ANTHROPIC_API_KEY`, `DEEPSEEK_API_KEY`, `OLLAMA_ENABLED=true`, etc. No config file edits needed.

8. **Token efficiency is a first-class concern** — Every layer caps output: tool results truncated at source (200 lines read, 3K chars command), conversation compacted after iteration 5, token budget hard-capped at 50K per agent, prompt caching via `cache_control`, preventive rate limiting, Haiku for simple tasks, single-agent mode skips architect entirely for simple prompts. Consecutive failure abort (3 strikes) prevents stuck agents from burning tokens.

9. **Simple task fast path** — Prompts under 80 words with no multi-role keywords skip the architect entirely. One agent, no DAG, no merge overhead. This is the path for ~80% of real usage.

---

## Conventions

- **Indentation:** Tabs
- **Quotes:** Double quotes
- **Semicolons:** Always
- **Imports:** Named imports, no default imports except SDKs
- **Logging:** `createChildLogger("component:subcomponent")` from `src/core/logger.ts`
- **Errors:** Extend `QKError` from `src/core/errors.ts`
- **Tests:** Bun test runner, files in `test/unit/<module>/`, use `describe`/`test`/`expect`
- **No AI co-author lines in commits**

---

## What to Build Next (Priority Order)

### P0 — End-to-End Hardening

Core wiring works end-to-end (tested with real API key): architect produces valid plans, agents spawn in worktrees, use tools, complete tasks, and merge output. Simple tasks route to single-agent mode (no architect). Key areas to harden:

- **Test with higher rate limits** — Current test used a 30K tokens/min key. With higher limits, parallel agents won't 429.
- **Improve agent task completion rate** — Agents sometimes loop without making progress. Consider adding "stuck detection" that aborts if no new files/edits after 3 iterations.

### P1 — Tree-Sitter Parser

Replace `src/code-intel/structural/parser.ts` regex extraction with real tree-sitter. This fixes:
- Nested function detection
- Proper call graph edges
- Decorator support
- Complex TypeScript patterns (generics, conditional types)

Use `tree-sitter` npm package (WASM bindings work with Bun). Tree-sitter query files (`.scm`) go in `data/tree-sitter-queries/`. Start with TypeScript queries, add Python, Go, Rust.

### P1 — Semantic Search with Real Embeddings

Replace `src/code-intel/semantic/embedder.ts` stub with actual embedding calls:
- Voyage Code 3 (via API) or OpenAI `text-embedding-3-small`
- Connect to Qdrant for production vector storage
- Keep `InMemoryVectorStore` as the dev fallback
- Wire into `src/code-intel/query-router.ts` so `qk query "find payment code"` uses semantic search

### P1 — LLM-Based Context Compaction

Replace `src/session/compactor.ts` simple truncation with an LLM summarization call. The compactor should:
- Send the conversation to a fast/cheap model (Haiku, GPT-5.4-mini)
- Instruct it to preserve: task objectives, interface contracts, error history, recently learned facts
- Compress: verbose tool results, old code blocks, superseded discussions

### P2 — MCP Server Mode

Expose QuantumKoi as an MCP server so other tools (Claude Code, Cursor) can use it as a tool. The key MCP tools would be:
- `qk_index` — build code intelligence
- `qk_query` — search the structural/semantic graph
- `qk_impact` — blast radius analysis
- `qk_memory_recall` — retrieve project memories

### P2 — CloakBrowser Integration

Stealth browser for agents to test generated web apps. Package as `cloakbrowser-mcp`. Use cases: QA agent visual testing, security agent DOM-based XSS testing, DevOps agent deploy verification.

### P2 — DAP (Debug Adapter Protocol)

Let agents set breakpoints and step through code programmatically. Useful for the self-healing loop (post-MVP) where agents diagnose production issues.

### P2 — IDE Plugins

RPC mode for embedding QuantumKoi into VS Code, Zed, JetBrains. The agent framework already supports running without a terminal.

### P3 — Self-Healing Production Loop

Monitor deployed app → detect error → diagnose → generate fix → test → deploy. This is the post-MVP moonshot. Requires: production monitoring integration, safe rollback mechanisms, human approval gates.

---

## Provider Reference

| Provider | Env Variable | Base URL | SDK |
|---|---|---|---|
| Anthropic | `ANTHROPIC_API_KEY` | `https://api.anthropic.com` | `@anthropic-ai/sdk` |
| OpenAI | `OPENAI_API_KEY` | `https://api.openai.com/v1` | `openai` |
| Google Gemini | `GEMINI_API_KEY` or `GOOGLE_API_KEY` | Gemini API | `@google/genai` |
| DeepSeek | `DEEPSEEK_API_KEY` | `https://api.deepseek.com/v1` | OpenAI-compatible |
| Kimi/Moonshot | `MOONSHOT_API_KEY` | `https://api.moonshot.ai/v1` | OpenAI-compatible |
| xAI Grok | `XAI_API_KEY` | `https://api.x.ai/v1` | OpenAI-compatible |
| Ollama | `OLLAMA_ENABLED=true` | `http://localhost:11434/v1` | OpenAI-compatible |

Custom providers can be registered at runtime:
```typescript
const router = new LLMRouter();
router.registerProvider("my-provider", "https://api.example.com/v1", "sk-...");
```

---

## File Counts

- `src/` — 83 TypeScript files (~7,000 lines)
- `test/` — 12 test files (92 tests, 172 assertions)
- `src/skills/built-in/` — 4 markdown skill files
- `assets/` — logo

## Commands to Verify Everything Works

```bash
bun test                          # 92 tests pass
bun run bin/qk.ts --help          # CLI prints all 9 commands
bun run bin/qk.ts init            # Creates .qk/ with config.toml
bun run bin/qk.ts index           # Indexes codebase (97 files, 512 symbols, 22 edges)
bun run bin/qk.ts query BaseAgent # Finds symbols with callers/callees
bun run bin/qk.ts skills list     # Shows 4 built-in skills
```
