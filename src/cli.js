#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { parse } from "yaml";
import { diffApis } from "./index.js";

const HELP = `api-diff <old> <new>   compares two OpenAPI 3 files or web addresses (JSON or YAML)

  --format <text|markdown|json>
  --breaking-only
  --warnings-fail        also fail when there are only warnings

Exit code: 0 when nothing breaks, 1 with breaking changes, 2 if the check couldn't run.`;
/** @param {string} from */
async function load(from) {
  if (!/^https?:/.test(from)) return parse(await readFile(from, "utf8"));
  const r = await fetch(from, { signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(`${from} answered with status ${r.status}`);
  return parse(await r.text());
}
try {
  const { values: o, positionals: p } = parseArgs({ allowPositionals: true, options: { format: { type: "string", default: "text" }, "breaking-only": { type: "boolean" }, "warnings-fail": { type: "boolean" }, help: { type: "boolean", short: "h" } } });
  if (o.help) { console.log(HELP); process.exit(0); }
  if (p.length !== 2) throw new Error(`give the old and the new file\n\n${HELP}`);
  if (!["text", "markdown", "json"].includes(o.format)) throw new Error("--format must be text, markdown or json");
  const all = diffApis(await load(p[0]), await load(p[1])), list = o["breaking-only"] ? all.filter((c) => c.level === "breaking") : all, n = (/** @type {string} */ l) => all.filter((c) => c.level === l).length;
  if (o.format === "json") console.log(JSON.stringify({ breaking: n("breaking"), warnings: n("warning"), changes: list }, null, 2));
  else if (o.format === "markdown") console.log(`## API changes: ${n("breaking")} breaking, ${n("warning")} warnings\n\n${list.length ? `| | Operation | Where | Change |\n|---|---|---|---|\n${list.map((c) => `| ${c.level} | \`${c.operation}\` | ${c.where} | ${c.message.replaceAll("|", "\\|")} |`).join("\n")}` : "No changes."}`);
  else { for (const c of list) console.log(`${c.level.toUpperCase().padEnd(8)}  ${c.operation}  ${c.where}: ${c.message}`); console.log(`\n${n("breaking")} breaking, ${n("warning")} warnings, ${n("info")} other changes`); }
  process.exitCode = n("breaking") || (o["warnings-fail"] && n("warning")) ? 1 : 0;
} catch (e) { console.error(`api-diff: ${/** @type {Error} */ (e).message}`); process.exitCode = 2; }
