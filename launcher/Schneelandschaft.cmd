@echo off
setlocal
title Schneelandschaft
set "SELF=%~f0"
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; $src=Get-Content -LiteralPath $env:SELF -Raw; $i=$src.LastIndexOf('#__PS_START__'); if($i -lt 0){ Write-Host 'Launcher beschaedigt.'; exit 1 }; $ps=Join-Path $env:TEMP ('schneelandschaft-launcher-' + [guid]::NewGuid().ToString('N') + '.ps1'); Set-Content -LiteralPath $ps -Value $src.Substring($i+13) -Encoding UTF8; & $ps"
if errorlevel 1 pause
exit /b 0
#__PS_START__
# Schneelandschaft Launcher
# Installiert die App beim ersten Start nach %LOCALAPPDATA%\Schneelandschaft
# und startet sie danach direkt. Updates prueft die App selbst - einmal beim
# Start (zeitlich entzerrt) und auf Klick im Tray-Menue. So fragen in einem
# Rechnerverbund nicht alle Instanzen gleichzeitig GitHub ab.
# Diese Datei ist absichtlich reines ASCII.

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$Repo = 'KarateSwenni/schneelandschaft'
$Root = Join-Path $env:LOCALAPPDATA 'Schneelandschaft'
$App = Join-Path $Root 'app'
$Exe = Join-Path $App 'Schneelandschaft.exe'
$Updater = Join-Path $App 'resources\app\updater.js'
$Log = Join-Path $Root 'launcher.log'
$Base = "https://github.com/$Repo/releases/latest/download"
$ZipUrl = "$Base/Schneelandschaft.zip"
$Icon = Join-Path $App 'schneeflocke.ico'
$Shortcut = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Schneelandschaft.lnk'

$TmpRoot = Join-Path $env:TEMP ('schneelandschaft-install-' + [guid]::NewGuid().ToString('N'))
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

function Start-App {
  Start-Process -FilePath $Exe -WorkingDirectory $App
}

# Legt einmalig eine Desktop-Verknuepfung mit Schneeflocken-Symbol an.
# Fehler duerfen den Programmstart nie verhindern.
function Ensure-Shortcut {
  try {
    if (Test-Path -LiteralPath $Shortcut) { return }

    $icon = $Icon
    if (-not (Test-Path -LiteralPath $icon)) {
      $icon = Join-Path $App 'resources\app\schneeflocke.ico'
    }

    $shell = New-Object -ComObject WScript.Shell
    $lnk = $shell.CreateShortcut($Shortcut)
    $lnk.TargetPath = $Exe
    $lnk.WorkingDirectory = $App
    $lnk.Description = 'Schneelandschaft'
    if (Test-Path -LiteralPath $icon) {
      $lnk.IconLocation = '{0},0' -f $icon
    }
    $lnk.Save()
    Write-Log 'Desktop-Verknuepfung angelegt.'
  } catch {
    Write-Log ('Desktop-Verknuepfung nicht angelegt: ' + $_.Exception.Message)
  }
}

try {
  New-Item -ItemType Directory -Force -Path $Root | Out-Null
  Write-Log 'Launcher gestartet.'

  # Erstinstallation oder eine alte Version ohne Updater-Modul.
  $needsInstall = (-not (Test-Path -LiteralPath $Exe)) -or (-not (Test-Path -LiteralPath $Updater))

  if (-not $needsInstall) {
    $running = Get-Process -Name 'Schneelandschaft' -ErrorAction SilentlyContinue
    if ($running) {
      Write-Log 'App laeuft bereits - oeffne vorhandene Instanz.'
    }
    Ensure-Shortcut
    Start-App
    exit 0
  }

  Write-Host ''
  Write-Host '  Schneelandschaft wird einmalig von GitHub installiert ...'
  Write-Host ''
  Write-Log 'Erstinstallation wird geladen.'

  New-Item -ItemType Directory -Force -Path $TmpRoot | Out-Null
  Invoke-WebRequest -UseBasicParsing -Uri $ZipUrl -OutFile $TmpZip -TimeoutSec 600

  # "Expand-Archive -Force" scheitert unter Windows PowerShell 5.1 an einer
  # fehlenden .NET-Ueberladung. Das Zielverzeichnis ist immer neu, daher
  # reicht hier die einfache Zwei-Argument-Variante.
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  [System.IO.Compression.ZipFile]::ExtractToDirectory($TmpZip, $TmpExtract)

  if (-not (Test-Path -LiteralPath (Join-Path $TmpApp 'Schneelandschaft.exe'))) {
    throw 'Das heruntergeladene Paket ist unvollstaendig.'
  }

  New-Item -ItemType Directory -Force -Path $App | Out-Null
  Write-Host '  Installiere ...'

  # /MIR spiegelt die neue Version, /XD Daten schuetzt Einstellungen und Log.
  # Wichtig: echte Anfuehrungszeichen, kein \" - sonst scheitert robocopy mit 16.
  $robocopyArgs = '"{0}" "{1}" /MIR /XD Daten /NFL /NDL /NJH /NJS /R:2 /W:2' -f $TmpApp, $App
  $copy = Start-Process -FilePath 'robocopy.exe' -ArgumentList $robocopyArgs -Wait -PassThru -WindowStyle Hidden
  if ($copy.ExitCode -ge 8) {
    throw ('Kopieren fehlgeschlagen (robocopy ' + $copy.ExitCode + ').')
  }
  if (-not (Test-Path -LiteralPath $Exe)) {
    throw 'Die App wurde kopiert, aber die EXE fehlt.'
  }

  Write-Log 'Installation abgeschlossen.'
  Write-Host '  Fertig.'
  Ensure-Shortcut
  Start-App
  exit 0
} catch {
  Write-Log ('FEHLER: ' + $_.Exception.Message)
  if (Test-Path -LiteralPath $Exe) {
    Write-Log 'Starte vorhandene Version trotz Fehler.'
    Start-App
    exit 0
  }
  Show-Error ('Start fehlgeschlagen: ' + $_.Exception.Message)
  exit 1
} finally {
  Remove-Item -LiteralPath $TmpRoot -Recurse -Force -ErrorAction SilentlyContinue
}
