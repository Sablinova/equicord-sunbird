param(
    [switch]$CloneUpstreams,
    [switch]$InstallToSunbird
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

foreach ($tool in @("git", "node", "npm")) {
    if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
        throw "Required tool '$tool' was not found on PATH. Install Git and Node.js first."
    }
}

if ($CloneUpstreams) {
    New-Item -ItemType Directory -Force -Path (Join-Path $Root "vendor") | Out-Null

    $sunbirdDir = Join-Path $Root "vendor\sunbird"
    if (-not (Test-Path $sunbirdDir)) {
        git clone --depth 1 https://github.com/sunbird-tools/sunbird.git $sunbirdDir
    }

    $equicordDir = Join-Path $Root "vendor\Equicord"
    if (-not (Test-Path $equicordDir)) {
        git clone --depth 1 https://github.com/Equicord/Equicord.git $equicordDir
    }

    $upstreamDts = Join-Path $sunbirdDir "crates\runtime\phoenix.d.ts"
    if (Test-Path $upstreamDts) {
        Copy-Item -Force $upstreamDts (Join-Path $Root "types\phoenix.d.ts")
        Write-Host "Updated types\phoenix.d.ts from upstream sunbird."
    }
}

npm install
npm run typecheck
npm run build

if ($InstallToSunbird) {
    $targets = New-Object System.Collections.Generic.List[string]
    $targets.Add((Join-Path $env:LOCALAPPDATA "DiscordPhoenix\sunbird\plugins"))
    foreach ($channel in @("Discord", "DiscordPTB", "DiscordCanary")) {
        $channelHome = Join-Path $env:LOCALAPPDATA "$channel\phoenix\sunbird"
        if (Test-Path $channelHome) {
            $targets.Add((Join-Path $channelHome "plugins"))
        }
    }
    foreach ($targetDir in $targets) {
        New-Item -ItemType Directory -Force -Path $targetDir | Out-Null
        Copy-Item -Force (Join-Path $Root "dist\*.js") $targetDir
        Write-Host "Copied built plugins to $targetDir"
    }
}
