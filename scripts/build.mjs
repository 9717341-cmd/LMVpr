// Збірка:
//   1) maps/*.txt  -> src/levels.generated.ts (вбудовані рівні — це ті самі текстові файли)
//   2) tsc         -> build/js/*.js (ES-модулі; їх вантажить index.html під час розробки)
//   3) склеюємо модулі в один <script> -> dist/index.html (один файл: GitHub Pages, itch.io, просто відкрити)
import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync } from "node:fs";
import { execSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

// 1. рівні
const mapFiles = readdirSync(join(root, "maps")).filter((f) => /^e\d+m\d+\.txt$/.test(f)).sort();
const levels = mapFiles.map((file) => ({ file, text: readFileSync(join(root, "maps", file), "utf8") }));
writeFileSync(
  join(root, "src", "levels.generated.ts"),
  "// Згенеровано scripts/build.mjs з maps/*.txt — не редагуйте вручну.\n" +
  `export const BUILTIN_LEVELS: ReadonlyArray<{ file: string; text: string }> = ${JSON.stringify(levels, null, 2)};\n`,
);

// 2. TypeScript
const localTsc = join(root, "node_modules", ".bin", "tsc");
execSync(existsSync(localTsc) ? `"${localTsc}" -p .` : "tsc -p .", { cwd: root, stdio: "inherit" });

// 3. один файл. Порядок — за залежностями модулів.
const order = ["settings", "map", "raycaster", "player", "sprites", "textures", "renderer",
  "minimap", "input", "audio", "levels.generated", "main"];
let bundle = "";
for (const name of order) {
  let js = readFileSync(join(root, "build", "js", `${name}.js`), "utf8");
  js = js.replace(/^import\s[^;]*;\s*$/gm, "");          // імпорти не потрібні: усе в одній області видимості
  js = js.replace(/^export\s+(?=(const|let|function|class|async)\b)/gm, "");
  js = js.replace(/^export\s*\{\s*\};?\s*$/gm, "");
  if (/^\s*(import|export)\s/m.test(js)) throw new Error(`Не вдалося прибрати import/export з ${name}.js`);
  bundle += `// ---- ${name}.ts ----\n${js}\n`;
}
const html = readFileSync(join(root, "index.html"), "utf8");
const tag = '<script type="module" src="build/js/main.js"></script>';
if (!html.includes(tag)) throw new Error("index.html: не знайдено тег скрипта");
mkdirSync(join(root, "dist"), { recursive: true });
writeFileSync(join(root, "dist", "index.html"),
  html.replace(tag, () => `<script>\n"use strict";\n(() => {\n${bundle}\n})();\n</script>`));
console.log(`dist/index.html готовий: ${levels.length} рівні(в), ${(bundle.length / 1024).toFixed(0)} КБ коду`);
