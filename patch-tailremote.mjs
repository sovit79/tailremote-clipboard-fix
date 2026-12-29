#!/usr/bin/env node
// TailRemote clipboard patch v7 (for current app.js, verified 2026-12-29/30 against installed build)
// - Patch 1: clipboard-rich messages were swallowed (returned without fetching plain text).
//   Fix: also trigger the same GET /api/clipboard fetch path used for clipboard-text with fetch:true.
// - Addon A (v4): always-available Clipboard toolbar button + modal (Alt+Shift+C) for manual pull/push
//   plus diagnostics. Its tab-focus auto-sync is retired (the watcher's autoPush replaces it).
// - Addon B (v5+): clipboard WATCHER - polls GET /api/clipboard (default every 3s).
//   v6 made it FULLY AUTOMATIC both ways (autoPull/autoPush, both ON by default).
//   v7 adds the missing piece browsers force on us: a page may only touch the clipboard while its
//   window is FOCUSED, so a copy that arrives while the tab is in the background is queued and
//   auto-applied the moment the window is focused again (no button press).
// Safe & reversible: creates app.js.orig.bak on first apply, validates JS syntax before writing.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const DEFAULT_TARGET = "C:\\Program Files\\TailRemote\\Web\\app.js";
const BACKUP_SUFFIX = ".orig.bak";
const PATCH_VERSION = 7;
const START_MARKER = "/* === TAILREMOTE_CLIPBOARD_PATCH_START === */";
const END_MARKER = "/* === TAILREMOTE_CLIPBOARD_PATCH_END === */";
const WATCH_START_MARKER = "/* === TAILREMOTE_CLIPBOARD_WATCH_START === */";
const WATCH_END_MARKER = "/* === TAILREMOTE_CLIPBOARD_WATCH_END === */";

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
  const MAX_LOGS = 40;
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
      const text = String(msg);
      if (text === window.__trClipLastMsg) { window.__trClipRepeat = (window.__trClipRepeat || 0) + 1; return; }
      if (window.__trClipRepeat) { window.__trClipLogs.push("   … 같은 줄 x" + (window.__trClipRepeat + 1)); window.__trClipRepeat = 0; }
      window.__trClipLastMsg = text;
      const ts = new Date().toTimeString().slice(0, 8);
      window.__trClipLogs.push("[" + ts + "] " + text);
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
        '<div id="trClipHeader"><strong>📋 Clipboard Sync (TailRemote Patch v${PATCH_VERSION})</strong>' +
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
  window.__trClipOpenModal = function () {
    ensureModal();
    if (!modalEl.hidden) return;
    modalEl.hidden = false;
    setTimeout(() => { try { textareaEl?.focus({ preventScroll: true }); } catch {} }, 30);
  };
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

const PATCH_ADDON_WATCH = `
${WATCH_START_MARKER}
/* PATCH_VERSION=${PATCH_VERSION} watch: clipboard change watcher (notify first, pull on demand) */
;(() => {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  if (window.__trClipWatchLoaded) return;
  window.__trClipWatchLoaded = true;

  const KEYS = {
    host: "tailremote.clipboardPatch.watch",
    local: "tailremote.clipboardPatch.watchLocal",
    auto: "tailremote.clipboardPatch.autoPull",
    autoPush: "tailremote.clipboardPatch.autoPush",
    poll: "tailremote.clipboardPatch.pollMs"
  };
  const DEFAULTS = { host: "1", local: "1", auto: "1", autoPush: "1", poll: "3000" };
  function getPref(k) { try { const v = localStorage.getItem(KEYS[k]); return v === null || v === "" ? DEFAULTS[k] : v; } catch { return DEFAULTS[k]; } }
  function setPref(k, v) { try { localStorage.setItem(KEYS[k], String(v)); } catch {} }
  // v6: the old v4 "tab-focus auto-sync" is superseded by the watcher's autoPush (one code path, no double push).
  try { if (localStorage.getItem("tailremote.clipboardPatch.autoSync") === "1") localStorage.setItem("tailremote.clipboardPatch.autoSync", "0"); } catch {}
  function log(msg) { try { if (window.__trClipLog) window.__trClipLog("[watch] " + msg); } catch {} }

  const st = {
    hostSig: null, hostText: "", hostKind: "empty",
    pushedSig: null, pushedText: "",
    localSig: null, localText: "",
    pollMs: Number(getPref("poll")) || 3000,
    checks: 0, lastCheck: "", lastErr: "", readBlocked: false, readWarned: false,
    interacted: false, badge: false, timer: null, busy: false,
    hostBaselineDone: false, localBaselineDone: false, pendingHost: null,
    banner: null, bannerDir: "host", bannerText: ""
  };
  window.__trClipWatch = st;

  function sigOf(text) {
    const t = String(text === null || text === undefined ? "" : text);
    let h = 5381;
    for (let i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0;
    return t.length + "-" + h.toString(16);
  }
  function oneLine(text, max) {
    return String(text === null || text === undefined ? "" : text).replace(/[\\r\\n\\t]+/g, " ").slice(0, max || 200);
  }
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
    if (navigator.clipboard && navigator.clipboard.writeText) { try { await navigator.clipboard.writeText(text); return true; } catch {} }
    return fallbackCopyText(text);
  }
  async function readHostClipboard() {
    const res = await fetch("/api/clipboard", { method: "GET", cache: "no-store" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const data = await res.json();
    const text = data && typeof data.text === "string" ? data.text : "";
    const kind = data && typeof data.kind === "string" ? data.kind : (text ? "text" : "empty");
    const sig = data && typeof data.sig === "string" && data.sig ? data.sig : (text ? sigOf(text) : "empty");
    return { kind: kind, text: text, sig: sig };
  }
  async function pushToHost(text) {
    const res = await fetch("/api/clipboard", {
      method: "POST", cache: "no-store",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: String(text) })
    });
    if (!res.ok) throw new Error("HTTP " + res.status);
    st.pushedSig = sigOf(text); st.pushedText = String(text);
    st.localSig = sigOf(text); st.localText = String(text);
    st.hostSig = null;
    setTimeout(() => { void syncHostBaseline(); }, 400);
    setBadge(false);
    return true;
  }
  async function syncHostBaseline() {
    try {
      const cur = await readHostClipboard();
      if (cur && cur.sig) { st.hostSig = cur.sig; st.hostText = cur.text; st.hostKind = cur.kind; st.hostBaselineDone = true; updateStatusLine(); }
    } catch {}
  }

  async function checkHost(force) {
    if (!force && getPref("host") !== "1") return;
    if (document.hidden && !force) return;
    void retryPendingHost();
    if (st.busy) return;
    st.busy = true;
    try {
      const cur = await readHostClipboard();
      st.checks++; st.lastCheck = new Date().toTimeString().slice(0, 8); st.lastErr = "";
      updateStatusLine();
      if (!cur.sig || cur.kind === "empty") {
        st.hostKind = "empty"; st.hostSig = "empty";
        if (!st.hostBaselineDone) { st.hostBaselineDone = true; log("baseline: PC clipboard is empty"); }
        return;
      }
      if (cur.sig === st.hostSig) return;
      const first = !st.hostBaselineDone;
      st.hostBaselineDone = true;
      st.hostSig = cur.sig; st.hostText = cur.text; st.hostKind = cur.kind;
      if (first) {
        log("baseline PC clipboard kind=" + cur.kind + " len=" + cur.text.length);
        if (cur.text && getPref("auto") === "1") {
          const ok = await writeLocalClipboard(cur.text);
          if (ok) { st.localSig = sigOf(cur.text); st.localText = cur.text; }
          log("baseline auto-pull=" + (ok ? "ok" : "blocked"));
        }
        return;
      }
      if (cur.sig === st.pushedSig || (st.pushedText && cur.text === st.pushedText) || (st.localText && cur.text === st.localText)) { log("own push echoed back - no notice"); return; }
      if (cur.text) {
        if (getPref("auto") === "1") {
          const ok = await writeLocalClipboard(cur.text);
          if (ok) {
            st.localSig = sigOf(cur.text); st.localText = cur.text;
            showBanner("host", "PC 복사 내용을 이 기기 클립보드에 넣었습니다 — 여기서 Ctrl+V", cur.text, false);
            setBadge(false);
            log("PC clipboard change len=" + cur.text.length + " autoPull=ok");
          } else {
            st.pendingHost = { sig: cur.sig, kind: cur.kind, text: cur.text };
            showBanner("host", "PC에서 복사했습니다 — 창을 앞으로 가져오면 자동으로 들어갑니다(또는 아래 버튼)", cur.text, true);
            setBadge(true);
            log("PC clipboard change len=" + cur.text.length + " autoPull=blocked (pending retry)");
          }
        } else {
          st.pendingHost = null;
          showBanner("host", "PC에서 복사했습니다 — 가져올까요?", cur.text, true);
          setBadge(true);
          log("PC clipboard change len=" + cur.text.length);
        }
        fillTextarea(cur.text);
      } else {
        showBanner("host", "PC에서 클립보드 항목(" + cur.kind + ")을 복사했습니다", "", true);
        setBadge(true);
        log("PC clipboard change kind=" + cur.kind);
      }
    } catch (e) {
      st.lastErr = "PC 조회 실패: " + (e && e.message ? e.message : e);
      log(st.lastErr);
      updateStatusLine();
    } finally { st.busy = false; }
  }

  // A copy that arrived while the window was unfocused: Chrome blocks the write, so retry the moment
  // the page is focused again - the user should not have to press anything.
  async function retryPendingHost() {
    if (!st.pendingHost || getPref("auto") !== "1") return;
    if (document.hidden) return;
    try { if (typeof document.hasFocus === "function" && !document.hasFocus()) return; } catch {}
    const p = st.pendingHost;
    const text = p ? p.text : "";
    if (!text) return;
    const ok = await writeLocalClipboard(text);
    if (!ok) return;
    st.localSig = sigOf(text); st.localText = text;
    st.pendingHost = null;
    showBanner("host", "PC 복사 내용을 이 기기 클립보드에 넣었습니다 — 여기서 Ctrl+V", text, false);
    setBadge(false);
    log("pending auto-pull retried ok len=" + text.length);
  }

  async function checkDevice(force) {
    if (!force && getPref("local") !== "1") return;
    if (document.hidden) return;
    if (!st.interacted && !force) return;
    if (st.readBlocked && !force) return;
    if (!navigator.clipboard || !navigator.clipboard.readText) { warnReadOnce("이 브라우저는 클립보드 읽기를 지원하지 않습니다"); return; }
    try {
      const t = await navigator.clipboard.readText();
      st.readWarned = false;
      if (!t) { if (!st.localBaselineDone) { st.localBaselineDone = true; log("baseline: device clipboard is empty"); } return; }
      const sig = sigOf(t);
      if (sig === st.hostSig || sig === st.pushedSig) { st.localSig = sig; st.localText = t; st.localBaselineDone = true; return; }
      if (sig === st.localSig) return;
      const first = !st.localBaselineDone;
      st.localSig = sig; st.localText = t; st.localBaselineDone = true;
      if (first) { log("baseline device clipboard len=" + t.length); return; }
      if (getPref("autoPush") === "1") {
        try {
          await pushToHost(t);
          showBanner("local", "이 기기 복사 내용을 PC 클립보드에 넣었습니다 — PC에서 Ctrl+V", t, false);
          log("device clipboard change len=" + t.length + " autoPush=ok");
        } catch (err) {
          showBanner("local", "이 기기에서 복사했습니다 — PC로 보낼까요?", t, true);
          setBadge(true);
          log("device clipboard change len=" + t.length + " autoPush failed: " + (err && err.message ? err.message : err));
        }
      } else {
        showBanner("local", "이 기기에서 복사했습니다 — PC로 보낼까요?", t, true);
        setBadge(true);
        log("device clipboard change len=" + t.length);
      }
    } catch (e) {
      const name = e && e.name ? e.name : String(e);
      let focused = true;
      try { focused = !document.hidden && document.hasFocus(); } catch {}
      if ((name === "NotAllowedError" || name === "SecurityError") && focused) st.readBlocked = true;
      warnReadOnce("기기 클립보드 읽기 불가(" + name + ") — 붙여넣기 후 [PC로 보내기]를 쓰세요");
    }
  }
  function warnReadOnce(msg) { if (st.readWarned) return; st.readWarned = true; st.lastErr = msg; log(msg); updateStatusLine(); }

  function fillTextarea(text) {
    try { const ta = document.getElementById("trClipTextarea"); if (ta && !ta.value) ta.value = text; } catch {}
  }

  let bannerTimer = null;
  function bannerTimeout(ms) { if (bannerTimer) clearTimeout(bannerTimer); bannerTimer = setTimeout(hideBanner, ms); }
  function hideBanner() { if (st.banner) st.banner.hidden = true; if (bannerTimer) clearTimeout(bannerTimer); }
  function ensureBanner() {
    if (st.banner) return st.banner;
    const style = document.createElement("style");
    style.textContent = [
      "#trClipToast{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(94px + env(safe-area-inset-bottom, 0px));z-index:99998;width:min(520px,calc(100% - 12px));box-sizing:border-box;background:rgba(20,23,31,.98);color:#f4f4f5;border:1px solid rgba(255,255,255,.2);border-radius:14px;padding:12px 14px;box-shadow:0 18px 48px rgba(0,0,0,.6);font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif}",
      "#trClipToast[hidden]{display:none!important}",
      "#trClipToast .trcTtl{font-size:15px;font-weight:700;margin-bottom:6px;line-height:1.3}",
      "#trClipToast .trcPv{font-size:13.5px;line-height:1.4;color:#e4e7eb;background:#0b0d12;border:1px solid rgba(255,255,255,.12);border-radius:10px;padding:8px 10px;max-height:88px;overflow:hidden;white-space:pre-wrap;word-break:break-word}",
      "#trClipToast .trcNote{font-size:12.5px;color:#a1a1aa;margin-top:6px;min-height:15px}",
      "#trClipToast .trcActs{display:flex;gap:8px;margin-top:10px}",
      "#trClipToast button{padding:11px 12px;min-height:42px;border-radius:10px;border:1px solid rgba(255,255,255,.16);background:#2563eb;color:#fff;font-size:14px;font-weight:700;cursor:pointer}",
      "#trClipToast button[hidden]{display:none!important}",
      "#trClipToast button.trcSec{background:#27272a;color:#f4f4f5;flex:0 0 auto;font-weight:600}",
      "#trClipToast #trClipToastDo{flex:1 1 auto}",
      "#trClipToast .trcDot{position:absolute;top:2px;right:2px;width:9px;height:9px;border-radius:50%;background:#ef4444;box-shadow:0 0 0 2px rgba(0,0,0,.4)}",
      "#trClipButton{position:relative}"
    ].join("\\n");
    document.head.appendChild(style);
    const el = document.createElement("div");
    el.id = "trClipToast"; el.hidden = true;
    el.innerHTML =
      '<div class="trcTtl" id="trClipToastTitle"></div>' +
      '<div class="trcPv" id="trClipToastText"></div>' +
      '<div class="trcNote" id="trClipToastNote"></div>' +
      '<div class="trcActs">' +
        '<button type="button" id="trClipToastDo"></button>' +
        '<button type="button" class="trcSec" id="trClipToastOpen">📋 열기</button>' +
        '<button type="button" class="trcSec" id="trClipToastClose" aria-label="닫기">✕</button>' +
      '</div>';
    document.body.appendChild(el);
    el.querySelector("#trClipToastClose").addEventListener("click", () => { hideBanner(); });
    el.querySelector("#trClipToastOpen").addEventListener("click", () => { hideBanner(); openModal(); });
    el.querySelector("#trClipToastDo").addEventListener("click", async () => {
      const btn = el.querySelector("#trClipToastDo");
      const note = el.querySelector("#trClipToastNote");
      btn.disabled = true;
      try {
        if (st.bannerDir === "host") {
          const text = st.bannerText || st.hostText;
          if (!text) { note.textContent = "텍스트가 없는 항목(파일/이미지)입니다 — PC에서 Ctrl+V로 붙여넣으세요."; return; }
          const ok = await writeLocalClipboard(text);
          st.localSig = sigOf(text); st.localText = text;
          note.textContent = ok ? "✅ 이 기기 클립보드에 복사했습니다." : "⚠️ 자동 복사 실패 — [📋 열기]에서 길게 눌러 복사하세요.";
          setBadge(false);
        } else {
          await pushToHost(st.bannerText || st.localText);
          note.textContent = "✅ PC로 보냈습니다 — PC에서 Ctrl+V 하세요.";
        }
        bannerTimeout(2000);
      } catch (e) {
        note.textContent = "⚠️ 실패: " + (e && e.message ? e.message : e);
      } finally { btn.disabled = false; }
    });
    st.banner = el;
    return el;
  }
  function openModal() { try { if (window.__trClipOpenModal) window.__trClipOpenModal(); } catch {} }
  function showBanner(dir, title, text, showAction) {
    const el = ensureBanner();
    const actionable = showAction !== false;
    st.bannerDir = dir; st.bannerText = text || "";
    el.querySelector("#trClipToastTitle").textContent = (dir === "host" ? "📋 " : "📱 ") + title;
    el.querySelector("#trClipToastText").textContent = text ? oneLine(text, 220) : "(텍스트 없음)";
    el.querySelector("#trClipToastNote").textContent = "";
    const doBtn = el.querySelector("#trClipToastDo");
    doBtn.hidden = !actionable;
    doBtn.textContent = dir === "host" ? "⬇️ 가져오기" : "⬆️ PC로 보내기";
    doBtn.style.background = dir === "host" ? "#2563eb" : "#15803d";
    el.hidden = false;
    bannerTimeout(actionable ? 30000 : 6000);
  }

  function setBadge(on) {
    st.badge = !!on;
    const btn = document.getElementById("trClipButton");
    if (!btn) return;
    let dot = btn.querySelector(".trcDot");
    if (!dot) { dot = document.createElement("span"); dot.className = "trcDot"; btn.appendChild(dot); }
    dot.style.display = on ? "block" : "none";
  }
  function updateStatusLine() {
    const el = document.getElementById("trClipWatchState");
    if (!el) return;
    let s = "마지막 확인 " + (st.lastCheck || "—") + " · " + st.checks + "회";
    if (st.hostText) s += " · PC: " + oneLine(st.hostText, 28);
    if (st.lastErr) s += " · " + st.lastErr;
    el.textContent = s;
  }
  function injectSettings() {
    const card = document.getElementById("trClipCard");
    if (!card) return false;
    if (card.querySelector("#trClipWatchBox")) { updateStatusLine(); return true; }
    const box = document.createElement("div");
    box.id = "trClipWatchBox";
    box.style.cssText = "margin-top:10px;border-top:1px solid rgba(255,255,255,.1);padding-top:8px;font-size:12px;color:#a1a1aa;display:flex;flex-direction:column;gap:7px";
    box.innerHTML =
      '<div style="color:#f4f4f5;font-weight:700">🔔 자동 감지·자동 복사 — 복사하면 알아서 들어갑니다</div>' +
      '<label style="display:flex;gap:6px;align-items:center;cursor:pointer"><input type="checkbox" id="trClipWatchHostPref"> PC에서 복사 감지</label>' +
      '<label style="display:flex;gap:6px;align-items:center;cursor:pointer"><input type="checkbox" id="trClipWatchAutoPref"> PC에서 복사한 내용을 이 기기 클립보드에 자동으로 넣기 (기본 ON → 버튼 누를 필요 없음)</label>' +
      '<label style="display:flex;gap:6px;align-items:center;cursor:pointer"><input type="checkbox" id="trClipWatchLocalPref"> 이 기기에서 복사 감지</label>' +
      '<label style="display:flex;gap:6px;align-items:center;cursor:pointer"><input type="checkbox" id="trClipWatchPushPref"> 이 기기에서 복사한 내용을 PC 클립보드에 자동으로 넣기 (기본 ON)</label>' +
      '<label style="display:flex;gap:6px;align-items:center;cursor:pointer">확인 주기 <select id="trClipWatchPollPref" style="background:#0b0d12;color:#f4f4f5;border:1px solid rgba(255,255,255,.16);border-radius:6px;padding:3px 6px">' +
        '<option value="2000">2초</option><option value="3000">3초</option><option value="5000">5초</option><option value="10000">10초</option>' +
      '</select></label>' +
      '<div style="display:flex;gap:8px;align-items:center"><button type="button" id="trClipWatchNow" class="trClipBtn secondary" style="flex:0 0 auto;padding:6px 10px;font-size:12px">지금 확인</button><span id="trClipWatchState"></span></div>';
    const anchor = card.querySelector("#trClipDiagWrap");
    card.insertBefore(box, anchor || null);
    // v6: hide the legacy v4 "tab-focus auto-sync" row (superseded by autoPush above).
    const legacyAuto = document.getElementById("trClipAuto");
    if (legacyAuto && legacyAuto.parentElement) legacyAuto.parentElement.hidden = true;
    const hostPref = box.querySelector("#trClipWatchHostPref");
    const localPref = box.querySelector("#trClipWatchLocalPref");
    const autoPref = box.querySelector("#trClipWatchAutoPref");
    const pushPref = box.querySelector("#trClipWatchPushPref");
    const pollPref = box.querySelector("#trClipWatchPollPref");
    hostPref.checked = getPref("host") === "1";
    localPref.checked = getPref("local") === "1";
    autoPref.checked = getPref("auto") === "1";
    pushPref.checked = getPref("autoPush") === "1";
    pollPref.value = String(st.pollMs);
    hostPref.addEventListener("change", () => { setPref("host", hostPref.checked ? "1" : "0"); if (hostPref.checked) void checkHost(true); });
    localPref.addEventListener("change", () => { setPref("local", localPref.checked ? "1" : "0"); if (localPref.checked) { st.interacted = true; st.readBlocked = false; void checkDevice(true); } });
    autoPref.addEventListener("change", () => { setPref("auto", autoPref.checked ? "1" : "0"); });
    pushPref.addEventListener("change", () => { setPref("autoPush", pushPref.checked ? "1" : "0"); });
    pollPref.addEventListener("change", () => { st.pollMs = Number(pollPref.value) || 3000; setPref("poll", st.pollMs); schedule(); log("poll interval = " + st.pollMs + "ms"); });
    box.querySelector("#trClipWatchNow").addEventListener("click", () => { st.interacted = true; st.readBlocked = false; void checkHost(true); void checkDevice(true); });
    updateStatusLine();
    return true;
  }
  let modalObs = null;
  function attachModalObserver() {
    const modal = document.getElementById("trClipModal");
    if (!modal || modalObs) return;
    modalObs = new MutationObserver(() => { if (!modal.hidden) setBadge(false); });
    modalObs.observe(modal, { attributes: true, attributeFilter: ["hidden"] });
  }
  function pump() { injectSettings(); attachModalObserver(); if (st.badge) setBadge(true); }
  const bodyObs = new MutationObserver(() => { pump(); });
  if (document.body) bodyObs.observe(document.body, { childList: true });

  function schedule() {
    if (st.timer) clearTimeout(st.timer);
    const ms = Math.max(1000, Math.min(15000, Number(st.pollMs) || 3000));
    st.timer = setTimeout(() => {
      void checkHost(false).catch(() => {});
      void checkDevice(false).catch(() => {});
      schedule();
    }, ms);
  }

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) { void retryPendingHost().catch(() => {}); void checkHost(false).catch(() => {}); void checkDevice(false).catch(() => {}); }
  });
  window.addEventListener("focus", () => { void retryPendingHost().catch(() => {}); void checkDevice(false).catch(() => {}); });
  window.addEventListener("pointerdown", () => { if (!st.interacted) { st.interacted = true; void checkDevice(false).catch(() => {}); } }, { capture: true, passive: true });
  window.addEventListener("keydown", (ev) => { if (ev.altKey && ev.shiftKey && ev.code === "KeyC") setBadge(false); });
  window.addEventListener("load", () => { pump(); void checkHost(true).catch(() => {}); });

  window.__trClipWatchCheck = function (force) { const f = force !== false; void checkHost(f).catch(() => {}); void checkDevice(f).catch(() => {}); };
  window.__trClipWatchPush = pushToHost;
  window.__trClipWatchHideBanner = hideBanner;
  window.__trClipWatchShowBanner = showBanner;
  window.__trClipWatchToast = () => st.banner;
  log("watcher armed (poll=" + st.pollMs + "ms, host=" + getPref("host") + ", local=" + getPref("local") + ", autoPull=" + getPref("auto") + ", autoPush=" + getPref("autoPush") + ")");
  pump();
  schedule();
})();
${WATCH_END_MARKER}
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
  out += PATCH_ADDON_WATCH;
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
    console.log(`Addon A (Clipboard toolbar modal v${PATCH_VERSION}) + Addon B (clipboard change watcher/notifier v${PATCH_VERSION}): ready to append`);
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
        console.log(`Hard-refresh (Ctrl+Shift+R / Cmd+Shift+R) your TailRemote browser tab to load v${PATCH_VERSION}.`);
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
