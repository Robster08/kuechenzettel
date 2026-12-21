<#
.SYNOPSIS
  Richtet die Entwicklungsumgebung für Küchenzettel auf einem Windows-Rechner ein.

.DESCRIPTION
  Kann beliebig oft ausgeführt werden; bereits Erledigtes wird übersprungen.
    1. Werkzeuge prüfen (Git, Node.js, gitleaks, age, GitHub CLI per winget; Docker Desktop und Android Studio nur Hinweis)
    2. Git-Identität prüfen: Commits nur mit anonymer GitHub-Adresse (Repo ist öffentlich)
    3. Abhängigkeiten installieren (npm in app/)
    4. app/.env.local aus app/.env.example anlegen
    5. Docker-Zugriff prüfen
    6. Optional (-StartSupabase): lokale Supabase starten, anon-Key eintragen, Datenbank-Tests ausführen

  Bewusst NICHT enthalten: Konten anlegen, Anmeldungen, Geheimnisse setzen.
  Läuft mit Windows PowerShell 5.1 und PowerShell 7.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\bootstrap.ps1

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\bootstrap.ps1 -StartSupabase -Yes -GitHubUser Robster08
#>
[CmdletBinding()]
param(
    # Lokale Supabase starten, anon-Key in app/.env.local eintragen und pgTAP-Tests ausführen.
    [switch]$StartSupabase,
    # Fehlende Werkzeuge ohne Rückfrage per winget installieren.
    [switch]$Yes,
    # GitHub-Benutzername für die anonyme Commit-Adresse (sonst wird nachgefragt).
    [string]$GitHubUser
)

$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
$warnings = New-Object System.Collections.Generic.List[string]

function Write-Step([string]$text) { Write-Host "`n==> $text" -ForegroundColor Cyan }
function Write-Ok([string]$text) { Write-Host "    OK  $text" -ForegroundColor Green }
function Write-Info([string]$text) { Write-Host "        $text" }
function Add-Warning([string]$text) {
    Write-Host "    !!  $text" -ForegroundColor Yellow
    $warnings.Add($text)
}

function Update-SessionPath {
    # Nach winget-Installationen den PATH der laufenden Sitzung auffrischen.
    $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' +
                [Environment]::GetEnvironmentVariable('Path', 'User')
}

function Test-Command([string]$name) {
    return [bool](Get-Command $name -ErrorAction SilentlyContinue)
}

function Confirm-Action([string]$question) {
    if ($Yes) { return $true }
    $answer = Read-Host "    $question [J/n]"
    return ($answer -eq '' -or $answer -match '^[jJyY]')
}

function Install-WithWinget([string]$displayName, [string]$wingetId, [string]$command) {
    if (Test-Command $command) {
        Write-Ok "$displayName vorhanden"
        return
    }
    if (-not (Test-Command 'winget')) {
        Add-Warning "$displayName fehlt und winget ist nicht verfügbar - bitte manuell installieren."
        return
    }
    if (-not (Confirm-Action "$displayName fehlt. Jetzt per winget installieren?")) {
        Add-Warning "$displayName fehlt (Installation übersprungen)."
        return
    }
    winget install --id $wingetId -e --silent --accept-source-agreements --accept-package-agreements
    Update-SessionPath
    if (Test-Command $command) {
        Write-Ok "$displayName installiert"
    } else {
        Add-Warning "$displayName wurde installiert, ist aber in dieser Sitzung noch nicht im PATH. Neues Terminal öffnen und Skript erneut starten."
    }
}

function Get-NinjaVersion([string]$exe) {
    try { return [version]((& $exe --version | Select-Object -First 1).Trim()) } catch { return $null }
}

function Find-NewNinja {
    # winget legt ninja unter WinGet\Packages ab; der Eintrag in WinGet\Links ist nur ein Verweis.
    $packages = Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet\Packages'
    $found = Get-ChildItem $packages -Directory -Filter 'Ninja-build.Ninja_*' -ErrorAction SilentlyContinue |
        ForEach-Object { Join-Path $_.FullName 'ninja.exe' } | Where-Object { Test-Path $_ } | Select-Object -First 1
    if ($found) { return $found }
    $cmd = Get-Command ninja -ErrorAction SilentlyContinue
    if ($cmd) {
        $item = Get-Item $cmd.Source
        if ($item.LinkType -and $item.Target) { return @($item.Target)[0] }
        return $cmd.Source
    }
    return $null
}

function Update-SdkNinja([string]$sdk) {
    # Das ninja im SDK-CMake (1.10) kann keine Pfade über 260 Zeichen; ab 1.12 geht es mit LongPathsEnabled.
    $minimum = [version]'1.12'
    $sdkNinjas = @(Get-ChildItem (Join-Path $sdk 'cmake') -Directory -ErrorAction SilentlyContinue |
        ForEach-Object { Join-Path $_.FullName 'bin\ninja.exe' } | Where-Object { Test-Path $_ })
    if ($sdkNinjas.Count -eq 0) {
        Write-Info 'Noch kein CMake im Android-SDK (kommt mit dem ersten Build) - ninja-Prüfung beim nächsten Lauf.'
        return
    }
    $outdated = @($sdkNinjas | Where-Object { $v = Get-NinjaVersion $_; (-not $v) -or ($v -lt $minimum) })
    if ($outdated.Count -eq 0) {
        Write-Ok "ninja im Android-SDK unterstützt lange Pfade"
        return
    }
    if (-not (Confirm-Action "ninja im Android-SDK ist zu alt für lange Pfade. Durch ninja >= $minimum ersetzen (Original wird als ninja.exe.orig gesichert)?")) {
        Add-Warning 'ninja im Android-SDK ist zu alt - der C++-Build kann an langen Pfaden scheitern (siehe README, Abschnitt 1).'
        return
    }
    $newNinja = Find-NewNinja
    if ((-not $newNinja) -or ((Get-NinjaVersion $newNinja) -lt $minimum)) {
        if (-not (Test-Command 'winget')) {
            Add-Warning 'ninja >= 1.12 fehlt und winget ist nicht verfügbar - siehe README, Abschnitt 1.'
            return
        }
        winget install --id Ninja-build.Ninja -e --silent --accept-source-agreements --accept-package-agreements
        Update-SessionPath
        $newNinja = Find-NewNinja
    }
    if ((-not $newNinja) -or ((Get-NinjaVersion $newNinja) -lt $minimum)) {
        Add-Warning 'ninja >= 1.12 nicht gefunden - neues Terminal öffnen und Skript erneut starten.'
        return
    }
    foreach ($target in $outdated) {
        if (-not (Test-Path "$target.orig")) { Copy-Item $target "$target.orig" }
        Copy-Item $newNinja $target -Force
        Write-Ok "ninja $(Get-NinjaVersion $target) eingesetzt: $target"
    }
}

function Invoke-Native([string]$description, [scriptblock]$block) {
    # Externe Programme setzen $LASTEXITCODE statt Exceptions zu werfen.
    & $block
    if ($LASTEXITCODE -ne 0) { throw "$description ist fehlgeschlagen (Exit-Code $LASTEXITCODE)." }
}

# ---------------------------------------------------------------------------
Write-Step '1/6 Werkzeuge'
Update-SessionPath
Install-WithWinget 'Git' 'Git.Git' 'git'
Install-WithWinget 'Node.js (LTS)' 'OpenJS.NodeJS.LTS' 'node'
Install-WithWinget 'gitleaks' 'Gitleaks.Gitleaks' 'gitleaks'
# age: nur zum Entschlüsseln der nächtlichen Backups (README, Abschnitt „Backup“).
Install-WithWinget 'age' 'FiloSottile.age' 'age'
# GitHub CLI: CI-Läufe, Pull Requests und Dependabot-Meldungen im Terminal.
Install-WithWinget 'GitHub CLI' 'GitHub.cli' 'gh'
if (Test-Command 'gh') {
    # gh auth status schreibt auf stderr - wie bei Docker nur den Exit-Code auswerten.
    $ErrorActionPreference = 'Continue'
    gh auth status 2>&1 | Out-Null
    $ghExit = $LASTEXITCODE
    $ErrorActionPreference = 'Stop'
    if ($ghExit -eq 0) {
        Write-Ok 'GitHub CLI angemeldet'
    } else {
        Add-Warning 'GitHub CLI ist nicht angemeldet - selbst ausführen: gh auth login'
    }
}

if (Test-Command 'node') {
    $nodeMajor = [int]((node --version).TrimStart('v').Split('.')[0])
    if ($nodeMajor -lt 22) {
        Add-Warning "Node.js $nodeMajor ist zu alt (mindestens 22, CI nutzt 24): winget upgrade OpenJS.NodeJS.LTS"
    }
}

if (Test-Command 'docker') {
    Write-Ok 'Docker vorhanden'
} else {
    Add-Warning 'Docker Desktop fehlt - Installation siehe README, Abschnitt 1 (Admin-Rechte und Neustart nötig).'
}

$sdkPath = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { Join-Path $env:LOCALAPPDATA 'Android\Sdk' }
if (Test-Path (Join-Path $sdkPath 'platform-tools\adb.exe')) {
    Write-Ok "Android SDK vorhanden ($sdkPath)"
    if (-not $env:ANDROID_HOME) { Add-Warning 'ANDROID_HOME ist nicht gesetzt - siehe README, Abschnitt 1 (Android Studio).' }

    # Der C++-Teil des Android-Builds (z. B. react-native-reanimated) legt Ordner mit über 260 Zeichen an.
    $longPaths = (Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\FileSystem' -Name LongPathsEnabled -ErrorAction SilentlyContinue).LongPathsEnabled
    if ($longPaths -eq 1) {
        Write-Ok 'Lange Pfade in Windows erlaubt'
    } else {
        Add-Warning ("Lange Pfade sind in Windows nicht erlaubt - der Android-Build scheitert daran. In einer Admin-PowerShell: " +
            "Set-ItemProperty -Path 'HKLM:\SYSTEM\CurrentControlSet\Control\FileSystem' -Name LongPathsEnabled -Value 1 -Type DWord")
    }
    Update-SdkNinja $sdkPath
} else {
    Add-Warning 'Android Studio / Android SDK fehlt - nur für Emulator und lokale Builds nötig, siehe README.'
}

# ---------------------------------------------------------------------------
Write-Step '2/6 Git-Identität (öffentliches Repo: nur anonyme GitHub-Adresse)'
if (Test-Command 'git') {
    $email = git -C $repoRoot config user.email
    if ($email -match '@users\.noreply\.github\.com$') {
        Write-Ok "Commits laufen unter $(git -C $repoRoot config user.name) <$email>"
    } else {
        if (-not $GitHubUser) {
            $GitHubUser = Read-Host '    GitHub-Benutzername (für Name und noreply-Adresse der Commits)'
        }
        $user = $null
        if ($GitHubUser) {
            try { $user = Invoke-RestMethod "https://api.github.com/users/$GitHubUser" }
            catch { Add-Warning "GitHub-Nutzer '$GitHubUser' nicht abrufbar: $($_.Exception.Message)" }
        }
        if ($user) {
            $noreply = "$($user.id)+$($user.login)@users.noreply.github.com"
            git -C $repoRoot config user.name $user.login
            git -C $repoRoot config user.email $noreply
            Write-Ok "Gesetzt (nur für dieses Repo): $($user.login) <$noreply>"
        } elseif (-not $GitHubUser) {
            Add-Warning 'Keine Git-Identität gesetzt - vor dem ersten Commit nachholen (Skript erneut starten).'
        }
    }
}

# ---------------------------------------------------------------------------
Write-Step '3/6 Abhängigkeiten'
if (Test-Command 'npm') {
    Push-Location (Join-Path $repoRoot 'app')
    try { Invoke-Native 'npm install' { npm install --no-fund --no-audit } } finally { Pop-Location }
    Write-Ok 'App-Pakete installiert (app/node_modules)'
} else {
    Add-Warning 'npm fehlt - App-Pakete nicht installiert.'
}

# ---------------------------------------------------------------------------
Write-Step '4/6 Konfiguration'
$envExample = Join-Path $repoRoot 'app\.env.example'
$envLocal = Join-Path $repoRoot 'app\.env.local'
if (Test-Path $envLocal) {
    Write-Ok 'app/.env.local vorhanden (wird nicht überschrieben)'
} else {
    Copy-Item $envExample $envLocal
    Write-Ok 'app/.env.local aus .env.example angelegt'
}
$fnExample = Join-Path $repoRoot 'supabase\functions\.env.example'
$fnEnv = Join-Path $repoRoot 'supabase\functions\.env'
if (Test-Path $fnEnv) {
    Write-Ok 'supabase/functions/.env vorhanden (wird nicht überschrieben)'
} else {
    Copy-Item $fnExample $fnEnv
    Add-Warning 'supabase/functions/.env angelegt - für den KI-Import lokal GEMINI_API_KEY eintragen (siehe README).'
}

# ---------------------------------------------------------------------------
Write-Step '5/6 Docker-Zugriff'
$dockerReady = $false
if (Test-Command 'docker') {
    # PowerShell 5.1 macht aus umgeleitetem stderr Fehlerobjekte - hier nur Text auswerten, nicht abbrechen.
    $ErrorActionPreference = 'Continue'
    $dockerOutput = (docker info 2>&1 | Out-String)
    $dockerExit = $LASTEXITCODE
    $ErrorActionPreference = 'Stop'
    if ($dockerExit -eq 0) {
        $dockerReady = $true
        Write-Ok 'Docker-Engine erreichbar'
    } elseif ($dockerOutput -match 'permission denied|Zugriff verweigert|Access is denied') {
        Add-Warning ("Kein Zugriff auf Docker: Das Konto ist nicht in der Gruppe docker-users. In einer Admin-PowerShell: " +
            "Add-LocalGroupMember -Group docker-users -Member `"$env:USERDOMAIN\$env:USERNAME`" - danach ab- und wieder anmelden.")
    } else {
        Add-Warning 'Docker-Engine nicht erreichbar - Docker Desktop starten und warten, bis "Engine running" angezeigt wird.'
    }
}

# ---------------------------------------------------------------------------
Write-Step '6/6 Lokale Supabase'
if (-not $StartSupabase) {
    Write-Info 'Übersprungen. Mit -StartSupabase starten, Key eintragen und Datenbank-Tests ausführen.'
} elseif (-not $dockerReady) {
    Add-Warning 'Supabase nicht gestartet, weil Docker nicht erreichbar ist.'
} else {
    Push-Location $repoRoot
    try {
        Invoke-Native 'supabase start' { npx --yes supabase start }
        $status = npx --yes supabase status -o env | Out-String
        $keyMatch = [regex]::Match($status, '(?m)^(?:ANON_KEY|PUBLISHABLE_KEY)="?([^"\r\n]+)"?')
        if ($keyMatch.Success) {
            $content = Get-Content $envLocal -Raw -Encoding UTF8
            $content = [regex]::Replace($content, '(?m)^EXPO_PUBLIC_SUPABASE_ANON_KEY=.*$',
                "EXPO_PUBLIC_SUPABASE_ANON_KEY=$($keyMatch.Groups[1].Value)")
            [IO.File]::WriteAllText($envLocal, $content, (New-Object System.Text.UTF8Encoding($false)))
            Write-Ok 'Lokaler anon-Key in app/.env.local eingetragen'
            Write-Info 'URL dort: 10.0.2.2 für den Emulator; für ein echtes Handy die WLAN-IP dieses Rechners eintragen.'
        } else {
            Add-Warning 'anon-Key nicht gefunden - mit "npx supabase status" anzeigen und in app/.env.local eintragen.'
        }
        Invoke-Native 'supabase test db' { npx --yes supabase test db }
        Write-Ok 'Datenbank-Tests bestanden'
    } finally { Pop-Location }
}

# ---------------------------------------------------------------------------
Write-Host ''
if ($warnings.Count -eq 0) {
    Write-Host 'Fertig - alles eingerichtet.' -ForegroundColor Green
} else {
    Write-Host "Fertig, aber $($warnings.Count) Punkt(e) offen:" -ForegroundColor Yellow
    foreach ($w in $warnings) { Write-Host "  - $w" -ForegroundColor Yellow }
}
Write-Host @'

Nächste Schritte (siehe README):
  cd app; npx expo run:android      # App auf Emulator/Handy bauen und starten
  cd app; npm run check             # Lint, Format, Typecheck, Tests
'@
