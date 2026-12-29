# TailRemote Clipboard Patch

**Bidirectional clipboard sync for [TailRemote](https://tailremote.com) — copy on the host PC and a notification pops up in your browser tab so you decide whether to pull it; paste here and send it to the PC in one tap.**

TailRemote's built-in clipboard sync drops rich/clipboard content (copied from Chrome, VS Code, Antigravity, etc.), syncs silently, and gives you no manual way to re-sync. This small, safe, reversible patch fixes that, adds a persistent **📋 Clipboard** toolbar button (`Alt+Shift+C`), and (v5) an **auto-detect + notify watcher**:

- **🔔 Copy detection with a notification (v5)** — polls `GET /api/clipboard` (default every 3 s, 2/5/10 s selectable). As soon as the host clipboard changes, a readable toast shows the copied text with a one-tap **⬇️ 가져오기 (Pull)** button, and a red dot appears on the 📋 toolbar button. Nothing is ever copied behind your back — **auto-pull is an opt-in checkbox (default OFF)**.
- **📱 The other direction too** — a fresh copy on your device (browser/mobile clipboard) is detected with `navigator.clipboard.readText()` and offers **⬆️ PC로 보내기 (Send to PC)**. Your own push is never reported back to you (echo suppression).
- **⬇️ Host PC → here**: fetch the host clipboard (`GET /api/clipboard`), show it in the modal, and copy it to your local clipboard (with an `execCommand` fallback for Safari/iOS/Firefox/HTTP).
- **⬆️ Here → host PC**: send modal/local text to the host (`POST /api/clipboard`), then paste on the PC with `Ctrl+V`.
- **Rich-copy fix**: `clipboard-rich` messages are no longer swallowed — plain text is fetched from the host.
- **Optional tab-focus auto-sync** (off by default) and a built-in diagnostic log for `/api/clipboard` requests.

> v5 targets the 2026-12-29 TailRemote build (`app.js`, 183,595 bytes pristine). Older patch versions no longer match newer builds.

## Install

Run PowerShell **as Administrator**:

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

`READY TO PATCH` (pristine), `UPDATE AVAILABLE (installed vN -> v5)` (upgrade from the backup), or `ALREADY PATCHED (v5)`. Anything else means the patch signatures need updating for the new build.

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

# TailRemote 클립보드 패치 (v5)

이 폴더는 `C:\Program Files\TailRemote\Web\app.js`의 클립보드 동기화를 고치고, **복사하면 바로 알려주는 감지·알림(가져올지 말지는 사용자가 결정)** 기능을 더하는 안전·가역 패치입니다.

> v5는 2026-12-29 설치본(`app.js`, 183,595 bytes) 기준입니다. 구 v3/v4 패치는 새 빌드와 시그니처가 맞지 않습니다.

---

## 무엇을 하나요?

1. **PC에서 복사 → 자동 표시 + 원터치 가져오기 (v5의 핵심)**
   - `GET /api/clipboard`를 3초(2·5·10초 선택)마다 폴링해 호스트 PC 클립보드가 **바뀌면 즉시** 화면 하단에 알림 카드를 띄웁니다: 제목 + 복사된 텍스트 미리보기 + `⬇️ 가져오기` 버튼. 툴바 `📋` 버튼에는 빨간 점 배지가 붙습니다.
   - **자동으로 덮어쓰지 않습니다** — 가져오기(로컬 클립보드 복사)는 사용자가 버튼을 눌렀을 때만, 또는 진단 박스의 `PC 복사 내용을 자동으로 가져오기`를 켰을 때만 실행됩니다(기본 OFF).
   - 탭이 백그라운드면 폴링을 쉬고, 탭으로 돌아오는 순간 한 번 확인해 그 사이 복사된 내용도 알려줍니다.
2. **이 기기에서 복사 → 자동 표시 + PC로 보내기**
   - `navigator.clipboard.readText()`로 기기 클립보드 변화를 감지해 `📱 이 기기에서 복사했습니다 — PC로 보낼까요?` 카드와 `⬆️ PC로 보내기` 버튼을 띄웁니다.
   - 내가 보낸 내용이 PC 쪽 감지에 다시 잡혀도 알림이 중복되지 않습니다(에코 억제).
3. **서식 포함 복사 무시 버그 수정** — `clipboard-rich` 수신 시 메시지를 그냥 버리던 업스트림 동작을 고쳐, 기존 `GET /api/clipboard` 경로로 순수 텍스트를 받아옵니다.
4. **상시 `📋 Clipboard` 툴바 버튼 + 모달 (`Alt+Shift+C`)**
   - **⬇️ PC → 여기로 가져오기**: 호스트 클립보드 텍스트를 모달에 표시 + 로컬 클립보드로 즉시 복사(`execCommand` 폴백 포함)
   - **⬆️ 여기 → PC로 보내기**: 모달에 붙여넣은 글(또는 로컬 클립보드)을 `POST /api/clipboard`로 전송 → PC에서 `Ctrl+V`
   - **탭 전환 시 자동 동기화(기본 OFF, v4 기능)**: 켜면 탭으로 돌아올 때 바뀐 로컬 텍스트를 자동 전송
   - **진단 로그**: `/api/clipboard` 요청 결과(HTTP 코드/오류)와 감지 로그를 모달에서 확인·복사

기본 동기화(붙여넣기 시 자동 동기화 등)는 TailRemote 자체 기능이 담당하고, 이 패치는 그 위에 **감지·알림 + 수동 양방향 버튼 + rich 복사 버그 수정**을 더합니다.

## 자동 감지 설정 (모달 안 `🔔 자동 감지` 박스)

| 설정 | localStorage 키 | 기본값 | 설명 |
|------|-----------------|--------|------|
| PC에서 복사하면 알림 표시 | `tailremote.clipboardPatch.watch` | `1` (ON) | 호스트 클립보드 변화 감지 |
| 이 기기에서 복사하면 알림 표시 | `tailremote.clipboardPatch.watchLocal` | `1` (ON) | 기기 클립보드 감지(권한 필요) |
| PC 복사 내용을 자동으로 가져오기 | `tailremote.clipboardPatch.autoPull` | `0` (OFF) | 알림 대신 바로 로컬 클립보드에 복사 |
| 확인 주기 | `tailremote.clipboardPatch.pollMs` | `3000` | 2000 / 3000 / 5000 / 10000 ms |
| 탭 전환 시 자동 동기화(v4) | `tailremote.clipboardPatch.autoSync` | `0` (OFF) | 탭 복귀 시 로컬→PC 자동 전송 |

모달의 `지금 확인` 버튼은 주기를 기다리지 않고 즉시 확인합니다.

## 검증 — 실뷰어 실측 (2026-12-29, 노트북 DESKTOP-DSQL3NS → kj 브라우저)

| 확인 항목 | 판정 조건 | 실제 관측 |
|-----------|-----------|-----------|
| 패치 로드 | `app.js` 서빙 해시 == 디스크 해시, 워처 armed 로그 | `686fa8c4…654f54`, `[watch] watcher armed (poll=3000ms, host=1, local=1, autoPull=0)` |
| PC에서 복사 → 자동 표시 | 3초 내 토스트 표시, 미리보기 일치 | PC 클립보드 `V5-BANNER-TEST-5678 (PC copy)` 설정 → `23:52:19 [watch] PC clipboard change len=29`, 제목 `📋 PC에서 복사했습니다 — 가져올까요?`, 배지 `block` |
| 가져오기 동작 | 버튼 클릭 후 기기 클립보드에 실제 복사 | `✅ 이 기기 클립보드에 복사했습니다.` + `navigator.clipboard.readText()` == 원문, 배지 해제 |
| 로드 시 기존 클립보드 | 알림 없음(기준값으로만 기록) | `[watch] baseline PC clipboard kind=text len=18`, 토스트 없음 |
| 기기에서 복사 → PC로 보내기 | 버튼 클릭 후 PC 클립보드에 실제 반영 | `📱 이 기기에서 복사했습니다 — PC로 보낼까요?` → `POST /api/clipboard -> HTTP 200` → 노트북 `Get-Clipboard` == `V5-DEVICE-COPY-9012` |
| 에코 억제 | 자기 push가 알림으로 되돌아오지 않음 | push 후 `hostSig == pushedSig`, 토스트 숨김·배지 없음 |
| 업스트림 업데이트 대응 | 패치가 사라지면 자동 재적용 | 작업 스케줄러 `TailRemote-ClipboardPatch-Watch`(15분 주기, RL HIGHEST) |

## 함정 (직접 겪은 것)

- **페이지 로드 시점에 이미 있던 클립보드는 "기준값"으로만 기록**하고 알리지 않습니다. 빈 클립보드였다가 나중에 복사되면(빈 → 내용) 정상적으로 알립니다. 이 구분이 없으면 로드 직후 첫 복사를 조용히 삼키거나, 로드만 해도 과거 클립보드 알림이 뜹니다.
- **`curl` 단독으로 `POST /api/clipboard` 하면 403** — 뷰어 세션(같은 origin + 쿠키)이 있어야 통과합니다. 검증은 브라우저 페이지 안에서 하세요.
- 감지 로그는 반복되는 줄을 `… 같은 줄 xN`으로 접습니다. 그래서 3초 폴링 `GET /api/clipboard -> HTTP 200`이 로그를 덮지 않습니다.
- 기기 클립보드 읽기는 **권한이 없으면 조용히 건너뛰고** 진단 로그에 1회만 남깁니다(`기기 클립보드 읽기 불가(NotAllowedError)`) — 알림 폭주·권한 팝업 반복을 막기 위함입니다. 그 경우 폰에서는 붙여넣기 후 `[PC로 보내기]`를 쓰면 됩니다.
- **업스트림 업데이터가 `app.js`를 통째로 교체**하면 패치가 사라집니다. `--apply`는 백업(pristine)에서 항상 다시 생성하므로 업데이트 후에도 한 번 돌리면 v5로 복구됩니다(멱등 — 두 번 돌려도 결과 동일).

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
`v4 설치본 → v5 업그레이드(백업에서 재생성)`를 검증합니다.

## 파일 구성

| 파일 | 설명 |
|------|------|
| `patch-tailremote.mjs` | 패치 본체 (`--check/--apply/--restore`, 기본 대상 `C:\Program Files\TailRemote\Web\app.js`) |
| `apply-patch.ps1` | 관리자 권한 승격 포함 적용 스크립트 |
| `restore-patch.ps1` | 관리자 권한 승격 포함 원복 스크립트 |
| `test/patch.test.mjs` | 적용/복원/멱등성/업그레이드 테스트 |

## ☕ 후원 (Solana)

- SOL·USDC·USDT 전부 한 주소로 (SPL 토큰만, 다른 네트워크로 보내면 회수 불가):
  `7ezFFRe8fvEPPFySXcgUZoh9sHWN7De7gDCEVceVgDGm`
- 다른 주소를 요구하는 anywhere는 사칭입니다.
- 가장 큰 지원은 스토어 구매, 그다음이 코인입니다.
