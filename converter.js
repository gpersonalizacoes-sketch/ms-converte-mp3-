/**
 * converter.js
 * ------------------------------------------------------------------
 * Camada de conversão: encapsula o FFmpeg.wasm.
 *
 * - Carrega o FFmpeg sob demanda (só quando o usuário converte).
 * - Converte qualquer áudio suportado para MP3 com o codificador LAME.
 * - Reporta progresso (0 a 1) e traduz erros do FFmpeg em mensagens
 *   claras em português.
 *
 * Os arquivos do FFmpeg ficam em /vendor (copiados do node_modules pelo
 * script scripts/copy-ffmpeg.js durante o "npm install").
 * ------------------------------------------------------------------
 */
import { getExtension, parseTimestamp } from "./utils.js";

/** Caminhos dos arquivos do FFmpeg.wasm (relativos à página). */
const VENDOR = {
  ffmpeg: new URL("../vendor/ffmpeg/index.js", import.meta.url).href,
  coreJS: new URL("../vendor/core/ffmpeg-core.js", import.meta.url).href,
  coreWasm: new URL("../vendor/core/ffmpeg-core.wasm", import.meta.url).href,
};

/** Erro com mensagem já pronta para o usuário. */
export class ConversionError extends Error {
  constructor(userMessage, details = "") {
    super(userMessage);
    this.name = "ConversionError";
    this.details = details;
  }
}

export class AudioConverter {
  constructor() {
    this.ffmpeg = null;        // instância do FFmpeg
    this.loadingPromise = null; // evita carregar duas vezes
    this.logBuffer = [];       // últimas linhas de log (para diagnosticar erros)
    this.logListener = null;   // callback do log da conversão atual
    this.cancelled = false;
  }

  get isLoaded() {
    return Boolean(this.ffmpeg?.loaded);
  }

  /**
   * Carrega o FFmpeg.wasm (≈31 MB, baixado uma vez e depois servido do cache).
   */
  async load() {
    if (this.isLoaded) return;
    if (this.loadingPromise) return this.loadingPromise;

    this.loadingPromise = (async () => {
      let FFmpeg;
      try {
        ({ FFmpeg } = await import(VENDOR.ffmpeg));
      } catch (err) {
        throw new ConversionError(
          "Não foi possível carregar o FFmpeg. Execute \"npm install\" na pasta do projeto e reinicie com \"npm start\".",
          String(err)
        );
      }

      const ffmpeg = new FFmpeg();
      // Todas as mensagens do FFmpeg passam por aqui
      ffmpeg.on("log", ({ message }) => {
        this.logBuffer.push(message);
        if (this.logBuffer.length > 200) this.logBuffer.shift();
        this.logListener?.(message);
      });

      try {
        await ffmpeg.load({ coreURL: VENDOR.coreJS, wasmURL: VENDOR.coreWasm });
      } catch (err) {
        throw new ConversionError(
          "Falha ao iniciar o motor de conversão (WebAssembly). Use um navegador atualizado (Chrome, Edge, Firefox ou Safari) e verifique se os arquivos em public/vendor existem.",
          String(err)
        );
      }
      this.ffmpeg = ffmpeg;
    })();

    try {
      await this.loadingPromise;
    } finally {
      this.loadingPromise = null;
    }
  }

  /**
   * Converte um arquivo para MP3.
   * @param {File} file            Arquivo de áudio original
   * @param {object} options
   * @param {number} options.bitrate     Taxa em kbps (128, 192, 256, 320)
   * @param {(p:number)=>void} options.onProgress  Progresso de 0 a 1
   * @returns {Promise<Blob>} MP3 resultante
   */
  async convert(file, { bitrate = 320, onProgress = () => {} } = {}) {
    await this.load();
    const ffmpeg = this.ffmpeg;
    this.cancelled = false;

    // Nomes internos simples (evita problemas com acentos/espaços no sistema
    // de arquivos virtual do FFmpeg). O nome original é usado no download.
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    const ext = getExtension(file.name) || "bin";
    const inputName = `in_${id}.${ext}`;
    const outputName = `out_${id}.mp3`;

    // Progresso calculado a partir do log ("Duration:" e "time="), que é mais
    // confiável para áudio do que o evento de progresso nativo.
    let duration = 0;
    this.logBuffer = [];
    this.logListener = (msg) => {
      if (!duration && msg.includes("Duration:")) {
        duration = parseTimestamp(msg.split("Duration:")[1]) || 0;
      }
      if (duration && msg.includes("time=")) {
        const t = parseTimestamp(msg.split("time=")[1]);
        if (t !== null) onProgress(Math.min(t / duration, 0.99));
      }
    };

    try {
      // 1) Grava o arquivo no sistema de arquivos virtual do FFmpeg
      const data = new Uint8Array(await file.arrayBuffer());
      await ffmpeg.writeFile(inputName, data);

      // 2) Executa a conversão
      const args = [
        "-hide_banner",
        "-i", inputName,
        "-map", "0:a:0",          // primeira faixa de áudio (ignora capas/vídeo)
        "-map_metadata", "0",     // mantém título, artista, álbum…
        "-c:a", "libmp3lame",     // codificador LAME
        "-b:a", `${bitrate}k`,    // taxa escolhida (CBR)
        "-compression_level", "0",// algoritmo mais preciso do LAME (melhor qualidade)
        "-id3v2_version", "3",    // tags compatíveis com a maioria dos players
        "-write_xing", "1",       // cabeçalho que melhora a exibição da duração
        "-y", outputName,
      ];
      const exitCode = await ffmpeg.exec(args);

      if (this.cancelled) throw new ConversionError("Conversão cancelada.");
      if (exitCode !== 0) throw this.#explainFailure(exitCode);

      // 3) Lê o MP3 gerado
      const output = await ffmpeg.readFile(outputName);
      if (!output || output.length < 512) {
        throw new ConversionError("O arquivo não contém áudio que possa ser convertido.");
      }
      onProgress(1);
      return new Blob([output],{ type: "audio/mpeg" });
    } catch (err) {
      if (this.cancelled) throw new ConversionError("Conversão cancelada.");
      if (err instanceof ConversionError) throw err;
      throw new ConversionError("Erro inesperado durante a conversão.", String(err));
    } finally {
      this.logListener = null;
      // 4) Libera a memória do sistema de arquivos virtual
      if (this.ffmpeg && !this.cancelled) {
        await this.ffmpeg.deleteFile(inputName).catch(() => {});
        await this.ffmpeg.deleteFile(outputName).catch(() => {});
      }
    }
  }

  /**
   * Interrompe a conversão em andamento. O FFmpeg é encerrado e será
   * recarregado automaticamente na próxima conversão.
   */
  cancel() {
    this.cancelled = true;
    if (!this.ffmpeg) return; // ainda carregando: app.js verifica a flag
    try { this.ffmpeg.terminate(); } catch { /* já encerrado */ }
    this.ffmpeg = null;
  }

  /** Traduz o log do FFmpeg em uma mensagem amigável. */
  #explainFailure(exitCode) {
    const log = this.logBuffer.join("\n");
    const details = `código ${exitCode}\n${this.logBuffer.slice(-15).join("\n")}`;

    if (/Invalid data found|could not find codec parameters|moov atom not found|Error opening input|End of file/i.test(log)) {
      return new ConversionError("Arquivo inválido ou corrompido — não foi possível ler o áudio.", details);
    }
    if (/matches no streams|does not contain any stream|Output file .* does not contain/i.test(log)) {
      return new ConversionError("Este arquivo não possui nenhuma faixa de áudio.", details);
    }
    if (/Decoder .* not found|Unsupported codec|no decoder/i.test(log)) {
      return new ConversionError("O codec de áudio deste arquivo não é suportado.", details);
    }
    if (/memory|OOM|Cannot enlarge memory/i.test(log)) {
      return new ConversionError("Memória insuficiente no navegador para este arquivo. Tente um arquivo menor.", details);
    }
    return new ConversionError("Não foi possível converter este arquivo.", details);
  }
}
