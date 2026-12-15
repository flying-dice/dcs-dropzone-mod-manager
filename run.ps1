<#
.SYNOPSIS
  DCS Dropzone - launcher logic (called by run.bat; double-click run.bat to run the app).

.DESCRIPTION
  Checks Node.js and npm, verifies that node_modules is complete and up to
  date with package.json / package-lock.json, installs or cleanly repairs
  the dependencies when needed, then starts the app with `npm run dev`.

.PARAMETER CheckOnly
  Run only the checks and report the result. Nothing is installed or launched.
  Exit code 0 means everything is ready to run.

.PARAMETER Prod
  Build the app (electron-vite build) and run it via `npm start`
  (electron-vite preview) instead of development mode.

.EXAMPLE
  .\run.bat              Check dependencies, install if needed, run the app (dev mode).
  .\run.bat -CheckOnly   Verify Node.js, npm and dependencies, then exit.
  .\run.bat -Prod        Check dependencies, install if needed, run a production build.

.NOTES
  Exit codes: 0 = checks passed / app closed cleanly, 1 = a check or install
  failed, otherwise the exit code of the app process is passed through.
#>
param(
    [switch]$CheckOnly,
    [switch]$Prod
)

# Always operate on the folder this script lives in, no matter where it was
# invoked from (double-click, shortcut, or a terminal in another directory).
if ($PSScriptRoot) { Set-Location $PSScriptRoot }

function Write-Step { param($Msg) Write-Host "[*] $Msg" -ForegroundColor Cyan }
function Write-Ok   { param($Msg) Write-Host "[+] $Msg" -ForegroundColor Green }
function Write-Warn { param($Msg) Write-Host "[!] $Msg" -ForegroundColor Yellow }

function Fail {
    param($Msg)
    Write-Host "[!] Error: $Msg" -ForegroundColor Red
    exit 1
}

# Re-read PATH from the registry. Needed when Node.js was installed after this
# terminal/session started, or was just installed below via winget.
function Refresh-Path {
    $machine = [Environment]::GetEnvironmentVariable('Path', 'Machine')
    $user    = [Environment]::GetEnvironmentVariable('Path', 'User')
    $env:Path = "$machine;$user"
    if (Test-Path "$env:ProgramFiles\nodejs") {
        $env:Path = "$env:Path;$env:ProgramFiles\nodejs"
    }
}

# A folder existing is not proof of a finished install: an interrupted
# `npm install` can leave node_modules behind with no Electron binary in it.
# So check the files the launcher actually needs, plus whether package.json /
# package-lock.json changed after the last install (npm stamps that into
# node_modules\.package-lock.json).
$requiredPaths = @(
    'node_modules\.package-lock.json',
    'node_modules\.bin\electron-vite.cmd',
    'node_modules\.bin\electron-builder.cmd',
    'node_modules\electron\dist\electron.exe'
)

function Get-MissingDependencies {
    $missing = @()
    foreach ($path in $requiredPaths) {
        if (!(Test-Path $path)) { $missing += $path }
    }
    if ($missing.Count -eq 0) {
        $stamp = (Get-Item 'node_modules\.package-lock.json').LastWriteTime
        foreach ($file in 'package.json', 'package-lock.json') {
            if ((Test-Path $file) -and ((Get-Item $file).LastWriteTime -gt $stamp)) {
                $missing += "$file (changed since the last install)"
            }
        }
    }
    return $missing
}

Write-Host "---------------------------------------------------" -ForegroundColor Cyan
Write-Host "DCS Dropzone Mod Manager - Launcher" -ForegroundColor Cyan
Write-Host "---------------------------------------------------" -ForegroundColor Cyan

# ---------------------------------------------------------------- Node.js ---
if (!(Get-Command node -ErrorAction SilentlyContinue)) { Refresh-Path }

if (!(Get-Command node -ErrorAction SilentlyContinue)) {
    if (Get-Command winget -ErrorAction SilentlyContinue) {
        $answer = $null
        try {
            $answer = Read-Host "Node.js was not found. Install Node.js LTS now with winget? [Y/n]"
        } catch {
            $answer = 'n'  # no interactive console (e.g. redirected stdin)
        }
        if ($answer -notmatch '^[nN]') {
            Write-Step "Installing Node.js LTS via winget (this can take a few minutes)..."
            winget install --id OpenJS.NodeJS.LTS --exact --accept-package-agreements --accept-source-agreements --silent
            Refresh-Path
        }
    }
    if (!(Get-Command node -ErrorAction SilentlyContinue)) {
        Fail "Node.js is not installed. Install Node.js v20.16.0 or higher from https://nodejs.org/ then double-click run.bat again."
    }
}

$nodeRaw = ((& node --version) | Select-Object -First 1).Trim().TrimStart('v')
try {
    $nodeVersion = [Version]$nodeRaw
} catch {
    $nodeVersion = $null
}

if ($nodeVersion) {
    # package.json asks for "^20.16.0": older than 20.16.0 cannot run this app,
    # but a newer major (21+, 22+, 24 LTS, ...) is only a warning - it normally
    # works, so do not block the launch on the user's machine.
    if ($nodeVersion -lt [Version]'20.16.0') {
        Fail "Node.js $nodeRaw is too old. This app requires Node.js v20.16.0 or higher (see 'engines' in package.json). Install the current LTS from https://nodejs.org/ then try again."
    } elseif ($nodeVersion.Major -ne 20) {
        Write-Warn "Node.js $nodeRaw detected (package.json allows >=20.16.0 - newer majors normally work)."
    } else {
        Write-Ok "Node.js $nodeRaw"
    }
} else {
    Write-Warn "Could not parse Node.js version from '$nodeRaw'. Continuing anyway."
}

# -------------------------------------------------------------------- npm ---
if (!(Get-Command npm -ErrorAction SilentlyContinue)) { Refresh-Path }
if (!(Get-Command npm -ErrorAction SilentlyContinue)) {
    Fail "npm was not found. npm normally ships with Node.js - reinstall Node.js from https://nodejs.org/ then try again."
}
Write-Ok "npm $(& npm --version)"

# ------------------------------------------------------------- dependencies ---
$missing = @(Get-MissingDependencies)

if ($missing.Count -gt 0) {
    Write-Warn "Dependencies are missing or out of date:"
    $missing | ForEach-Object { Write-Host "    - $_" -ForegroundColor Yellow }

    if ($CheckOnly) {
        Fail "Dependencies are not ready. Double-click run.bat (without -CheckOnly) to install them."
    }

    Write-Step "Installing dependencies with 'npm install' (the first run can take several minutes)..."
    & npm install
    $needsCleanRepair = ($LASTEXITCODE -ne 0)
    if ($needsCleanRepair) {
        Write-Warn "'npm install' failed with exit code $LASTEXITCODE. Trying a clean reinstall..."
    }

    $missing = @(Get-MissingDependencies)
    if ($missing.Count -gt 0) { $needsCleanRepair = $true }

    if ($needsCleanRepair) {
        # npm can also consider an interrupted install 'done' and skip re-running
        # Electron's download step, leaving node_modules behind without a binary.
        # A clean install (which removes node_modules first) repairs both cases.
        if ($missing.Count -gt 0) {
            Write-Warn "Dependencies are incomplete. Reinstalling cleanly..."
            $missing | ForEach-Object { Write-Host "    - $_" -ForegroundColor Yellow }
        }
        Write-Step "Removing node_modules and running a clean install..."
        Remove-Item -Recurse -Force 'node_modules' -ErrorAction SilentlyContinue
        if (Test-Path 'package-lock.json') { & npm ci } else { & npm install }
        if ($LASTEXITCODE -ne 0) {
            Fail "Dependency installation failed with exit code $LASTEXITCODE. Check your internet connection, then double-click run.bat again - or manually: delete the node_modules folder and run 'npm install' in this folder."
        }
        $missing = @(Get-MissingDependencies)
        if ($missing.Count -gt 0) {
            Fail ("Dependencies are still missing after reinstalling: " + ($missing -join ', '))
        }
    }
    Write-Ok "Dependencies installed successfully."
} else {
    Write-Ok "Dependencies found and up to date."
}

if ($CheckOnly) {
    Write-Ok "Everything is ready. Start the app by double-clicking run.bat (add -Prod for a production build)."
    exit 0
}

# -------------------------------------------------------------------- run ---
if ($Prod) {
    Write-Step "Building the production app ('electron-vite build')..."
    & npm exec -- electron-vite build
    if ($LASTEXITCODE -ne 0) {
        Fail "Production build failed with exit code $LASTEXITCODE (see the output above)."
    }
    Write-Step "Starting the application (production)..."
    & npm start
} else {
    Write-Step "Starting the application in development mode ('npm run dev')..."
    & npm run dev
}

# Pass the app's exit code back to run.bat so a failed launch stays on screen.
if ($LASTEXITCODE) { exit $LASTEXITCODE }
exit 0
