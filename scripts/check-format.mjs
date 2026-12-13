// ponytail: no prettier/eslint dependency in this repo, so format/lint use
// only Node + the existing TypeScript compiler. This checks the style the
// codebase already follows: LF endings, no trailing whitespace, no tab
// indentation, final newline; plus JSON validity and public/sw.js syntax.
// `node scripts/check-format.mjs --write` fixes the whitespace rules.
// Swap for prettier/eslint if they are ever added as devDependencies.
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Script } from "node:vm";

const write = process.argv.includes("--write");
const SKIP = new Set(["node_modules", "build", ".react-router", ".git", "generated"]);
const EXT = /\.(ts|tsx|css|mjs|js|json)$/;

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else if (EXT.test(name)) out.push(path);
  }
  return out;
}

const files = [
  ...walk("app"),
  ...walk("scripts"),
  ...walk("public"),
  ...readdirSync(".").filter((f) => /\.(json|ts)$/.test(f) && statSync(f).isFile()),
].sort();

let problems = 0;
for (const file of files) {
  const raw = readFileSync(file, "utf8");
  if (file.endsWith(".json")) {
    try { JSON.parse(raw); } catch (e) { console.error(`${file}: invalid JSON: ${e.message}`); problems++; }
  }
  if (file === join("public", "sw.js")) {
    try { new Script(raw, { filename: file }); } catch (e) { console.error(`${file}: syntax: ${e.message}`); problems++; }
  }
  const fixed = raw
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/, "").replace(/^\t+/, (t) => "  ".repeat(t.length)))
    .join("\n")
    .replace(/\n*$/, "\n");
  if (fixed !== raw) {
    problems++;
    if (write) { writeFileSync(file, fixed); console.log(`formatted ${file}`); }
    else console.error(`${file}: not formatted (trailing whitespace, tabs, CRLF, or missing final newline)`);
  }
}
if (problems && !write) {
  console.error(`\n${problems} problem(s). Run: pnpm run format`);
  process.exit(1);
}
console.log(write ? "format: done" : `format: ${files.length} files ok`);
