<img src="docs/images/banner.png" alt="TailRemote Clipboard Patch" width="100%">

# TailRemote Clipboard Patch

![license](https://img.shields.io/badge/license-MIT-22d3ee) ![platform](https://img.shields.io/badge/platform-Windows%2011%20%C2%B7%20PowerShell-0ea5e9) ![patch](https://img.shields.io/badge/patch-v7-f59e0b) ![transport](https://img.shields.io/badge/transport-Tailscale-2EC4D6) ![test](https://img.shields.io/badge/tests-2%2F2%20pass-22d3ee)

> **비공식(clean-room) 로컬 패치**입니다 — TailRemote / `LewisOrton/tailremote` 와 무관하며, 업스트림 저장소에는 PR하지 않습니다(로컬 사본으로만 유지). TailRemote 본체는 AGPL-3.0이며, 이 저장소의 패치 스크립트·애드온만 MIT입니다. 적용 전 `--check`로 설치본과 호환되는지 확인하고, 문제가 생기면 `--restore`로 원복하세요.
>
> Unofficial, clean-room local patch. Not affiliated with TailRemote. Nothing here is submitted upstream.

**Automatic two-way clipboard sync for [TailRemote](https://tailremote.com) — copy on the host PC and it is already in your browser's clipboard (no button), copy on your phone and it is already in the PC's clipboard (no button). Plus a 📋 toolbar button/modal for manual control.**

TailRemote's built-in clipboard sync drops rich/clipboard content (copied from Chrome, VS Code, Antigravity, etc.), syncs silently, and gives you no manual way to re-sync. This small, safe, reversible patch fixes that and adds a clipboard **watcher**:

- **🔁 Automatic, both directions (default ON)** — a copy on the host PC is written straight into your device clipboard (`autoPull`), and a copy on your device is POSTed straight to the PC (`autoPush`). Nothing to press: select/drag on the remote screen or copy anywhere on the phone, then just `Ctrl+V` on the other side.
- **Background-safe queue (v7)** — browsers only allow a page to touch the clipboard while its window is focused. A copy that arrives while the tab is in the background is queued and **auto-applied the moment you focus the window**, so you still never have to press a button.
- **Passive feedback, not a chore** — a compact toast reports what happened. An action button appears only if the automatic write is still blocked (permission denied / tab never focused).
- **Baseline aware** — whatever was already on the host clipboard is pulled in silently when the page loads (ready for `Ctrl+V`), and never pops up as a "new copy".
- **Echo-proof** — your own push is never reported back to you as a new copy; the retired v4 "tab-focus auto-sync" is replaced by `autoPush`.
- **📋 Clipboard toolbar button + modal (`Alt+Shift+C`)** — manual ⬇️ pull / ⬆️ push, live settings (detection, auto-copy, poll 2/5/10 s, 지금 확인) and a `/api/clipboard` diagnostic log.
- **Rich-copy fix** — `clipboard-rich` messages are no longer swallowed; plain text is fetched from the host.

> v7 targets the 2026-12-29 TailRemote build (`app.js`, 183,595 bytes pristine). Older patch versions no longer match newer builds.

## Install

```powershell
git clone https://github.com/sovit79/tailremote-clipboard-fix.git d:\github\tailremote-clipboard-fix
```

Then run PowerShell **as Administrator**:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "d:\github\tailremote-clipboard-fix\apply-patch.ps1"
```

- The original is backed up to `C:\Program Files\TailRemote\Web\app.js.orig.bak`.
- JavaScript syntax is validated before anything is overwritten.
- Afterwards, just reopen / hard-refresh your TailRemote tab (`Ctrl+Shift+R` / `Cmd+Shift+R`).

After a TailRemote update, `app.js` may be overwritten. Re-check compatibility first:

```powershell
node "d:\github\tailremote-clipboard-fix\patch-tailremote.mjs" --check
```

`READY TO PATCH` (pristine), `UPDATE AVAILABLE (installed vN -> v7)` (upgrade from the backup), or `ALREADY PATCHED (v7)`. Anything else means the patch signatures need updating for the new build.

## Uninstall / restore

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "d:\github\tailremote-clipboard-fix\restore-patch.ps1"
```

Restores the backup byte-for-byte.

## Test

```bash
node --test test/patch.test.mjs
```

---

# TailRemote 클립보드 패치 (v7)

이 폴더는 `C:\Program Files\TailRemote\Web\app.js`의 클립보드 동기화를 고치고, **PC↔접속 기기 클립보드를 버튼 없이 자동으로 주고받게** 만드는 안전·가역 패치입니다.

> v7는 2026-12-29 설치본(`app.js`, 183,595 bytes) 기준입니다. 구 v3/v4/v5/v6 패치는 같은 방식으로 업그레이드됩니다(`--apply`가 백업에서 pristine으로 다시 생성).

---

## 무엇을 하나요?

1. **PC에서 복사 → 이 기기 클립보드에 자동으로 들어감 (기본 ON)**
   - `GET /api/clipboard`를 3초(2·5·10초 선택)마다 폴링하다가 호스트 PC 클립보드가 바뀌면 **곧바로 이 기기 클립보드에 씁니다**. 버튼을 누를 필요가 없습니다.
   - **창이 뒤에 있으면(비포커스)** 브라우저 보안상 쓰기가 막힙니다 → 이때는 복사 내용을 **대기열에 보관**했다가, 창을 앞으로 가져오는 순간(포커스/탭 복귀/다음 폴링) **자동으로 다시 써 넣습니다. 클릭 필요 없음.** (v7)
   - 알림 카드는 결과만 알려줍니다: `PC 복사 내용을 이 기기 클립보드에 넣었습니다 — 여기서 Ctrl+V` (버튼 없음, 6초 뒤 사라짐).
   - 정말 막힌 경우(권한 거부 등)에만 `⬇️ 가져오기` 버튼 + 📋 배지 빨간 점이 나타납니다 → 눌러서 복구.
   - 페이지 로드 시 PC 클립보드에 이미 있던 내용도 조용히 가져와 둡니다(바로 `Ctrl+V` 가능). "새 복사"로 알리지는 않습니다.
2. **이 기기에서 복사 → PC 클립보드에 자동으로 들어감 (기본 ON)**
   - `navigator.clipboard.readText()`로 기기 클립보드 변화를 감지하면 `POST /api/clipboard`로 **자동 전송**합니다 → PC에서 바로 `Ctrl+V`.
   - 전송 실패(권한 등)일 때만 `⬆️ PC로 보내기` 버튼이 뜹니다.
   - 내가 보낸 내용이 PC 쪽 감지에 다시 잡혀도 중복 알림이 뜨지 않습니다(에코 억제). v4의 "탭 전환 시 자동 동기화"는 v6의 autoPush로 대체·정리되었습니다.
3. **서식 포함 복사 무시 버그 수정** — `clipboard-rich` 수신 시 메시지를 그냥 버리던 업스트림 동작을 고쳐, 기존 `GET /api/clipboard` 경로로 순수 텍스트를 받아옵니다.
4. **상시 `📋 Clipboard` 툴바 버튼 + 모달 (`Alt+Shift+C`)** — 수동 `⬇️ PC → 여기로` / `⬆️ 여기 → PC로`, 감지·자동복사 설정, 확인 주기, `지금 확인`, `/api/clipboard` 진단 로그.

## 자동 감지 설정 (모달 안 `🔔 자동 감지·자동 복사` 박스)

| 설정 | localStorage 키 | 기본값 | 설명 |
|------|-----------------|--------|------|
| PC에서 복사 감지 | `tailremote.clipboardPatch.watch` | `1` (ON) | 호스트 클립보드 변화 감시 |
| PC 복사 내용을 이 기기 클립보드에 자동으로 넣기 | `tailremote.clipboardPatch.autoPull` | `1` (ON) | 버튼 없이 자동 복사(+비포커스 대기열 재시도) |
| 이 기기에서 복사 감지 | `tailremote.clipboardPatch.watchLocal` | `1` (ON) | 기기 클립보드 감지(권한 필요) |
| 이 기기 복사 내용을 PC에 자동으로 넣기 | `tailremote.clipboardPatch.autoPush` | `1` (ON) | 버튼 없이 자동 전송 |
| 확인 주기 | `tailremote.clipboardPatch.pollMs` | `3000` | 2000 / 3000 / 5000 / 10000 ms |
| (구버전) 탭 전환 자동 동기화 | `tailremote.clipboardPatch.autoSync` | `0` | v6에서 autoPush로 대체 — UI에서 숨김 |

모달의 `지금 확인` 버튼은 주기를 기다리지 않고 즉시 확인합니다.

## 검증 — 실뷰어 실측 (2026-12-29/30, 노트북 DESKTOP-DSQL3NS → kj 브라우저)

| 확인 항목 | 판정 조건 | 실제 관측 |
|-----------|-----------|-----------|
| 패치 로드 | 서빙 해시 == 디스크 해시, 워처 armed | `watcher armed (… autoPull=1, autoPush=1)` |
| PC 복사 → 버튼 없이 자동 복사 | 클릭 0회인데 기기 클립보드 == PC 복사문 | `[watch] PC clipboard change len=39 autoPull=ok` · 토스트 `…넣었습니다` · 버튼 `hidden=true` · `navigator.clipboard.readText()` == 복사문 |
| 로드 시 기존 클립보드 | 조용히 자동 복사(알림 없음) | `baseline PC clipboard kind=text len=31` → `baseline auto-pull=ok` |
| **비포커스 복사 → 포커스 시 자동 반영 (v7)** | 창이 뒤에 있을 때 복사 → 앞으로 가져오면 클릭 없이 들어감 | `[watch] PC clipboard change len=24 autoPull=blocked (pending retry)` → 포커스 후 `pending auto-pull retried ok` → kj 클립보드에 그 값 |
| 기기 복사 → PC 자동 반영 | 클릭 없이 PC 클립보드 == 기기 복사문 | `📱 이 기기 복사 내용을 PC 클립보드에 넣었습니다` · 노트북 `Get-Clipboard` 일치 |
| 에코 억제 | 자기 push가 새 복사로 되돌아오지 않음 | push 후 `hostSig == pushedSig`, 토스트/배지 없음 |
| 업스트림 업데이트 대응 | 패치가 사라지면 자동 재적용 | 작업 스케줄러 `TailRemote-ClipboardPatch-Watch`(15분, RL HIGHEST) |
| 테스트 | 적용/멱등/복원 + 구버전 업그레이드 | `node --test test/patch.test.mjs` → 2/2 pass (kj·노트북 양쪽) |

## 함정 (직접 겪은 것)

- **자동 복사는 문서가 포커스된 상태에서만 성공**합니다(브라우저 보안). 탭이 뒤에 있으면 즉시 실패하므로 v7은 대기열에 넣고 **포커스되는 순간 자동 재시도**합니다. 검증할 때는 CDP `Emulation.setFocusEmulationEnabled` + `Browser.setPermission(clipboard-read/write)`를 먼저 걸어야 재현됩니다(`Page.bringToFront`도 함께).
- **페이지 로드 시점에 이미 있던 클립보드는 "기준값"으로만 기록**하고 알리지 않습니다(자동 복사는 수행). 빈 클립보드였다가 나중에 복사되면(빈 → 내용) 정상적으로 알립니다.
- **`curl` 단독으로 `POST /api/clipboard` 하면 403** — 뷰어 세션(같은 origin + 쿠키)이 있어야 통과합니다. 또한 노트북에서 `curl https://127.0.0.1:7443/api/clipboard`는 빈 본문을 돌려줄 때가 있습니다(뷰어 페이지 안 `fetch`는 `{"text":…}`를 정상 반환) — 진단은 페이지 안에서 하세요.
- 감지 로그는 반복되는 줄을 `… 같은 줄 xN`으로 접습니다. 그래서 3초 폴링 `GET /api/clipboard -> HTTP 200`이 로그를 덮지 않습니다.
- 기기 클립보드 읽기는 **권한이 없으면 조용히 건너뛰고** 진단 로그에 1회만 남깁니다. 단, **비포커스 때문에 실패한 경우는 권한 문제로 취급하지 않습니다**(v7) — 포커스되면 다시 시도합니다.
- **업스트림 업데이터가 `app.js`를 통째로 교체**하면 패치가 사라집니다. `--apply`는 백업(pristine)에서 항상 다시 생성하므로 업데이트 후에도 한 번 돌리면 v7로 복구됩니다(멱등 — 두 번 돌려도 결과 동일).

## 적용 방법 (관리자 권한 PowerShell)

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "d:\github\tailremote-clipboard-fix\apply-patch.ps1"
```

- 원본은 `C:\Program Files\TailRemote\Web\app.js.orig.bak`로 백업됩니다(없을 때 생성, 이미 있으면 pristine일 때만 사용).
- 적용 전 `node --check` 문법 검증을 통과해야만 덮어씁니다.
- 적용 후 TailRemote 탭을 다시 열거나 강력 새로고침(`Ctrl+Shift+R`) 하세요(서버가 `no-store`로 서빙하므로 새로고침만으로 충분).

## 원복 (롤백)

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "d:\github\tailremote-clipboard-fix\restore-patch.ps1"
```

백업(`app.js.orig.bak`)으로 바이트 단위 복원됩니다.

## 테스트

```bash
node --test test/patch.test.mjs
```

설치본 `app.js`(또는 `TAILREMOTE_PRISTINE_APP_JS`로 지정한 파일)를 pristine 기준으로 삼아
`--check → --apply → 문법검사 → 멱등 재적용 → --restore 바이트 일치`와
`구버전(v4/v5) 설치본 → v7 업그레이드(백업에서 재생성)`를 검증합니다.

## 파일 구성

| 파일 | 설명 |
|------|------|
| `patch-tailremote.mjs` | 패치 본체 (`--check/--apply/--restore`, 기본 대상 `C:\Program Files\TailRemote\Web\app.js`) |
| `apply-patch.ps1` | 관리자 권한 승격 포함 적용 스크립트 |
| `restore-patch.ps1` | 관리자 권한 승격 포함 원복 스크립트 |
| `test/patch.test.mjs` | 적용/복원/멱등성/업그레이드 테스트 |
| `LICENSE` | MIT (패치 스크립트·애드온. TailRemote 본체는 AGPL-3.0) |
| `docs/images/banner.png` | README 배너 이미지 |

## ☕ 후원 (Solana)

- SOL·USDC·USDT 전부 한 주소로 (SPL 토큰만, 다른 네트워크로 보내면 회수 불가):
  `7ezFFRe8fvEPPFySXcgUZoh9sHWN7De7gDCEVceVgDGm`
- 다른 주소를 요구하는 anywhere는 사칭입니다.
- 가장 큰 지원은 스토어 구매, 그다음이 코인입니다.
