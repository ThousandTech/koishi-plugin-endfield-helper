param(
  [ValidateSet('check','unit','render','mock','live','live-sync-panel')][string]$Mode = 'check',
  [string[]]$Command = @('理智'),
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
      $cliArgs = @('run','cli','--','--mock')
      foreach ($item in $Command) { $cliArgs += @('--command',$item) }
      if ($Output) { $cliArgs += @('--render',$Output) }
      & npm @cliArgs
    }
    'live' {
      $cliArgs = @('run','cli','--','--live')
      foreach ($item in $Command) { $cliArgs += @('--command',$item) }
      if ($Output) { $cliArgs += @('--render',$Output) }
      & npm @cliArgs
    }
    'live-sync-panel' {
      $cliArgs = @('run','cli','--','--live','--sync-panel')
      & npm @cliArgs
    }
  }
  if ($LASTEXITCODE -ne 0) { throw "Endfield check failed (exit $LASTEXITCODE)" }
} finally { Pop-Location }
