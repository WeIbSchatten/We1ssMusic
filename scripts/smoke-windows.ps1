# Installs the program for this user, opens it, looks whether it stays, lets it update itself, and removes it.
param([string]$Setup)
$ErrorActionPreference = 'Stop'
Start-Process $Setup '/S' -Wait
$dir = "$env:LOCALAPPDATA\Programs\We1ssMusic"
$key = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\We1ssMusic'
$env:WE1SSMUSIC_DATA = "$env:RUNNER_TEMP\data"
$app = Start-Process "$dir\We1ssMusic.exe" -PassThru
Start-Sleep 15
if ($app.HasExited) { throw "it closed with code $($app.ExitCode)" }
$app | Stop-Process
Start-Sleep 2

# The release is made of the same installer; the mark in the registry shows that it ran again.
Set-ItemProperty $key DisplayVersion 'before'
$env:WE1SSMUSIC_UPDATES = 'http://127.0.0.1:8765/latest'
$env:WE1SSMUSIC_UPDATE_NOW = '1'
$server = Start-Process node "$PSScriptRoot\fake-release.mjs", $Setup, 'windows-x64-setup.exe' -PassThru -NoNewWindow
Start-Sleep 1
$old = Start-Process "$dir\We1ssMusic.exe" -PassThru
if (-not $old.WaitForExit(60000)) { throw 'the old version did not close' }
$new = $null
for ($i = 0; $i -lt 60 -and -not $new; $i++) {
  Start-Sleep 1
  $new = Get-Process We1ssMusic -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq "$dir\We1ssMusic.exe" }
}
if (-not $new) { throw 'the new version did not open' }
Start-Sleep 5
if ($new.HasExited) { throw 'the new version closed' }
if ((Get-ItemProperty $key).DisplayVersion -eq 'before') { throw 'the installer did not run' }
"updated: process $($old.Id) gave way to $($new.Id)"
$new | Stop-Process
$server | Stop-Process
Start-Sleep 2

Start-Process "$dir\Uninstall.exe" '/S' -Wait
for ($i = 0; $i -lt 20 -and (Test-Path "$dir\We1ssMusic.exe"); $i++) { Start-Sleep 1 }
if (Test-Path "$dir\We1ssMusic.exe") { throw 'the program stayed after removal' }
'installed, opened, updated and removed'
