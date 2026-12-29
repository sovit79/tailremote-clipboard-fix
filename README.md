# TailRemote Clipboard Patch

**Bidirectional clipboard sync for [TailRemote](https://tailremote.com) — copy on the host PC, paste in your browser; type/paste here, send it to the host PC — one click, anytime.**

TailRemote's built-in clipboard sync drops rich/clipboard content (copied from Chrome, VS Code, Antigravity, etc.) and gives you no manual way to re-sync. This small, safe, reversible patch fixes that and adds a persistent **📋 Clipboard** toolbar button (shortcut: `Alt+Shift+C`) with a modal for manual two-way sync:

- **⬇️ Host PC → here**: fetch the host clipboard (`GET /api/clipboard`), show it in the modal, and copy it to your local clipboard (with an `execCommand` fallback for Safari/iOS/Firefox/HTTP).
- **⬆️ Here → host PC**: send modal/local text to the host (`POST /api/clipboard`), then paste on the PC with `Ctrl+V`.
- **Rich-copy fix**: `clipboard-rich` messages are no longer swallowed — plain text is fetched from the host.
- **Optional tab-focus auto-sync** (off by default) and a built-in diagnostic log for `/api/clipboard` requests.

> v4 targets the 2026-12-29 TailRemote build (`app.js`, 183,595 bytes). The older v3 patch no longer matches newer builds.

## Install

Run PowerShell **as Administrator**:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "d:\github\tailremote-clipboard-fix\apply-patch.ps1"
```

- The original is backed up to `C:\Program Files\TailRemote\Web\app.js.orig.bak`.
- JavaScript syntax is validated before anything is overwritten.
- Afterwards, hard-refresh your TailRemote tab (`Ctrl+Shift+R` / `Cmd+Shift+R`).

After a TailRemote update, `app.js` may be overwritten. Re-check compatibility first:

```powershell
node "d:\github\tailremote-clipboard-fix\patch-tailremote.mjs" --check
```

`READY TO PATCH` means this patch fits your build; anything else means the patch signatures need updating for the new build.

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

# TailRemote 클립보드 복사·붙여넣기 패치 (v4)

이 폴더는 `C:\Program Files\TailRemote\Web\app.js`의 클립보드 동기화 버그를 고치고, 언제든 1클릭으로 복사·붙여넣기를 동기화할 수 있는 **`📋 Clipboard` 툴바 버튼 + 모달 + 탭 전환 자동 동기화** 기능을 추가하는 안전·가역 패치입니다.

> v4는 2026-12-29 설치본(`app.js`, 183,595 bytes)에 맞춰 다시 작성했습니다. 구 v3 패치는 새 빌드와 시그니처가 맞지 않아 더 이상 적용되지 않습니다.

---

## 무엇을 고치나요?

1. **PC → 접속 기기 (서식 포함 복사 무시 버그 수정)**
   - 기존: PC에서 서식 포함 글(`clipboard-rich`)을 복사하면 클라이언트가 메시지를 그대로 버려서 텍스트가 넘어오지 않음
   - 수정: `clipboard-rich` 수신 시에도 기존 `GET /api/clipboard` 패치 경로(`G(t)`)를 실행해 순수 텍스트를 받아오도록 변경
2. **상시 `📋 Clipboard` 툴바 버튼 + 모달 추가 (`Alt+Shift+C`)**
   - **⬇️ PC → 여기로 가져오기**: 호스트 PC 클립보드 텍스트를 불러와 모달에 표시 + 클릭 제스처 안에서 로컬 클립보드에 즉시 복사 (`execCommand` 폴백 포함 → Safari/iOS/Firefox/HTTP에서도 동작)
   - **⬆️ 여기 → PC로 보내기**: 모달에 붙여넣은 글(또는 로컬 클립보드)을 `POST /api/clipboard` (`{text}`)로 PC에 즉시 전송 → 이후 PC에서 `Ctrl+V` 또는 우클릭 붙여넣기 가능
   - **탭 전환 시 자동 동기화(Auto-Sync, 기본 OFF)**: 체크 시, 브라우저 탭으로 돌아올 때 바뀐 로컬 클립보드 텍스트를 PC로 자동 전송 (중복 전송 방지 포함)
   - **진단 로그**: 모달 하단에서 `/api/clipboard` 요청 결과(HTTP 코드/오류)를 확인·복사 가능

기본 클립보드 동기화(복사 시 자동 전송, 붙여넣기 시 자동 동기화)는 TailRemote 자체 기능이 담당합니다. 이 패치는 그 위에 **수동 양방향 버튼**과 **rich 복사 버그 수정**을 더합니다.

---

## 적용 방법 (관리자 권한 PowerShell)

1. 시작 메뉴에서 **PowerShell** 우클릭 → **관리자 권한으로 실행**
2. 아래 명령 실행:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "d:\github\tailremote-clipboard-fix\apply-patch.ps1"
```

- 원본 파일은 자동으로 `C:\Program Files\TailRemote\Web\app.js.orig.bak`에 백업됩니다 (최초 적용 시 1회).
- 적용 전 `node --check`로 문법 검증을 통과해야만 파일을 덮어씁니다.
- 적용 후 접속 중인 TailRemote 브라우저 탭에서 **강력 새로고침 (`Ctrl+Shift+R` / 맥 `Cmd+Shift+R`)** 하세요.

> `TailRemote` 업데이트 시 `app.js`가 덮어씌워질 수 있습니다. 업데이트 후에는 `--check`로 호환 여부를 확인하세요:
> ```powershell
> node "d:\github\tailremote-clipboard-fix\patch-tailremote.mjs" --check
> ```
> `READY TO PATCH`가 아니면 패치 시그니처를 새 빌드에 맞춰 수정해야 합니다.

---

## 원복 (롤백) 방법

관리자 권한 PowerShell에서 실행:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "d:\github\tailremote-clipboard-fix\restore-patch.ps1"
```

백업(`app.js.orig.bak`)으로 바이트 단위 복원됩니다.

---

## 테스트

```bash
node --test test/patch.test.mjs
```

설치본 `app.js`(또는 `TAILREMOTE_PRISTINE_APP_JS` 환경변수로 지정한 파일)를 pristine 기준으로 삼아
`--check → --apply → 문법검사 → 멱등 재적용 → --restore 바이트 일치`를 검증합니다.

## 파일 구성

| 파일 | 설명 |
|------|------|
| `patch-tailremote.mjs` | 패치 본체 (`--check/--apply/--restore`, 기본 대상 `C:\Program Files\TailRemote\Web\app.js`) |
| `apply-patch.ps1` | 관리자 권한 승격 포함 적용 스크립트 |
| `restore-patch.ps1` | 관리자 권한 승격 포함 원복 스크립트 |
| `test/patch.test.mjs` | 적용/복원/멱등성 테스트 |
