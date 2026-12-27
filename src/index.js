/**
 * @typedef {"breaking" | "warning" | "info"} Level
 * @typedef {{ level: Level, operation: string, where: string, message: string }} Change
 * @typedef {any} Json
 */
const METHODS = ["get", "put", "post", "delete", "options", "head", "patch", "trace"];
const show = (/** @type {Json} */ v) => JSON.stringify(v);

/**
 * Compares two OpenAPI 3 documents and says what breaks for the people who use the API.
 * @param {Json} before
 * @param {Json} after
 * @returns {Change[]} Breaking changes first.
 */
export function diffApis(before, after) {
  for (const [d, n] of [[before, "old"], [after, "new"]]) if (!/^3\./.test(d?.openapi ?? "")) throw new TypeError(`The ${n} file isn't an OpenAPI 3 document`);
  /** @type {Change[]} */ const out = [];
  const paths = (/** @type {Json} */ d) => new Map(Object.entries(d.paths ?? {}).map(([p, v]) => [p.replace(/\{[^}]+\}/g, "{}"), { path: p, item: resolve(d, v) }]));
  const a = paths(before), b = paths(after);
  for (const [key, { path, item }] of a) {
    const other = b.get(key);
    for (const m of METHODS) {
      if (!item[m]) continue;
      const operation = `${m.toUpperCase()} ${path}`;
      if (!other?.item[m]) { out.push({ level: "breaking", operation, where: "operation", message: "was removed" }); continue; }
      compareOperation({ before, after, operation, out }, item, other.item, m);
    }
  }
  for (const [key, { path, item }] of b) for (const m of METHODS) if (item[m] && !a.get(key)?.item[m]) out.push({ level: "info", operation: `${m.toUpperCase()} ${path}`, where: "operation", message: "is new" });
  const order = { breaking: 0, warning: 1, info: 2 };
  return out.sort((x, y) => order[x.level] - order[y.level]);
}

/** @param {Json} doc @param {Json} node @returns {Json} */
function resolve(doc, node) {
  for (let i = 0; node?.$ref; i++) {
    if (!node.$ref.startsWith("#/") || i > 20) return {}; // outside files aren't followed
    node = node.$ref.slice(2).split("/").reduce((/** @type {Json} */ d, /** @type {string} */ k) => d?.[decodeURIComponent(k).replaceAll("~1", "/").replaceAll("~0", "~")], doc);
  }
  return node ?? {};
}

/** @typedef {{ before: Json, after: Json, operation: string, out: Change[] }} Context */
/** @param {Context} c @param {Json} itemA @param {Json} itemB @param {string} m */
function compareOperation(c, itemA, itemB, m) {
  const a = itemA[m], b = itemB[m], add = (/** @type {Level} */ level, /** @type {string} */ where, /** @type {string} */ message) => c.out.push({ level, operation: c.operation, where, message });
  if (b.deprecated && !a.deprecated) add("info", "operation", "is now deprecated");
  // The order of path parameters carries their meaning, because their names may change.
  const params = (/** @type {Json} */ doc, /** @type {Json} */ item) => { const l = new Map(); for (const p of [...(item.parameters ?? []), ...(item[m].parameters ?? [])].map((x) => resolve(doc, x))) l.set(p.in === "path" ? `path ${p.name}` : `${p.in} ${p.in === "header" ? p.name?.toLowerCase() : p.name}`, p); return l; };
  const pa = params(c.before, itemA), pb = params(c.after, itemB);
  for (const [k, p] of pb) {
    if (p.in === "path") continue;
    const old = pa.get(k), where = `${p.in} parameter ${p.name}`;
    if (!old) add(p.required ? "breaking" : "info", where, p.required ? "is new and required" : "is new and optional");
    else if (p.required && !old.required) add("breaking", where, "became required");
  }
  for (const [k, p] of pa) {
    const now = pb.get(k), where = `${p.in} parameter ${p.name}`;
    if (!now) { if (p.in !== "path") add("warning", where, "was removed, so sending it has no effect or is refused"); } else compareSchema(c, p.schema, now.schema, where, "request", new Set());
  }
  const ra = resolve(c.before, a.requestBody), rb = resolve(c.after, b.requestBody);
  if (rb.content && !ra.content) add(rb.required ? "breaking" : "info", "request body", rb.required ? "is new and required" : "is new and optional");
  else if (rb.required && !ra.required) add("breaking", "request body", "became required");
  if (ra.content && !rb.content) add("warning", "request body", "was removed");
  if (ra.content && rb.content) compareContent(c, ra.content, rb.content, "request body", "request");
  for (const [code, r] of Object.entries(a.responses ?? {})) {
    const now = b.responses?.[code];
    if (!now) { add(/^[23]/.test(code) ? "breaking" : "warning", `response ${code}`, "was removed"); continue; }
    const x = resolve(c.before, r), y = resolve(c.after, now);
    if (x.content) compareContent(c, x.content, y.content ?? {}, `response ${code}`, "response");
    const heads = Object.keys(y.headers ?? {}).map((h) => h.toLowerCase());
    for (const h of Object.keys(x.headers ?? {})) if (!heads.includes(h.toLowerCase())) add("breaking", `response ${code} header ${h}`, "was removed");
  }
  for (const code of Object.keys(b.responses ?? {})) if (!a.responses?.[code]) add("info", `response ${code}`, "is new");
  // Each entry is one way to sign in. An empty one means that no sign-in is needed.
  const ways = (/** @type {Json} */ d, /** @type {Json} */ o) => { const l = o.security ?? d.security ?? []; return l.length ? l : [{}]; };
  const wa = ways(c.before, a), wb = ways(c.after, b), covers = (/** @type {Json} */ have, /** @type {Json} */ need) => Object.entries(need).every(([n, s]) => have[n] && /** @type {string[]} */ (s).every((x) => have[n].includes(x)));
  if (wa.some((/** @type {Json} */ w) => !wb.some((/** @type {Json} */ n) => covers(w, n)))) add("breaking", "security", "a way to sign in that worked before is no longer enough");
}

/** @param {Context} c @param {Json} a @param {Json} b @param {string} where @param {"request" | "response"} side */
function compareContent(c, a, b, where, side) {
  for (const type of Object.keys(a)) if (!b[type]) c.out.push({ level: "breaking", operation: c.operation, where, message: `no longer supports ${type}` }); else compareSchema(c, a[type].schema, b[type].schema, where, side, new Set());
}

const types = (/** @type {Json} */ s) => { const t = new Set([s.type ?? []].flat()); if (s.nullable && t.size) t.add("null"); return t; };
const fits = (/** @type {Set<string>} */ all, /** @type {string} */ t) => all.has(t) || (t === "integer" && all.has("number"));

/**
 * In a request, the new schema must accept all that was accepted. In a response, it must not return more than before.
 * @param {Context} c @param {Json} rawA @param {Json} rawB @param {string} where @param {"request" | "response"} side @param {Set<string>} seen
 */
function compareSchema(c, rawA, rawB, where, side, seen) {
  if (!rawA || !rawB) return;
  const pair = `${rawA.$ref ?? ""}>${rawB.$ref ?? ""}`;
  if (rawA.$ref || rawB.$ref) { if (seen.has(pair)) return; seen = new Set(seen).add(pair); } // schemas may contain themselves
  const a = merge(c.before, rawA), b = merge(c.after, rawB), request = side === "request";
  const add = (/** @type {Level} */ level, /** @type {string} */ message, at = where) => c.out.push({ level, operation: c.operation, where: at, message });
  const ta = types(a), tb = types(b), [from, to] = request ? [ta, tb] : [tb, ta];
  if (to.size && (from.size ? [...from].some((t) => !fits(to, /** @type {string} */ (t))) : true)) { add("breaking", `type changed from ${[...ta].join(" or ") || "anything"} to ${[...tb].join(" or ") || "anything"}`); if (![...ta].some((t) => fits(tb, /** @type {string} */ (t)) || fits(ta, /** @type {string} */ ([...tb][0])))) return; }
  if (a.format !== b.format && (a.format || b.format)) add("warning", `format changed from ${a.format ?? "none"} to ${b.format ?? "none"}`);
  if (a.enum || b.enum) {
    const ea = a.enum?.map(show), eb = b.enum?.map(show), gone = eb && ea ? ea.filter((/** @type {string} */ x) => !eb.includes(x)) : [], fresh = ea && eb ? eb.filter((/** @type {string} */ x) => !ea.includes(x)) : [];
    if (!ea) add(request ? "breaking" : "info", `only accepts ${eb.join(", ")} now`); else if (!eb) add(request ? "info" : "warning", "allows any value now");
    if (gone.length) add(request ? "breaking" : "info", `no longer has the value ${gone.join(", ")}`);
    if (fresh.length) add(request ? "info" : "warning", `has the new value ${fresh.join(", ")}`);
  }
  for (const [k, up] of /** @type {[string, boolean][]} */ ([["minLength", true], ["minimum", true], ["minItems", true], ["maxLength", false], ["maximum", false], ["maxItems", false]])) {
    const x = a[k] ?? (up ? -Infinity : Infinity), y = b[k] ?? (up ? -Infinity : Infinity);
    if (x === y) continue;
    const tighter = up ? y > x : y < x;
    if (tighter === request) add(request ? "breaking" : "warning", `${k} changed from ${a[k] ?? "none"} to ${b[k] ?? "none"}`);
  }
  if (request && b.pattern && a.pattern !== b.pattern) add("warning", `must match the pattern ${b.pattern} now`);
  const pa = a.properties ?? {}, pb = b.properties ?? {}, need = (/** @type {Json} */ s, /** @type {string} */ k) => (s.required ?? []).includes(k), at = (/** @type {string} */ k) => `${where} > ${k}`;
  for (const k of Object.keys(pa)) {
    if (!(k in pb)) {
      if (request) { if (!resolve(c.before, pa[k]).readOnly) add(b.additionalProperties === false ? "breaking" : "warning", b.additionalProperties === false ? "was removed, and unknown fields are refused" : "was removed, so sending it has no effect", at(k)); } else if (!resolve(c.before, pa[k]).writeOnly) add("breaking", "was removed", at(k));
      continue;
    }
    if (request && need(b, k) && !need(a, k) && !resolve(c.after, pb[k]).readOnly) add("breaking", "became required", at(k));
    if (!request && need(a, k) && !need(b, k)) add("breaking", "may be missing now", at(k));
    compareSchema(c, pa[k], pb[k], at(k), side, seen);
  }
  for (const k of Object.keys(pb)) if (!(k in pa)) add(request && need(b, k) && !resolve(c.after, pb[k]).readOnly ? "breaking" : "info", request && need(b, k) ? "is new and required" : "is new", at(k));
  if (a.items && b.items) compareSchema(c, a.items, b.items, `${where}[]`, side, seen);
  for (const k of ["oneOf", "anyOf"]) {
    const n = a[k]?.length ?? 0, m = b[k]?.length ?? 0;
    if (n !== m) add(request ? (m && (m < n || !n) ? "breaking" : "info") : m > n ? "warning" : "info", `${k} went from ${n} to ${m} choices`); else for (let i = 0; i < n; i++) compareSchema(c, a[k][i], b[k][i], `${where} (choice ${i + 1})`, side, seen);
  }
}
/** Joins allOf parts into one schema. @param {Json} doc @param {Json} raw @param {number} [depth] @returns {Json} */
function merge(doc, raw, depth = 0) {
  const s = resolve(doc, raw);
  if (!s.allOf || depth > 20) return s;
  return [...s.allOf.map((/** @type {Json} */ x) => merge(doc, x, depth + 1)), { ...s, allOf: undefined }].reduce((o, x) => ({ ...o, ...Object.fromEntries(Object.entries(x).filter(([, v]) => v !== undefined)), properties: { ...o.properties, ...x.properties }, required: [...(o.required ?? []), ...(x.required ?? [])] }), {});
}
