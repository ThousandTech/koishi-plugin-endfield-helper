param(
  [ValidateSet('check','unit','render','mock','live')][string]$Mode = 'check',
  [string]$Command = '理智',
  [string]$Output = ''
)
$ErrorActionPreference = 'Stop'
Push-Location (Split-Path $PSScriptRoot -Parent)
try {
  switch ($Mode) {
    'check' { & npm run check }
    'unit' { & npm test }
    'render' { & npm run test:render }
    'mock' {
      $cliArgs = @('run','cli','--','--mock','--command',$Command)
      if ($Output) { $cliArgs += @('--render',$Output) }
      & npm @cliArgs
    }
    'live' {
      $cliArgs = @('run','cli','--','--live','--command',$Command)
      if ($Output) { $cliArgs += @('--render',$Output) }
      & npm @cliArgs
    }
  }
  if ($LASTEXITCODE -ne 0) { throw "Endfield check failed (exit $LASTEXITCODE)" }
} finally { Pop-Location }
