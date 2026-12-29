param(
  [switch]$Elevate,
  [string]$Target = "C:\Program Files\TailRemote\Web\app.js"
)

$ErrorActionPreference = "Stop"

$principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
$isAdmin = $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)

$scriptPath = Join-Path $PSScriptRoot "patch-tailremote.mjs"

if (-not $isAdmin) {
  if ($Elevate) {
    $argList = "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`" -Target `"$Target`""
    Start-Process -FilePath "powershell.exe" -Verb RunAs -ArgumentList $argList
    exit 0
  }

  Write-Host "[관리자 권한 필요] 'C:\Program Files\TailRemote\Web\app.js'는 관리자 권한으로만 수정할 수 있습니다." -ForegroundColor Yellow
  Write-Host ""
  Write-Host "방법 1) 관리자 권한 PowerShell을 열어 아래 명령을 실행하세요:" -ForegroundColor Cyan
  Write-Host "  powershell -NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`""
  Write-Host ""
  Write-Host "방법 2) 이 PC 앞에서 UAC 승인을 직접 누를 수 있다면:" -ForegroundColor Cyan
  Write-Host "  powershell -NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`" -Elevate"
  exit 1
}

node $scriptPath --apply --target $Target
exit $LASTEXITCODE
