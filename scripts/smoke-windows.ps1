# Installs the program for this user, opens it, looks whether it stays, and removes it.
param([string]$Setup)
$ErrorActionPreference = 'Stop'
Start-Process $Setup '/S' -Wait
$dir = "$env:LOCALAPPDATA\Programs\We1ssMusic"
$env:WE1SSMUSIC_DATA = "$env:RUNNER_TEMP\data"
$app = Start-Process "$dir\We1ssMusic.exe" -PassThru
Start-Sleep 15
if ($app.HasExited) { throw "it closed with code $($app.ExitCode)" }
$app | Stop-Process
Start-Sleep 2
Start-Process "$dir\Uninstall.exe" '/S' -Wait
for ($i = 0; $i -lt 20 -and (Test-Path "$dir\We1ssMusic.exe"); $i++) { Start-Sleep 1 }
if (Test-Path "$dir\We1ssMusic.exe") { throw 'the program stayed after removal' }
'installed, opened and removed'
