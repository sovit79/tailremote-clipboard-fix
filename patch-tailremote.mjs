#!/usr/bin/env node
// TailRemote clipboard patch v4 (for current app.js, verified 2026-12-29 against installed build)
// - Patch 1: clipboard-rich messages were swallowed (returned without fetching plain text).
//   Fix: also trigger the same GET /api/clipboard fetch path used for clipboard-text with fetch:true.
// - Addon: always-available Clipboard toolbar button + modal (Alt+Shift+C):
//     PC -> here (GET /api/clipboard, copy to local clipboard) and here -> PC (POST /api/clipboard),
//     plus opt-in tab-focus auto-sync (OFF by default).
// Safe & reversible: creates app.js.orig.bak on first apply, validates JS syntax before writing.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const DEFAULT_TARGET = "C:\\Program Files\\TailRemote\\Web\\app.js";
const BACKUP_SUFFIX = ".orig.bak";
const PATCH_VERSION = 4;
const START_MARKER = "/* === TAILREMOTE_CLIPBOARD_PATCH_START === */";
const END_MARKER = "/* === TAILREMOTE_CLIPBOARD_PATCH_END === */";

const CODE_PATCHES = [
  {
    name: "Patch 1 (clipboard-rich: fetch plain text via G(t) instead of swallowing the message)",
    target: 'if("clipboard-rich"===e.type)return void N({clearEchoes:!0});',
    replacement:
      'if("clipboard-rich"===e.type){N({clearEchoes:!0});void G(t);return}',
  },
];

const PATCH_ADDON = `
${START_MARKER}
/* PATCH_VERSION=${PATCH_VERSION} */
;(() => {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  if (window.__trClipboardPatchLoaded) return;
  window.__trClipboardPatchLoaded = true;

  const AUTO_SYNC_KEY = "tailremote.clipboardPatch.autoSync";
  const MAX_LOGS = 20;
  window.__trClipLogs = window.__trClipLogs || [];
  let lastSyncedText = "";
  let lastLocalText = null;
  let modalEl = null, textareaEl = null, statusEl = null, autoToggleEl = null, diagEl = null;

  function renderLogs() {
    if (!diagEl) return;
    diagEl.textContent = window.__trClipLogs.length ? window.__trClipLogs.join("\\n") : "(아직 기록이 없습니다)";
  }
  window.__trClipLog = function (msg) {
    try {
      const ts = new Date().toTimeString().slice(0, 8);
      window.__trClipLogs.push("[" + ts + "] " + String(msg));
      if (window.__trClipLogs.length > MAX_LOGS) window.__trClipLogs.splice(0, window.__trClipLogs.length - MAX_LOGS);
      renderLogs();
    } catch {}
  };

  if (typeof window.fetch === "function" && !window.__trClipFetchWrapped) {
    window.__trClipFetchWrapped = true;
    const origFetch = window.fetch.bind(window);
    window.fetch = async function (input, init) {
      const urlStr = typeof input === "string" ? input : input?.url || "";
      const isClip = urlStr.includes("/api/clipboard");
      const method = (init?.method || (typeof input !== "string" && input?.method) || "GET").toUpperCase();
      try {
        const res = await origFetch(input, init);
        if (isClip) window.__trClipLog?.(method + " /api/clipboard -> HTTP " + res.status);
        return res;
      } catch (err) {
        if (isClip) window.__trClipLog?.(method + " /api/clipboard -> ERROR " + (err?.message || err));
        throw err;
      }
    };
  }

  function isAutoSyncEnabled() { try { return localStorage.getItem(AUTO_SYNC_KEY) === "1"; } catch { return false; } }
  function setAutoSyncEnabled(v) { try { localStorage.setItem(AUTO_SYNC_KEY, v ? "1" : "0"); } catch {} }

  function fallbackCopyText(text) {
    try {
      const ta = document.createElement("textarea");
      ta.value = text; ta.setAttribute("readonly", "");
      ta.style.cssText = "position:fixed;left:-9999px;top:0;width:1px;height:1px;opacity:0;pointer-events:none;font-size:16px;";
      document.body.appendChild(ta);
      ta.focus({ preventScroll: true }); ta.select(); ta.setSelectionRange(0, text.length);
      const ok = !!document.execCommand("copy");
      ta.value = ""; ta.remove(); return ok;
    } catch { return false; }
  }
  async function writeLocalClipboard(text) {
    if (navigator.clipboard?.writeText) { try { await navigator.clipboard.writeText(text); return true; } catch {} }
    return fallbackCopyText(text);
  }
  async function pullFromHost(copyToLocal = true) {
    const res = await fetch("/api/clipboard", { method: "GET", cache: "no-store" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const data = await res.json();
    const text = typeof data?.text === "string" ? data.text : "";
    if (!text) return { text: "", copied: false };
    lastSyncedText = text;
    const copied = copyToLocal ? await writeLocalClipboard(text) : false;
    return { text, copied };
  }
  async function pushToHost(text) {
    const res = await fetch("/api/clipboard", {
      method: "POST", cache: "no-store",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text })
    });
    if (!res.ok) throw new Error("HTTP " + res.status);
    lastSyncedText = text; lastLocalText = text; return true;
  }
  function setStatus(msg, isError = false) {
    if (!statusEl) return;
    statusEl.textContent = msg;
    statusEl.style.color = isError ? "#f87171" : "#34d399";
  }
  function closeModal() {
    if (!modalEl) return;
    modalEl.hidden = true;
    const stage = document.getElementById("stage");
    if (stage?.focus) stage.focus({ preventScroll: true });
  }
  function ensureModal() {
    if (modalEl) return modalEl;
    const style = document.createElement("style");
    style.textContent = [
      "#trClipModal[hidden]{display:none!important}",
      "#trClipModal{position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.58);display:flex;align-items:center;justify-content:center;padding:16px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif}",
      "#trClipCard{width:min(560px,100%);background:#14171f;color:#f4f4f5;border:1px solid rgba(255,255,255,.14);border-radius:14px;padding:16px;box-shadow:0 20px 60px rgba(0,0,0,.55)}",
      "#trClipHeader{display:flex;align-items:center;justify-content:space-between;margin-bottom:10px}",
      "#trClipHeader strong{font-size:15px}",
      "#trClipClose{background:transparent;border:none;color:#a1a1aa;font-size:20px;cursor:pointer;padding:2px 6px;border-radius:6px}",
      "#trClipClose:hover{background:rgba(255,255,255,.08);color:#fff}",
      "#trClipTextarea{width:100%;min-height:140px;box-sizing:border-box;background:#0b0d12;color:#f4f4f5;border:1px solid rgba(255,255,255,.16);border-radius:10px;padding:10px 12px;font-size:13px;line-height:1.45;resize:vertical}",
      "#trClipActions{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}",
      ".trClipBtn{flex:1 1 160px;padding:9px 12px;border-radius:9px;border:1px solid rgba(255,255,255,.16);background:#2563eb;color:#fff;font-size:13px;font-weight:600;cursor:pointer}",
      ".trClipBtn.secondary{background:#27272a;color:#f4f4f5}",
      ".trClipBtn:hover{filter:brightness(1.1)}",
      "#trClipFooter{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:10px;font-size:12px;color:#a1a1aa}",
      "#trClipFooter label{display:flex;align-items:center;gap:6px;cursor:pointer}",
      "#trClipStatus{font-size:12px;min-height:16px;text-align:right}",
      "#trClipDiagWrap{margin-top:10px;border-top:1px solid rgba(255,255,255,.1);padding-top:8px;font-size:12px;color:#a1a1aa}",
      "#trClipDiagWrap summary{cursor:pointer;user-select:none}",
      "#trClipDiag{margin:6px 0 0;padding:8px;max-height:140px;overflow:auto;background:#0b0d12;color:#cbd5e1;border-radius:8px;border:1px solid rgba(255,255,255,.1);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11px;white-space:pre-wrap;word-break:break-word}",
      "#trClipButton{cursor:pointer}",
    ].join("\\n");
    document.head.appendChild(style);
    modalEl = document.createElement("div");
    modalEl.id = "trClipModal"; modalEl.hidden = true;
    modalEl.innerHTML =
      '<div id="trClipCard" role="dialog" aria-modal="true" aria-label="Clipboard Sync">' +
        '<div id="trClipHeader"><strong>📋 Clipboard Sync (TailRemote Patch v4)</strong>' +
        '<button type="button" id="trClipClose" aria-label="Close">×</button></div>' +
        '<textarea id="trClipTextarea" placeholder="PC에서 복사한 글이 여기에 표시됩니다. 여기에 붙여넣어 [PC로 보내기]를 눌러도 됩니다."></textarea>' +
        '<div id="trClipActions">' +
          '<button type="button" id="trClipPull" class="trClipBtn">⬇️ PC → 여기로 가져오기</button>' +
          '<button type="button" id="trClipPush" class="trClipBtn secondary">⬆️ 여기 → PC로 보내기</button>' +
        '</div>' +
        '<div id="trClipFooter"><label><input type="checkbox" id="trClipAuto" /> 탭 전환 시 자동 동기화 (기본 OFF)</label>' +
        '<span id="trClipStatus"></span></div>' +
        '<details id="trClipDiagWrap"><summary>🔍 진단 로그 (/api/clipboard 추적)</summary>' +
        '<pre id="trClipDiag"></pre>' +
        '<button type="button" id="trClipCopyDiag" class="trClipBtn secondary" style="margin-top:6px;padding:6px 10px;font-size:12px;">📋 로그 복사</button></details>' +
      '</div>';
    document.body.appendChild(modalEl);
    textareaEl = modalEl.querySelector("#trClipTextarea");
    statusEl = modalEl.querySelector("#trClipStatus");
    autoToggleEl = modalEl.querySelector("#trClipAuto");
    diagEl = modalEl.querySelector("#trClipDiag");
    autoToggleEl.checked = isAutoSyncEnabled();
    renderLogs();
    modalEl.querySelector("#trClipClose").addEventListener("click", closeModal);
    modalEl.addEventListener("click", (ev) => { if (ev.target === modalEl) closeModal(); });
    autoToggleEl.addEventListener("change", () => setAutoSyncEnabled(autoToggleEl.checked));
    modalEl.querySelector("#trClipPull").addEventListener("click", async () => {
      try {
        setStatus("가져오는 중…");
        const { text, copied } = await pullFromHost(true);
        if (!text) { setStatus("PC 클립보드가 비어 있습니다.", true); return; }
        if (textareaEl) textareaEl.value = text;
        setStatus(copied ? "✅ 가져와서 이 기기에 복사됨" : "표시만 됨 (자동 복사 실패 — Ctrl+C로 복사)", !copied);
      } catch (e) { setStatus("실패: " + (e?.message || e), true); }
    });
    modalEl.querySelector("#trClipPush").addEventListener("click", async () => {
      try {
        let text = textareaEl?.value || "";
        if (!text && navigator.clipboard?.readText) { try { text = await navigator.clipboard.readText(); } catch {} }
        if (!text) { setStatus("보낼 글이 없습니다. 먼저 붙여넣으세요.", true); return; }
        await pushToHost(text);
        setStatus("✅ PC로 전송됨 — PC에서 Ctrl+V 하세요");
      } catch (e) { setStatus("실패: " + (e?.message || e), true); }
    });
    modalEl.querySelector("#trClipCopyDiag").addEventListener("click", async () => {
      const txt = window.__trClipLogs.join("\\n") || "(로그 없음)";
      const ok = await writeLocalClipboard(txt);
      setStatus(ok ? "로그 복사됨" : "로그 복사 실패", !ok);
    });
    return modalEl;
  }
  function toggleModal() {
    ensureModal();
    if (modalEl.hidden) {
      modalEl.hidden = false;
      setTimeout(() => { try { textareaEl?.focus({ preventScroll: true }); } catch {} }, 30);
    } else closeModal();
  }
  function injectToolbarButton() {
    if (document.getElementById("trClipButton")) return true;
    const toolbar = document.getElementById("toolbar");
    if (!toolbar || toolbar.tagName !== "NAV") return false;
    const btn = document.createElement("button");
    btn.type = "button"; btn.id = "trClipButton";
    btn.className = "iconOnly"; btn.title = "Clipboard (Alt+Shift+C)";
    btn.setAttribute("aria-label", "Clipboard");
    btn.innerHTML = '<span aria-hidden="true">📋</span><span class="btnLabel">Clipboard</span>';
    btn.addEventListener("click", (ev) => { ev.preventDefault(); ev.stopPropagation(); toggleModal(); });
    toolbar.appendChild(btn);
    return true;
  }
  async function recordBaselineOnBlur() {
    if (!isAutoSyncEnabled()) return;
    try {
      if (navigator.clipboard?.readText) lastLocalText = await navigator.clipboard.readText();
    } catch {}
  }
  async function autoSyncOnFocus() {
    if (!isAutoSyncEnabled()) return;
    try {
      if (!navigator.clipboard?.readText) return;
      const text = await navigator.clipboard.readText();
      if (!text || text === lastLocalText || text === lastSyncedText) return;
      lastLocalText = text;
      await pushToHost(text);
      window.__trClipLog?.("auto-sync PUSH len=" + text.length);
    } catch (e) {
      window.__trClipLog?.("auto-sync skipped: " + (e?.message || e));
    }
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) void recordBaselineOnBlur(); else void autoSyncOnFocus();
  });
  window.addEventListener("keydown", (ev) => {
    if (ev.altKey && ev.shiftKey && ev.code === "KeyC") { ev.preventDefault(); toggleModal(); }
  });
  if (!injectToolbarButton()) {
    const observer = new MutationObserver(() => { if (injectToolbarButton()) observer.disconnect(); });
    observer.observe(document.documentElement, { childList: true, subtree: true });
    window.addEventListener("DOMContentLoaded", () => { if (injectToolbarButton()) observer.disconnect(); });
  }
})();
${END_MARKER}
`;

function parseArgs(argv) {
  let mode = "check";
  let target = DEFAULT_TARGET;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--check") mode = "check";
    else if (arg === "--apply") mode = "apply";
    else if (arg === "--restore") mode = "restore";
    else if (arg === "--target" && i + 1 < argv.length) target = argv[++i];
    else if (arg.startsWith("--target=")) target = arg.slice("--target=".length);
    else if (arg === "--help" || arg === "-h") mode = "help";
  }
  return { mode, target: path.resolve(target) };
}
function countOccurrences(haystack, needle) {
  let count = 0, pos = 0;
  while ((pos = haystack.indexOf(needle, pos)) !== -1) { count++; pos += needle.length; }
  return count;
}
function getInstalledPatchVersion(source) {
  const m = source.match(/\/\* PATCH_VERSION=(\d+) \*\//);
  return m ? Number(m[1]) : 1;
}
function validateJsSyntax(source) {
  const tmpFile = path.join(os.tmpdir(), `tailremote_check_${process.pid}_${Date.now()}.mjs`);
  fs.writeFileSync(tmpFile, source, "utf8");
  try {
    const res = spawnSync(process.execPath, ["--check", tmpFile], { encoding: "utf8" });
    if (res.status !== 0) throw new Error(`Syntax check failed:\n${res.stderr || res.stdout}`);
  } finally { try { fs.unlinkSync(tmpFile); } catch {} }
}
function applyPatches(source) {
  let out = source;
  for (const patch of CODE_PATCHES) {
    const count = countOccurrences(out, patch.target);
    if (count !== 1) throw new Error(`${patch.name} expected 1 match, found ${count}.`);
    out = out.replace(patch.target, patch.replacement);
  }
  if (!out.endsWith("\n")) out += "\n";
  out += PATCH_ADDON;
  return out;
}
function handleWriteError(err, target) {
  if (err && (err.code === "EACCES" || err.code === "EPERM")) {
    console.error(`[권한 필요] '${target}' 쓰기 권한이 없습니다.\n관리자 권한 PowerShell을 열어 apply-patch.ps1 (또는 restore-patch.ps1)를 실행하세요.`);
    process.exit(1);
  }
  throw err;
}
function main() {
  const { mode, target } = parseArgs(process.argv.slice(2));
  const backupPath = `${target}${BACKUP_SUFFIX}`;
  if (mode === "help") {
    console.log("Usage: node patch-tailremote.mjs [--check | --apply | --restore] [--target <path-to-app.js>]");
    return;
  }
  if (!fs.existsSync(target)) { console.error(`Error: target file not found: ${target}`); process.exit(1); }
  if (mode === "restore") {
    if (!fs.existsSync(backupPath)) { console.error(`Error: backup file not found: ${backupPath}`); process.exit(1); }
    try {
      fs.writeFileSync(target, fs.readFileSync(backupPath));
      console.log(`Restored original file from: ${backupPath}`);
      return;
    } catch (err) { handleWriteError(err, target); }
  }
  const current = fs.readFileSync(target, "utf8");
  const isAlreadyPatched = current.includes(START_MARKER) && current.includes(END_MARKER);
  if (mode === "check") {
    const hasBackup = fs.existsSync(backupPath);
    if (isAlreadyPatched) {
      const installedVer = getInstalledPatchVersion(current);
      console.log(installedVer < PATCH_VERSION
        ? `Status: UPDATE AVAILABLE (installed v${installedVer} -> v${PATCH_VERSION})`
        : `Status: ALREADY PATCHED (v${installedVer})`);
      console.log(`Target: ${target}`);
      console.log(`Backup: ${hasBackup ? backupPath : "(none)"}`);
      return;
    }
    console.log(`Target: ${target}`);
    console.log(`Backup: ${hasBackup ? backupPath : "(none)"}`);
    let ok = true;
    for (const patch of CODE_PATCHES) {
      const count = countOccurrences(current, patch.target);
      console.log(`${patch.name}: ${count} match(es)`);
      if (count !== 1) ok = false;
    }
    console.log(`Addon (Clipboard toolbar modal v${PATCH_VERSION} + diagnostics + opt-in auto-sync): ready to append`);
    if (!ok) { console.error("Status: INCOMPATIBLE (unexpected target signature count)"); process.exit(1); }
    console.log("Status: READY TO PATCH");
    return;
  }
  if (isAlreadyPatched) {
    if (fs.existsSync(backupPath)) {
      const base = fs.readFileSync(backupPath, "utf8");
      // Backup must be the pristine (unpatched, signature-matching) file.
      if (base.includes(START_MARKER)) {
        console.log("Already patched and backup is also patched; restore original before upgrading.");
        return;
      }
      const updated = applyPatches(base);
      validateJsSyntax(updated);
      try {
        fs.writeFileSync(target, updated, "utf8");
        console.log(`Updated patch cleanly to v${PATCH_VERSION} from backup: ${target}`);
        console.log("Hard-refresh (Ctrl+Shift+R / Cmd+Shift+R) your TailRemote browser tab to load v4.");
      } catch (err) { handleWriteError(err, target); }
      return;
    }
    console.log(`Already patched without backup (${target}). Restore original before upgrading.`);
    return;
  }
  const patched = applyPatches(current);
  validateJsSyntax(patched);
  try {
    // Always refresh the backup to the current pristine file (a stale backup from an
    // older TailRemote build would restore the wrong version). Keep the old one aside.
    if (fs.existsSync(backupPath)) {
      const stale = fs.readFileSync(backupPath, "utf8");
      if (stale !== current) {
        const aside = `${backupPath}.stale-${Date.now()}`;
        fs.copyFileSync(backupPath, aside);
        console.log(`Previous backup differs from current file; kept aside: ${aside}`);
      }
    }
    fs.writeFileSync(backupPath, current, "utf8");
    console.log(`Created backup: ${backupPath}`);
    fs.writeFileSync(target, patched, "utf8");
    console.log(`Patched successfully (v${PATCH_VERSION}): ${target}`);
    console.log("Hard-refresh (Ctrl+Shift+R / Cmd+Shift+R) your TailRemote browser tab to load the fix.");
  } catch (err) { handleWriteError(err, target); }
}
main();
