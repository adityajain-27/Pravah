// Verifies every messages/<locale>/<ns>.json exists in all locales with identical flattened key sets.
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "messages");
const LOCALES = ["en", "hi", "as"];

function flatten(obj, prefix = "") {
  return Object.entries(obj).flatMap(([k, v]) =>
    v && typeof v === "object" ? flatten(v, `${prefix}${k}.`) : [`${prefix}${k}`],
  );
}

const namespaces = new Set();
for (const l of LOCALES) {
  const dir = join(root, l);
  if (!existsSync(dir)) continue;
  for (const f of readdirSync(dir)) if (f.endsWith(".json")) namespaces.add(f.slice(0, -5));
}

let problems = 0;
for (const ns of [...namespaces].sort()) {
  const keys = {};
  for (const l of LOCALES) {
    const file = join(root, l, `${ns}.json`);
    if (!existsSync(file)) {
      console.error(`[${ns}] missing file: messages/${l}/${ns}.json`);
      problems++;
      continue;
    }
    try {
      keys[l] = new Set(flatten(JSON.parse(readFileSync(file, "utf8"))));
    } catch (e) {
      console.error(`[${ns}] invalid JSON in ${l}: ${e.message}`);
      problems++;
    }
  }
  const all = new Set(Object.values(keys).flatMap((s) => [...s]));
  for (const l of Object.keys(keys)) {
    const missing = [...all].filter((k) => !keys[l].has(k)).sort();
    for (const k of missing) {
      console.error(`[${ns}] ${l} is missing key: ${k}`);
      problems++;
    }
  }
}

if (problems) {
  console.error(`\ncheck:i18n failed with ${problems} problem(s).`);
  process.exit(1);
}
console.log(`check:i18n ok (${namespaces.size} namespace(s), locales: ${LOCALES.join(", ")})`);
