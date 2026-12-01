/**
 * copy-ffmpeg.js
 * ------------------------------------------------------------------
 * Copia os arquivos do FFmpeg.wasm instalados pelo npm (node_modules)
 * para a pasta pública "public/vendor", de onde o navegador os carrega.
 *
 * Roda automaticamente depois de "npm install" (script "postinstall")
 * e também pode ser executado manualmente com: npm run setup
 * ------------------------------------------------------------------
 */
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const NODE_MODULES = path.join(ROOT, "node_modules");
const VENDOR = path.join(ROOT, "public", "vendor");

/** Cada item: pasta de origem (no node_modules) -> pasta de destino (em public/vendor) */
const COPIES = [
  {
    name: "@ffmpeg/ffmpeg (API JavaScript + worker)",
    from: path.join(NODE_MODULES, "@ffmpeg", "ffmpeg", "dist", "esm"),
    to: path.join(VENDOR, "ffmpeg"),
  },
  {
    name: "@ffmpeg/core (núcleo WebAssembly)",
    from: path.join(NODE_MODULES, "@ffmpeg", "core", "dist", "esm"),
    to: path.join(VENDOR, "core"),
  },
];

/** Copia uma pasta recursivamente. */
function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

let ok = true;
for (const item of COPIES) {
  if (!fs.existsSync(item.from)) {
    console.error(`✖ Não encontrado: ${item.name}\n  (${item.from})`);
    ok = false;
    continue;
  }
  copyDir(item.from, item.to);
  console.log(`✔ Copiado: ${item.name} -> ${path.relative(ROOT, item.to)}`);
}

if (!ok) {
  console.error("\nExecute 'npm install' antes deste script.");
  process.exit(1);
}
console.log("\nFFmpeg.wasm pronto. Inicie com: npm start");
