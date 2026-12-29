import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PATCH_SCRIPT = path.resolve(__dirname, "..", "patch-tailremote.mjs");
// Pristine source candidates (local install first, then env override for CI/other machines).
const CANDIDATES = [
  process.env.TAILREMOTE_PRISTINE_APP_JS,
  "/tmp/tr-backup/app.js.pre-v4.bak",
  "C:\\Program Files\\TailRemote\\Web\\app.js",
  "/mnt/c/Program Files/TailRemote/Web/app.js",
  path.resolve(__dirname, "..", "fixtures", "app.js.pristine"),
].filter(Boolean);
const PRISTINE_SOURCE = CANDIDATES.find((p) => fs.existsSync(p)) || CANDIDATES[0];

function sha256(filePath) {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
}
function runPatch(args) {
  return spawnSync(process.execPath, [PATCH_SCRIPT, ...args], { encoding: "utf8" });
}
// Copy the pristine (unpatched) app.js into dest, tolerating an already-patched install.
function pristineInto(dest) {
  assert.ok(fs.existsSync(PRISTINE_SOURCE), `Expected pristine app.js at ${PRISTINE_SOURCE} (set TAILREMOTE_PRISTINE_APP_JS)`);
  if (fs.readFileSync(PRISTINE_SOURCE, "utf8").includes("TAILREMOTE_CLIPBOARD_PATCH_START")) {
    const bak = `${PRISTINE_SOURCE}.orig.bak`;
    assert.ok(fs.existsSync(bak), "Installed app.js already patched and no pristine .orig.bak found");
    fs.copyFileSync(bak, dest);
  } else {
    fs.copyFileSync(PRISTINE_SOURCE, dest);
  }
  try { fs.chmodSync(dest, 0o644); } catch {}
}
function mkTarget() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tailremote-patch-v7-test-"));
  const appJs = path.join(dir, "app.js");
  return { dir, appJs, backup: `${appJs}.orig.bak` };
}

describe("TailRemote clipboard patch v7", () => {
  const a = mkTarget();
  const b = mkTarget();
  after(() => { fs.rmSync(a.dir, { recursive: true, force: true }); fs.rmSync(b.dir, { recursive: true, force: true }); });

  it("applies v7 cleanly (rich fix + modal + automatic watcher), validates syntax, stays idempotent, restores byte-identically", () => {
    pristineInto(a.appJs);
    const baseHash = sha256(a.appJs);

    const check1 = runPatch(["--check", "--target", a.appJs]);
    assert.equal(check1.status, 0, check1.stderr || check1.stdout);
    assert.match(check1.stdout, /READY TO PATCH/);

    const apply1 = runPatch(["--apply", "--target", a.appJs]);
    assert.equal(apply1.status, 0, apply1.stderr || apply1.stdout);
    assert.ok(fs.existsSync(a.backup), "Backup .orig.bak should be created");
    assert.equal(sha256(a.backup), baseHash, "Backup must match original SHA-256");

    const patched = fs.readFileSync(a.appJs, "utf8");
    assert.ok(
      patched.includes('if("clipboard-rich"===e.type){N({clearEchoes:!0});void G(t);return}'),
      "Patch 1 should fetch plain text on clipboard-rich instead of swallowing it"
    );
    assert.ok(!patched.includes('if("clipboard-rich"===e.type)return void N({clearEchoes:!0});'),
      "Old swallowing line must be gone");
    assert.ok(patched.includes("/* PATCH_VERSION=7 */"), "Addon version marker should be v7");
    assert.ok(patched.includes("trClipPull") && patched.includes("trClipPush"), "Both-direction buttons should exist");
    assert.ok(patched.includes("Alt+Shift+C") || patched.includes('ev.code === "KeyC"'), "Alt+Shift+C shortcut should exist");
    assert.equal((patched.match(/TAILREMOTE_CLIPBOARD_PATCH_START/g) || []).length, 1, "Modal addon marker exactly once");

    // v5/v7 clipboard watcher block
    assert.equal((patched.match(/TAILREMOTE_CLIPBOARD_WATCH_START/g) || []).length, 1, "Watcher marker exactly once");
    assert.ok(patched.includes('/api/clipboard", { method: "GET", cache: "no-store" }'), "Watcher polls GET /api/clipboard");
    assert.ok(patched.includes("tailremote.clipboardPatch.watch"), "Watcher prefs should be persisted");
    assert.ok(patched.includes("trClipToast") && patched.includes("trClipWatchBox"), "Notification toast + settings box should exist");
    assert.ok(patched.includes("__trClipWatchCheck") && patched.includes("__trClipWatchPush"), "Watcher should expose test hooks");
    assert.ok(patched.includes("hostBaselineDone") && patched.includes("localBaselineDone"), "Baseline flags: an empty->content change must still notify");

    // v7: fully automatic both ways, on by default, legacy auto-sync retired
    assert.ok(patched.includes("tailremote.clipboardPatch.autoPush"), "v7 autoPush pref should exist");
    assert.ok(
      patched.includes('const DEFAULTS = { host: "1", local: "1", auto: "1", autoPush: "1", poll: "3000" };'),
      "v7 defaults must be automatic ON (autoPull/autoPush)"
    );
    assert.ok(patched.includes("autoPull=ok") && patched.includes("autoPush=ok"), "v7 automatic write/push log paths should exist");
    assert.ok(patched.includes("baseline auto-pull="), "v7 should auto-pull the clipboard that is already on the host at load");
    assert.ok(patched.includes("tailremote.clipboardPatch.autoSync") && patched.includes('"trClipAuto"'), "Legacy tab-focus auto-sync should be retired/hidden");
    assert.ok(patched.includes("trClipWatchPushPref"), "Modal should offer the autoPush toggle");
    assert.ok(patched.includes("retryPendingHost") && patched.includes("pendingHost"), "v7: a blocked auto-pull must be queued and retried once the window regains focus");

    const tmpMjs = path.join(a.dir, "app.check.mjs");
    fs.copyFileSync(a.appJs, tmpMjs);
    const syntax = spawnSync(process.execPath, ["--check", tmpMjs], { encoding: "utf8" });
    assert.equal(syntax.status, 0, syntax.stderr || syntax.stdout);

    const patchedHash = sha256(a.appJs);
    const apply2 = runPatch(["--apply", "--target", a.appJs]);
    assert.equal(apply2.status, 0, apply2.stderr || apply2.stdout);
    assert.equal(sha256(a.appJs), patchedHash, "Second apply must produce identical output");

    const check2 = runPatch(["--check", "--target", a.appJs]);
    assert.equal(check2.status, 0, check2.stderr || check2.stdout);
    assert.match(check2.stdout, /ALREADY PATCHED \(v7\)/);

    const restore = runPatch(["--restore", "--target", a.appJs]);
    assert.equal(restore.status, 0, restore.stderr || restore.stdout);
    assert.equal(sha256(a.appJs), baseHash, "Restored file must match original byte-for-byte");
  });

  it("upgrades an installed older patch (v4/v5) to v7 from the pristine backup", () => {
    pristineInto(b.appJs);
    const pristine = fs.readFileSync(b.appJs, "utf8");
    const v5Block = [
      "/* === TAILREMOTE_CLIPBOARD_PATCH_START === */",
      "/* PATCH_VERSION=5 */",
      "/* === TAILREMOTE_CLIPBOARD_PATCH_END === */",
    ].join("\n");
    fs.writeFileSync(b.backup, pristine, "utf8");
    fs.writeFileSync(b.appJs, `${pristine}\n${v5Block}\n`, "utf8");

    const applied = runPatch(["--apply", "--target", b.appJs]);
    assert.equal(applied.status, 0, applied.stderr || applied.stdout);
    assert.match(applied.stdout, /Updated patch cleanly to v7/);

    const upgraded = fs.readFileSync(b.appJs, "utf8");
    assert.ok(upgraded.includes("/* PATCH_VERSION=7 */"), "Upgrade should install the v7 marker");
    assert.ok(upgraded.includes("TAILREMOTE_CLIPBOARD_WATCH_START"), "Upgrade should add the watcher block");
    assert.ok(upgraded.includes("autoPush"), "Upgrade should add automatic push");
  });
});
