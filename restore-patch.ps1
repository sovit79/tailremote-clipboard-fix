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

  Write-Host "[관리자 권한 필요] 원본 복구도 관리자 권한 PowerShell에서 실행해야 합니다." -ForegroundColor Yellow
  Write-Host "  powershell -NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`""
  Write-Host "또는 -Elevate 옵션을 붙이면 UAC 창을 통해 실행합니다." -ForegroundColor Cyan
  exit 1
}

node $scriptPath --restore --target $Target
exit $LASTEXITCODE
