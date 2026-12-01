/**
 * app.js
 * ------------------------------------------------------------------
 * Controla a interface: seleção/arraste de arquivos, lista, opções de
 * qualidade, fila de conversão, mensagens de status e downloads.
 *
 * A conversão em si fica em converter.js (FFmpeg.wasm).
 * ------------------------------------------------------------------
 */
import { AudioConverter } from "./converter.js";
import { formatBytes, getExtension, toMp3Name, validateFile } from "./utils.js";

/* ---------- Referências aos elementos da página ---------- */
const $ = (sel) => document.querySelector(sel);
const els = {
  dropzone: $("#dropzone"),
  fileInput: $("#fileInput"),
  workspace: $("#workspace"),
  fileList: $("#fileList"),
  fileCount: $("#fileCount"),
  template: $("#fileItemTemplate"),
  statusBar: $("#statusBar"),
  statusText: $("#statusText"),
  convertBtn: $("#convertBtn"),
  cancelBtn: $("#cancelBtn"),
  clearBtn: $("#clearBtn"),
  addMoreBtn: $("#addMoreBtn"),
  downloadAllBtn: $("#downloadAllBtn"),
  bitrateInputs: document.querySelectorAll('input[name="bitrate"]'),
};

/* ---------- Estado da aplicação ---------- */
const converter = new AudioConverter();
/** @type {Array<{id:string,file:File,status:string,blob:Blob|null,url:string|null,el:HTMLElement}>} */
let items = [];
let isBusy = false;
let currentItem = null;

const STATUS_LABEL = {
  pending: "Pronto para converter",
  queued: "Na fila…",
  converting: "Convertendo…",
  done: "Concluído",
  error: "Erro",
  cancelled: "Cancelado",
};

/* ==================================================================
   Mensagens de status
   ================================================================== */
/** @param {"info"|"loading"|"success"|"error"|"warning"} type */
function showStatus(type, message) {
  els.statusBar.hidden = false;
  els.statusBar.dataset.type = type;
  els.statusText.textContent = message;
}
function hideStatus() {
  els.statusBar.hidden = true;
}

/* ==================================================================
   Adição de arquivos
   ================================================================== */
function addFiles(fileList) {
  if (isBusy) return;
  const rejected = [];
  let added = 0;

  for (const file of fileList) {
    const check = validateFile(file);
    if (!check.ok) {
      rejected.push(`${file.name}: ${check.reason}`);
      continue;
    }
    // Ignora arquivos repetidos (mesmo nome, tamanho e data)
    const duplicate = items.some(
      (it) => it.file.name === file.name && it.file.size === file.size && it.file.lastModified === file.lastModified
    );
    if (duplicate) continue;

    const item = { id: crypto.randomUUID?.() ?? String(Date.now() + Math.random()), file, status: "pending", blob: null, url: null, el: null };
    item.el = createItemElement(item);
    els.fileList.appendChild(item.el);
    items.push(item);
    added++;
  }

  if (rejected.length) {
    showStatus("error", `Arquivo(s) não aceito(s) — ${rejected.join(" · ")}. Formatos aceitos: WAV, WMA, AAC, FLAC, OGG, M4A, OPUS, AIFF, AMR e outros.`);
  } else if (added) {
    showStatus("info", `${added} arquivo(s) adicionado(s). Escolha a qualidade e clique em "Converter para MP3".`);
  }
  refreshUI();
}

/** Cria o elemento <li> de um arquivo a partir do <template>. */
function createItemElement(item) {
  const el = els.template.content.firstElementChild.cloneNode(true);
  el.dataset.id = item.id;
  el.querySelector(".file-item__name").textContent = item.file.name;
  el.querySelector(".file-item__name").title = item.file.name;
  el.querySelector(".file-item__ext").textContent = getExtension(item.file.name) || "áudio";
  el.querySelector(".file-item__size").textContent = formatBytes(item.file.size);
  el.querySelector(".file-item__remove").addEventListener("click", () => removeItem(item.id));
  item.el = el; // precisa existir antes de atualizar o status
  setItemStatus(item, "pending");
  return el;
}

function removeItem(id) {
  if (isBusy) return;
  const item = items.find((it) => it.id === id);
  if (!item) return;
  if (item.url) URL.revokeObjectURL(item.url);
  item.el.remove();
  items = items.filter((it) => it.id !== id);
  if (!items.length) hideStatus();
  refreshUI();
}

/* ==================================================================
   Atualização visual de um item
   ================================================================== */
function setItemStatus(item, status, extraText = "") {
  item.status = status;
  item.el.dataset.status = status;
  const label = STATUS_LABEL[status] + (extraText ? ` · ${extraText}` : "");
  item.el.querySelector(".file-item__state").textContent = label;

  if (status === "pending" || status === "queued" || status === "cancelled") setItemProgress(item, 0, false);
  if (status === "done") setItemProgress(item, 1, false);
  if (status !== "converting") item.el.querySelector(".file-item__pct").textContent = "";
}

function setItemProgress(item, fraction, showPct = true) {
  const pct = Math.round(Math.max(0, Math.min(1, fraction)) * 100);
  item.el.querySelector(".progress__bar").style.width = `${pct}%`;
  item.el.querySelector(".progress").setAttribute("aria-valuenow", String(pct));
  item.el.querySelector(".file-item__pct").textContent = showPct ? `${pct}%` : "";
}

function resetItemOutput(item) {
  if (item.url) URL.revokeObjectURL(item.url);
  item.blob = null;
  item.url = null;
  const link = item.el.querySelector(".file-item__download");
  link.hidden = true;
  link.removeAttribute("href");
}

/* ==================================================================
   Estado geral da interface (botões habilitados/visíveis)
   ================================================================== */
function refreshUI() {
  const hasItems = items.length > 0;
  const doneCount = items.filter((it) => it.status === "done").length;
  const toConvert = items.filter((it) => it.status !== "done").length;

  els.workspace.hidden = !hasItems;
  els.dropzone.classList.toggle("is-compact", hasItems);
  els.dropzone.classList.toggle("is-disabled", isBusy);
  els.dropzone.setAttribute("aria-disabled", String(isBusy));
  els.fileCount.textContent = String(items.length);

  els.convertBtn.disabled = isBusy || toConvert === 0;
  els.clearBtn.disabled = isBusy;
  els.addMoreBtn.disabled = isBusy;
  els.cancelBtn.hidden = !isBusy;
  els.downloadAllBtn.hidden = isBusy || doneCount < 2;
  els.bitrateInputs.forEach((input) => (input.disabled = isBusy));
  els.fileList.querySelectorAll(".file-item__remove").forEach((btn) => (btn.disabled = isBusy));
}

function getSelectedBitrate() {
  return Number(document.querySelector('input[name="bitrate"]:checked')?.value || 320);
}

/* ==================================================================
   Conversão (fila sequencial)
   ================================================================== */
async function convertAll() {
  if (isBusy) return;
  const queue = items.filter((it) => it.status !== "done");
  if (!queue.length) return;

  const bitrate = getSelectedBitrate();
  isBusy = true;
  queue.forEach((it) => setItemStatus(it, "queued"));
  refreshUI();

  // 1) Carrega o FFmpeg (apenas na primeira vez ou após cancelar)
  if (!converter.isLoaded) {
    showStatus("loading", "Carregando o motor de conversão (FFmpeg)… Isso acontece só na primeira vez.");
    converter.cancelled = false;
    try {
      await converter.load();
      if (converter.cancelled) throw new Error("Conversão cancelada.");
    } catch (err) {
      console.error(err, err.details);
      showStatus("error", err.message);
      queue.forEach((it) => setItemStatus(it, "pending"));
      isBusy = false;
      refreshUI();
      return;
    }
  }

  // 2) Converte um arquivo de cada vez
  let ok = 0;
  let failed = 0;
  let wasCancelled = false;

  for (let i = 0; i < queue.length; i++) {
    const item = queue[i];
    if (!items.includes(item)) continue; // removido durante a fila
    currentItem = item;
    resetItemOutput(item);
    setItemStatus(item, "converting");
    setItemProgress(item, 0);
    showStatus("loading", `Convertendo ${i + 1} de ${queue.length}: ${item.file.name} (${bitrate} kbps)…`);

    try {
      const blob = await converter.convert(item.file, {
        bitrate,
        onProgress: (p) => setItemProgress(item, p),
      });
      item.blob = blob;
      item.url = URL.createObjectURL(blob);

      const link = item.el.querySelector(".file-item__download");
      link.href = item.url;
      link.download = toMp3Name(item.file.name);
      link.hidden = false;
      setItemStatus(item, "done", `MP3 ${bitrate} kbps · ${formatBytes(blob.size)}`);
      ok++;
    } catch (err) {
      if (converter.cancelled) {
        wasCancelled = true;
        setItemStatus(item, "cancelled");
        queue.slice(i + 1).forEach((it) => it.status === "queued" && setItemStatus(it, "pending"));
        break;
      }
      console.error(`[${item.file.name}]`, err.message, err.details || "");
      setItemStatus(item, "error", err.message);
      failed++;
    }
  }

  currentItem = null;
  isBusy = false;
  refreshUI();

  // 3) Mensagem final
  if (wasCancelled) {
    showStatus("warning", `Conversão cancelada. ${ok} arquivo(s) convertido(s) antes do cancelamento.`);
  } else if (failed && ok) {
    showStatus("warning", `${ok} arquivo(s) convertido(s) e ${failed} com erro. Veja os detalhes na lista.`);
  } else if (failed) {
    showStatus("error", `Não foi possível converter ${failed === 1 ? "o arquivo" : `os ${failed} arquivos`}. Veja o motivo na lista.`);
  } else {
    showStatus("success", `Conversão concluída! ${ok} arquivo(s) MP3 pronto(s) — clique em "Baixar MP3".`);
  }
}

/* ==================================================================
   Ações dos botões
   ================================================================== */
function cancelConversion() {
  if (!isBusy) return;
  showStatus("loading", "Cancelando…");
  converter.cancel();
  if (currentItem) setItemStatus(currentItem, "cancelled");
}

function clearAll() {
  if (isBusy) return;
  items.forEach((it) => it.url && URL.revokeObjectURL(it.url));
  items = [];
  els.fileList.innerHTML = "";
  els.fileInput.value = "";
  hideStatus();
  refreshUI();
  els.dropzone.focus();
}

/** Baixa todos os MP3 prontos, um após o outro. */
async function downloadAll() {
  const ready = items.filter((it) => it.status === "done" && it.url);
  for (const it of ready) {
    it.el.querySelector(".file-item__download").click();
    await new Promise((r) => setTimeout(r, 400)); // evita bloqueio de vários downloads
  }
}

/** Ao mudar a qualidade, arquivos já convertidos podem ser refeitos. */
function onBitrateChange() {
  const done = items.filter((it) => it.status === "done");
  if (!done.length) return;
  done.forEach((it) => {
    resetItemOutput(it);
    setItemStatus(it, "pending");
  });
  showStatus("info", `Qualidade alterada para ${getSelectedBitrate()} kbps. Clique em "Converter para MP3" para gerar os arquivos novamente.`);
  refreshUI();
}

/* ==================================================================
   Eventos
   ================================================================== */
function openFilePicker() {
  if (!isBusy) els.fileInput.click();
}

els.dropzone.addEventListener("click", openFilePicker);
els.dropzone.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    openFilePicker();
  }
});
els.addMoreBtn.addEventListener("click", openFilePicker);
els.fileInput.addEventListener("change", () => {
  addFiles(els.fileInput.files);
  els.fileInput.value = ""; // permite selecionar o mesmo arquivo de novo
});

// Arrastar e soltar
["dragenter", "dragover"].forEach((type) =>
  els.dropzone.addEventListener(type, (e) => {
    e.preventDefault();
    if (!isBusy) els.dropzone.classList.add("is-dragover");
  })
);
["dragleave", "dragend"].forEach((type) =>
  els.dropzone.addEventListener(type, (e) => {
    if (!els.dropzone.contains(e.relatedTarget)) els.dropzone.classList.remove("is-dragover");
  })
);
els.dropzone.addEventListener("drop", (e) => {
  e.preventDefault();
  els.dropzone.classList.remove("is-dragover");
  if (e.dataTransfer?.files?.length) addFiles(e.dataTransfer.files);
});
// Impede que o navegador abra o arquivo se ele for solto fora da área
window.addEventListener("dragover", (e) => e.preventDefault());
window.addEventListener("drop", (e) => e.preventDefault());

els.convertBtn.addEventListener("click", convertAll);
els.cancelBtn.addEventListener("click", cancelConversion);
els.clearBtn.addEventListener("click", clearAll);
els.downloadAllBtn.addEventListener("click", downloadAll);
els.bitrateInputs.forEach((input) => input.addEventListener("change", onBitrateChange));

// Avisa antes de sair da página durante uma conversão
window.addEventListener("beforeunload", (e) => {
  if (isBusy) {
    e.preventDefault();
    e.returnValue = "";
  }
});

// Aviso caso a página seja aberta direto do disco (file://)
if (location.protocol === "file:") {
  showStatus("error", 'Abra o conversor pelo servidor local: rode "npm start" e acesse http://localhost:5173.');
}

refreshUI();
