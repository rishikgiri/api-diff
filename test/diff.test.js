import assert from "node:assert/strict"; import { spawnSync } from "node:child_process"; import { mkdtempSync, writeFileSync } from "node:fs"; import { tmpdir } from "node:os"; import { join } from "node:path"; import { test } from "node:test";
import { diffApis } from "../src/index.js";
const doc = (over = {}, schemas = {}, more = {}) => ({ openapi: "3.1.0", paths: { "/orders/{id}": { parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], post: { parameters: [{ name: "page", in: "query", schema: { type: "integer" } }], requestBody: { content: { "application/json": { schema: { $ref: "#/components/schemas/In" } } } }, responses: { 200: { content: { "application/json": { schema: { $ref: "#/components/schemas/Out" } } } }, 404: {} }, ...over } } }, components: { schemas: { In: { type: "object", required: ["sku"], properties: { sku: { type: "string", maxLength: 20 }, qty: { type: "integer" }, kind: { enum: ["a", "b"] } } }, Out: { type: "object", required: ["id"], properties: { id: { type: "string" }, total: { type: "integer" }, child: { $ref: "#/components/schemas/Out" }, state: { enum: ["x", "y"] } } }, ...schemas } }, ...more });
const lines = (a, b) => diffApis(a, b).map((c) => `${c.level}|${c.where}|${c.message}`), broken = (a, b) => lines(a, b).filter((l) => l.startsWith("breaking"));
const base = doc(), S = base.components.schemas, withS = (k, f) => { const s = structuredClone(S[k]); f(s); return doc({}, { [k]: s }); };
test("the same document has no changes, even when schemas contain themselves", () => assert.deepEqual(diffApis(base, structuredClone(base)), []));
test("requests may accept more, not less", () => {
  assert.equal(broken(base, withS("In", (s) => s.required.push("qty"))).length, 1); assert.equal(broken(base, withS("In", (s) => (s.required = []))).length, 0);
  assert.equal(broken(base, withS("In", (s) => (s.properties.qty.type = "number"))).length, 0); assert.equal(broken(base, withS("In", (s) => (s.properties.qty.type = "string"))).length, 1);
  assert.equal(broken(base, withS("In", (s) => (s.properties.sku.maxLength = 10))).length, 1); assert.equal(broken(base, withS("In", (s) => (s.properties.sku.maxLength = 40))).length, 0);
  assert.equal(broken(base, withS("In", (s) => s.properties.kind.enum.pop())).length, 1); assert.equal(broken(base, withS("In", (s) => { s.properties.x = { type: "string" }; s.required.push("x"); })).length, 1);
});
test("responses may return less, not more", () => {
  assert.equal(broken(base, withS("Out", (s) => delete s.properties.total)).length, 1); assert.equal(broken(base, withS("Out", (s) => (s.properties.total.type = "number"))).length, 1);
  assert.equal(broken(base, withS("Out", (s) => (s.required = []))).length, 1); assert.equal(broken(base, withS("Out", (s) => (s.properties.id.type = ["string", "null"]))).length, 1);
  assert.deepEqual(lines(base, withS("Out", (s) => s.properties.state.enum.push("z"))), ['warning|response 200 > state|has the new value "z"', ].concat()); assert.equal(broken(base, withS("Out", (s) => (s.properties.extra = {}))).length, 0);
});
test("operations, parameters and sign-in", () => {
  assert.equal(broken(base, { ...base, paths: {} }).length, 1);
  const renamed = structuredClone(base); renamed.paths = { "/orders/{orderId}": renamed.paths["/orders/{id}"] }; assert.equal(broken(base, renamed).length, 0);
  assert.match(broken(base, doc({ parameters: [{ name: "page", in: "query", required: true, schema: { type: "integer" } }] }))[0], /became required/); assert.match(broken(base, doc({ responses: { 404: {} } }))[0], /response 200/);
  assert.equal(broken(base, doc({}, {}, { security: [{ key: [] }] })).length, 1); assert.equal(broken(doc({}, {}, { security: [{ key: [] }] }), base).length, 0); assert.equal(broken(doc({}, {}, { security: [{ key: [] }] }), doc({}, {}, { security: [{ key: [] }, { oauth: ["a"] }] })).length, 0);
  assert.throws(() => diffApis({ swagger: "2.0" }, base), /old file isn't/);
});
test("allOf counts as one schema", () => { const a = withS("In", () => {}); a.components.schemas.In = { allOf: [S.In, { type: "object", properties: { note: { type: "string" } } }] }; assert.equal(broken(base, a).length, 0); assert.equal(lines(base, a).length, 1); });
test("command line", () => { const d = mkdtempSync(join(tmpdir(), "api-")); writeFileSync(join(d, "a.yaml"), "openapi: 3.0.3\npaths:\n  /a:\n    get: {responses: {}}\n"); writeFileSync(join(d, "b.json"), '{"openapi":"3.0.3","paths":{}}'); const run = (...a) => spawnSync("node", [new URL("../src/cli.js", import.meta.url).pathname, ...a], { cwd: d, encoding: "utf8" }); const r = run("a.yaml", "b.json", "--format", "markdown"); assert.equal(r.status, 1); assert.match(r.stdout, /1 breaking/); assert.equal(run("a.yaml", "a.yaml").status, 0); assert.equal(run("a.yaml", "gone").status, 2); });
