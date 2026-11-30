/* Esegue tutte le prove jsdom del repository (aula e quiz), in ordine.
   Uso:  npm --prefix tests install     (una volta sola, installa jsdom)
         node tests/esegui.mjs          oppure   npm --prefix tests test */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";

const qui = path.dirname(new URL(import.meta.url).pathname);
const require = createRequire(import.meta.url);
try { require.resolve("jsdom"); } catch {
  console.error("Manca jsdom: eseguite prima  npm --prefix tests install");
  process.exit(2);
}
if (!fs.existsSync(path.join(qui, "..", "docs", "aula"))) {
  console.error("Manca docs/aula: rigenerate il sito con  python3 strumenti/costruisci.py");
  process.exit(2);
}

function trova(cartella) {
  const out = [];
  for (const voce of fs.readdirSync(path.join(qui, cartella), { withFileTypes: true })) {
    if (voce.isDirectory()) out.push(...trova(path.join(cartella, voce.name)));
    else if (voce.name.endsWith(".test.js")) out.push(path.join(cartella, voce.name));
  }
  return out;
}
const prove = trova(".").sort();
let fallite = 0;
for (const f of prove) {
  console.log("\n== " + f);
  const r = spawnSync(process.execPath, [path.join(qui, f)], { stdio: "inherit" });
  if (r.status !== 0) fallite++;
}
console.log("\n" + (prove.length - fallite) + "/" + prove.length + " prove superate");
process.exit(fallite ? 1 : 0);
