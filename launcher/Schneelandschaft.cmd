@echo off
setlocal
title Schneelandschaft
set "SELF=%~f0"
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; $src=Get-Content -LiteralPath $env:SELF -Raw; $i=$src.LastIndexOf('#__PS_START__'); if($i -lt 0){ Write-Host 'Launcher beschaedigt.'; exit 1 }; $ps=Join-Path $env:TEMP ('schneelandschaft-launcher-' + [guid]::NewGuid().ToString('N') + '.ps1'); Set-Content -LiteralPath $ps -Value $src.Substring($i+13) -Encoding UTF8; & $ps"
if errorlevel 1 pause
exit /b 0
#__PS_START__
# Schneelandschaft Launcher
# Laedt die neueste Version von GitHub, installiert sie nach
# %LOCALAPPDATA%\Schneelandschaft und startet die App. Einstellungen und Log
# im Unterordner "Daten" bleiben bei Updates erhalten.
# Diese Datei ist absichtlich reines ASCII.

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$Repo = 'KarateSwenni/schneelandschaft'
$Root = Join-Path $env:LOCALAPPDATA 'Schneelandschaft'
$App = Join-Path $Root 'app'
$Exe = Join-Path $App 'Schneelandschaft.exe'
$VersionFile = Join-Path $App 'version.txt'
$Log = Join-Path $Root 'launcher.log'
$Base = "https://github.com/$Repo/releases/latest/download"
$VersionUrl = "$Base/version.txt"
$ZipUrl = "$Base/Schneelandschaft.zip"

$TmpRoot = Join-Path $env:TEMP ('schneelandschaft-update-' + [guid]::NewGuid().ToString('N'))
$TmpZip = Join-Path $TmpRoot 'Schneelandschaft.zip'
$TmpExtract = Join-Path $TmpRoot 'extract'
$TmpApp = Join-Path $TmpExtract 'Schneelandschaft-portable'

function Write-Log($Message) {
  try {
    New-Item -ItemType Directory -Force -Path $Root | Out-Null
    $line = '[{0}] {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Message
    Add-Content -LiteralPath $Log -Value $line -Encoding UTF8
  } catch {
    # Ein fehlendes Log darf den Start nie verhindern.
  }
}

function Show-Error($Message) {
  Write-Log ('FEHLER: ' + $Message)
  try {
    Add-Type -AssemblyName System.Windows.Forms
    [System.Windows.Forms.MessageBox]::Show(
      $Message,
      'Schneelandschaft',
      'OK',
      'Error'
    ) | Out-Null
  } catch {
    Write-Host $Message
  }
}

function Get-RemoteVersion {
  try {
    $content = (Invoke-WebRequest -UseBasicParsing -Uri $VersionUrl -TimeoutSec 8).Content
    return ($content -as [string]).Trim()
  } catch {
    return $null
  }
}

function Get-LocalVersion {
  if (Test-Path -LiteralPath $VersionFile) {
    return ((Get-Content -LiteralPath $VersionFile -Raw).Trim())
  }
  return ''
}

try {
  New-Item -ItemType Directory -Force -Path $Root | Out-Null
  Write-Log 'Launcher gestartet.'

  $running = Get-Process -Name 'Schneelandschaft' -ErrorAction SilentlyContinue
  if ($running -and (Test-Path -LiteralPath $Exe)) {
    Write-Log 'App laeuft bereits - oeffne vorhandene Instanz.'
    Start-Process -FilePath $Exe
    exit 0
  }

  $remote = Get-RemoteVersion
  $local = Get-LocalVersion
  $needsUpdate = -not (Test-Path -LiteralPath $Exe)

  if (-not $needsUpdate -and $remote) {
    try {
      $needsUpdate = ([version]$remote -gt [version]$local)
    } catch {
      $needsUpdate = $remote -ne $local
    }
  }

  if ($needsUpdate) {
    if (-not $remote) {
      if (Test-Path -LiteralPath $Exe) {
        Write-Log 'GitHub nicht erreichbar - starte vorhandene Version.'
        Start-Process -FilePath $Exe -WorkingDirectory $App
        exit 0
      }
      Show-Error 'Die Schneelandschaft konnte nicht von GitHub geladen werden. Bitte die Internetverbindung pruefen.'
      exit 1
    }

    Write-Host ''
    Write-Host '  Schneelandschaft wird von GitHub geladen ...'
    Write-Host "  Version $remote"
    Write-Host ''
    Write-Log "Lade Version $remote ..."

    New-Item -ItemType Directory -Force -Path $TmpRoot | Out-Null
    Invoke-WebRequest -UseBasicParsing -Uri $ZipUrl -OutFile $TmpZip -TimeoutSec 600
    Expand-Archive -LiteralPath $TmpZip -DestinationPath $TmpExtract -Force

    if (-not (Test-Path -LiteralPath (Join-Path $TmpApp 'Schneelandschaft.exe'))) {
      throw 'Das heruntergeladene Paket ist unvollstaendig.'
    }

    New-Item -ItemType Directory -Force -Path $App | Out-Null
    Write-Host '  Installiere ...'

    # /MIR spiegelt die neue Version, /XD Daten schuetzt Einstellungen und Log.
    $robocopyArgs = '"{0}" "{1}" /MIR /XD Daten /NFL /NDL /NJH /NJS /R:2 /W:2' -f $TmpApp, $App
    $copy = Start-Process -FilePath 'robocopy.exe' -ArgumentList $robocopyArgs -Wait -PassThru -WindowStyle Hidden
    if ($copy.ExitCode -ge 8) {
      throw ('Kopieren fehlgeschlagen (robocopy ' + $copy.ExitCode + ').')
    }

    Set-Content -LiteralPath $VersionFile -Value $remote -Encoding ASCII
    Write-Log "Version $remote installiert."
    Write-Host '  Fertig.'
  } else {
    Write-Log ("Version {0} ist aktuell." -f $local)
  }

  if (-not (Test-Path -LiteralPath $Exe)) {
    throw 'Schneelandschaft.exe fehlt nach der Installation.'
  }

  Start-Process -FilePath $Exe -WorkingDirectory $App
  exit 0
} catch {
  Write-Log ('FEHLER: ' + $_.Exception.Message)
  if (Test-Path -LiteralPath $Exe) {
    Write-Log 'Starte vorhandene Version trotz Fehler.'
    Start-Process -FilePath $Exe -WorkingDirectory $App
    exit 0
  }
  Show-Error ('Start fehlgeschlagen: ' + $_.Exception.Message)
  exit 1
} finally {
  Remove-Item -LiteralPath $TmpRoot -Recurse -Force -ErrorAction SilentlyContinue
}
