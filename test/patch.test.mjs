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

describe("TailRemote clipboard patch v4", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "tailremote-patch-v4-test-"));
  const tmpAppJs = path.join(tmpDir, "app.js");
  const tmpBackup = `${tmpAppJs}.orig.bak`;
  after(() => { fs.rmSync(tmpDir, { recursive: true, force: true }); });

  it("checks, applies v4 cleanly, fixes clipboard-rich, validates syntax, stays idempotent, restores byte-identically", () => {
    assert.ok(fs.existsSync(PRISTINE_SOURCE), `Expected pristine app.js at ${PRISTINE_SOURCE} (set TAILREMOTE_PRISTINE_APP_JS)`);
    fs.copyFileSync(PRISTINE_SOURCE, tmpAppJs);
    const originalHash = sha256(tmpAppJs);
    const original = fs.readFileSync(tmpAppJs, "utf8");
    // Pristine fixture must be unpatched; if the installed copy is already v4, skip core assertions gracefully.
    if (original.includes("TAILREMOTE_CLIPBOARD_PATCH_START")) {
      // Use the .orig.bak sibling if present as the pristine base.
      const bak = `${PRISTINE_SOURCE}.orig.bak`;
      assert.ok(fs.existsSync(bak), "Installed app.js already patched and no pristine .orig.bak found");
      fs.copyFileSync(bak, tmpAppJs);
    }
    try { fs.chmodSync(tmpAppJs, 0o644); } catch {}
    const baseHash = sha256(tmpAppJs);

    const check1 = runPatch(["--check", "--target", tmpAppJs]);
    assert.equal(check1.status, 0, check1.stderr || check1.stdout);
    assert.match(check1.stdout, /READY TO PATCH/);

    const apply1 = runPatch(["--apply", "--target", tmpAppJs]);
    assert.equal(apply1.status, 0, apply1.stderr || apply1.stdout);
    assert.ok(fs.existsSync(tmpBackup), "Backup .orig.bak should be created");
    assert.equal(sha256(tmpBackup), baseHash, "Backup must match original SHA-256");

    const patched = fs.readFileSync(tmpAppJs, "utf8");
    assert.ok(
      patched.includes('if("clipboard-rich"===e.type){N({clearEchoes:!0});void G(t);return}'),
      "Patch 1 should fetch plain text on clipboard-rich instead of swallowing it"
    );
    assert.ok(!patched.includes('if("clipboard-rich"===e.type)return void N({clearEchoes:!0});'),
      "Old swallowing line must be gone");
    assert.ok(patched.includes("/* PATCH_VERSION=4 */"), "Addon version marker should be v4");
    assert.ok(patched.includes("trClipPull") && patched.includes("trClipPush"), "Both-direction buttons should exist");
    assert.ok(patched.includes("Alt+Shift+C") || patched.includes('ev.code === "KeyC"'), "Alt+Shift+C shortcut should exist");
    assert.equal((patched.match(/TAILREMOTE_CLIPBOARD_PATCH_START/g) || []).length, 1, "Addon marker exactly once");

    const tmpMjs = path.join(tmpDir, "app.check.mjs");
    fs.copyFileSync(tmpAppJs, tmpMjs);
    const syntax = spawnSync(process.execPath, ["--check", tmpMjs], { encoding: "utf8" });
    assert.equal(syntax.status, 0, syntax.stderr || syntax.stdout);

    const patchedHash = sha256(tmpAppJs);
    const apply2 = runPatch(["--apply", "--target", tmpAppJs]);
    assert.equal(apply2.status, 0, apply2.stderr || apply2.stdout);
    assert.equal(sha256(tmpAppJs), patchedHash, "Second apply must produce identical output");

    const check2 = runPatch(["--check", "--target", tmpAppJs]);
    assert.equal(check2.status, 0, check2.stderr || check2.stdout);
    assert.match(check2.stdout, /ALREADY PATCHED \(v4\)/);

    const restore = runPatch(["--restore", "--target", tmpAppJs]);
    assert.equal(restore.status, 0, restore.stderr || restore.stdout);
    assert.equal(sha256(tmpAppJs), baseHash, "Restored file must match original byte-for-byte");
  });
});
