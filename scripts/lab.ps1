<#
  Windows helper for ITSM Vuln Lab (needs Docker Desktop only).
  Usage:  .\scripts\lab.ps1 build | db | run | reset
  Optional: $env:ADDR = "127.0.0.1:8088" to keep the app local-only.
#>
param([Parameter(Mandatory)][ValidateSet('build','db','run','reset')][string]$Cmd)
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
$env:DOCKER_BUILDKIT = '1'
switch ($Cmd) {
  'build' { docker build --target bin --build-arg TARGETOS=windows --output type=local,dest=. .; Write-Host 'built .\itsm-lab.exe' }
  'db'    { docker compose up -d db }
  'run'   { docker compose up -d db; Start-Sleep 3; .\itsm-lab.exe }
  'reset' { .\itsm-lab.exe --reset }
}
