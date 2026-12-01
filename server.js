/**
 * server.js
 * ------------------------------------------------------------------
 * Servidor estático local, sem dependências externas.
 *
 * Por que um servidor? O FFmpeg.wasm usa Web Workers e módulos ES,
 * que os navegadores bloqueiam quando a página é aberta direto pelo
 * arquivo (file://). Este servidor apenas entrega os arquivos da
 * pasta "public" — nenhum áudio é enviado para ele; toda a conversão
 * acontece no navegador do usuário.
 *
 * Uso:  npm start            (porta padrão 5173)
 *       PORT=8080 npm start  (porta personalizada)
 * ------------------------------------------------------------------
 */
const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = Number(process.env.PORT) || 5173;
const PUBLIC_DIR = path.join(__dirname, "public");

/** Tipos MIME necessários (o .wasm PRECISA ser application/wasm). */
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".wasm": "application/wasm",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".webmanifest": "application/manifest+json",
};

const server = http.createServer((req, res) => {
  // Remove query string e decodifica a URL
  let urlPath;
  try {
    urlPath = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  } catch {
    res.writeHead(400).end("Requisição inválida");
    return;
  }
  if (urlPath.endsWith("/")) urlPath += "index.html";

  // Impede acesso a arquivos fora de /public (path traversal)
  const filePath = path.normalize(path.join(PUBLIC_DIR, urlPath));
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403).end("Acesso negado");
    return;
  }

  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Arquivo não encontrado");
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      "Content-Type": MIME[ext] || "application/octet-stream",
      "Content-Length": stat.size,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": ext === ".wasm" ? "public, max-age=86400" : "no-cache",
    });
    fs.createReadStream(filePath).pipe(res);
  });
});

server.listen(PORT, () => {
  const vendorOk = fs.existsSync(path.join(PUBLIC_DIR, "vendor", "core", "ffmpeg-core.wasm"));
  console.log("\n  🎵 Conversor de Áudio para MP3");
  console.log(`  ➜ Abra no navegador: http://localhost:${PORT}\n`);
  if (!vendorOk) {
    console.warn("  ⚠ FFmpeg.wasm não encontrado em public/vendor.");
    console.warn("    Rode 'npm install' (ou 'npm run setup') e reinicie.\n");
  }
});
