/**
 * utils.js
 * ------------------------------------------------------------------
 * Funções auxiliares puras (sem acesso ao DOM): formatação de tamanho,
 * validação de arquivos e nomes de saída.
 * ------------------------------------------------------------------
 */

/** Tamanho máximo por arquivo. O WebAssembly roda com memória limitada
 *  (~2 GB), e o arquivo de entrada + saída ficam na memória ao mesmo tempo. */
export const MAX_FILE_SIZE = 500 * 1024 * 1024; // 500 MB

/** Extensões aceitas. Contêineres de vídeo também são aceitos:
 *  o conversor extrai somente a faixa de áudio. */
export const SUPPORTED_EXTENSIONS = [
  "wav", "wma", "aac", "flac", "ogg", "oga", "opus", "m4a", "mp3",
  "aif", "aiff", "amr", "ac3", "wv", "ape", "mka", "caf", "au", "mp2",
  "webm", "mp4", "mov", "mkv",
];

/** Converte bytes em texto legível: 1536 -> "1,5 KB". */
export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** i;
  return `${value.toLocaleString("pt-BR", { maximumFractionDigits: i === 0 ? 0 : 1 })} ${units[i]}`;
}

/** Retorna a extensão em minúsculas ("Música.FLAC" -> "flac"). */
export function getExtension(fileName) {
  const idx = fileName.lastIndexOf(".");
  return idx > 0 ? fileName.slice(idx + 1).toLowerCase() : "";
}

/** Nome do arquivo de saída: "Minha música.flac" -> "Minha música.mp3". */
export function toMp3Name(fileName) {
  const idx = fileName.lastIndexOf(".");
  const base = idx > 0 ? fileName.slice(0, idx) : fileName;
  return `${base || "audio"}.mp3`;
}

/**
 * Valida um arquivo antes de colocá-lo na fila.
 * @returns {{ ok: true } | { ok: false, reason: string }}
 */
export function validateFile(file) {
  const ext = getExtension(file.name);
  const isAudioMime = file.type.startsWith("audio/");

  if (!SUPPORTED_EXTENSIONS.includes(ext) && !isAudioMime) {
    return { ok: false, reason: `formato não suportado${ext ? ` (.${ext})` : ""}` };
  }
  if (file.size === 0) {
    return { ok: false, reason: "o arquivo está vazio" };
  }
  if (file.size > MAX_FILE_SIZE) {
    return { ok: false, reason: `excede o limite de ${formatBytes(MAX_FILE_SIZE)}` };
  }
  return { ok: true };
}

/** Converte "HH:MM:SS.cc" (formato do log do FFmpeg) em segundos. */
export function parseTimestamp(text) {
  const m = /(\d+):(\d{2}):(\d{2}(?:\.\d+)?)/.exec(text);
  if (!m) return null;
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
}
