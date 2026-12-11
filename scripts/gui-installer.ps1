$ErrorActionPreference = "Stop"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

function Resolve-InstallerArguments {
    param([object[]]$RawArgs)

    $params = @{}
    $stringParams = @("DiscordDir", "TargetDir")
    $switchParams = @("AllInOne", "InstallRecommended", "InstallAll", "InstallSunbird", "RegisterRepo", "Launch", "Help")

    for ($i = 0; $i -lt $RawArgs.Count; $i++) {
        $arg = [string]$RawArgs[$i]
        if ($arg -eq "--help" -or $arg -eq "-?" -or $arg -eq "-h" -or $arg -eq "-Help") {
            $params["Help"] = $true
            continue
        }

        if ($arg -match "^-([A-Za-z][A-Za-z0-9]*):$") {
            $name = $Matches[1]
            if ($i + 1 -ge $RawArgs.Count) {
                throw "Missing value for parameter -$name"
            }
            $val = $RawArgs[++$i]
            if ($name -in $switchParams) {
                $params[$name] = [bool]$val
            } elseif ($name -in $stringParams) {
                $params[$name] = [string]$val
            } else {
                throw "Unknown parameter: -$name"
            }
            continue
        }

        if ($arg -match "^-([A-Za-z][A-Za-z0-9]*):(.+)$") {
            $name = $Matches[1]
            $val = $Matches[2]
            if ($name -in $switchParams) {
                if ($val -match '^(\$?true|1)$') { $params[$name] = $true }
                elseif ($val -match '^(\$?false|0)$') { $params[$name] = $false }
                else { throw "Invalid boolean value '$val' for switch -$name" }
            } elseif ($name -in $stringParams) {
                $params[$name] = $val
            } else {
                throw "Unknown parameter: -$name"
            }
            continue
        }

        if ($arg -match "^-([A-Za-z][A-Za-z0-9]*)$") {
            $name = $Matches[1]
            if ($name -in $stringParams) {
                if ($i + 1 -ge $RawArgs.Count) {
                    throw "Missing value for parameter -$name"
                }
                $params[$name] = [string]$RawArgs[++$i]
            } elseif ($name -in $switchParams) {
                $params[$name] = $true
            } else {
                throw "Unknown parameter: -$name"
            }
            continue
        }

        throw "Unexpected argument: $arg"
    }

    return $params
}

function Invoke-EquicordSunbirdInstaller {
    param(
        [switch]$AllInOne,
        [switch]$InstallRecommended,
        [switch]$InstallAll,
        [switch]$InstallSunbird,
        [switch]$RegisterRepo,
        [switch]$Launch,
        [switch]$Help,
        [string]$DiscordDir = "",
        [string]$TargetDir = (Join-Path $env:LOCALAPPDATA "DiscordPhoenix\sunbird\plugins")
    )

    if ($Help) {
        Write-Host "Equicord -> Sunbird Installer"
        Write-Host "Usage:"
        Write-Host "  Run with no arguments to open the GUI installer."
        Write-Host "  -AllInOne installs Sunbird and registers Sablinova/equicord-sunbird without pre-installing plugins."
        Write-Host "  Flags: -AllInOne, -InstallRecommended, -InstallAll, -InstallSunbird, -RegisterRepo, -Launch, -DiscordDir <dir>, -TargetDir <dir>"
        return
    }

    $ExternalUrl = "https://github.com/Sablinova/equicord-sunbird/releases/latest/download/external.json"
    $BuiltinOverlap = @("clearURLs", "textReplace")
    $SunbirdHome = Split-Path -Parent $TargetDir
    $SunbirdLauncherDir = Join-Path $env:LOCALAPPDATA "Sunbird"
    $SunbirdLauncherExe = Join-Path $SunbirdLauncherDir "sunbird.exe"

    function Get-SunbirdArchAsset {
        $arch = [System.Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString()
        if ($arch -eq "Arm64") {
            return "sunbird-windows-aarch64.exe"
        }
        return "sunbird-windows-x86_64.exe"
    }

    function Test-PhoenixAppDir([string]$Dir) {
        if (-not $Dir -or -not (Test-Path $Dir -PathType Container)) { return $false }
        $hasMarker = (Test-Path (Join-Path $Dir "discord_media.exe") -PathType Leaf) -or (Test-Path (Join-Path $Dir "discord-packaging.json") -PathType Leaf)
        if (-not $hasMarker) { return $false }
        if (Test-Path (Join-Path $Dir "Update.exe")) { return $false }
        return $true
    }

    function Get-PhoenixBuildVersionKey([string]$Name) {
        if ($Name -notmatch '^phoenix-(\d+(?:\.\d+)*)$') { return $null }
        $parts = $Matches[1].Split('.')
        $padded = foreach ($p in $parts) { $p.PadLeft(10, '0') }
        return ($padded -join '.')
    }

    function Get-ChannelNewestPhoenixBuild([string]$ChannelDir) {
        if (-not $ChannelDir -or -not (Test-Path $ChannelDir -PathType Container)) { return $null }
        $bestDir = $null
        $bestKey = $null
        foreach ($sub in (Get-ChildItem -Path $ChannelDir -Directory -ErrorAction SilentlyContinue)) {
            $key = Get-PhoenixBuildVersionKey $sub.Name
            if (-not $key) { continue }
            if (-not (Test-PhoenixAppDir $sub.FullName)) { continue }
            if (-not $bestKey -or ([string]::CompareOrdinal($key, $bestKey) -gt 0)) {
                $bestKey = $key
                $bestDir = $sub.FullName
            }
        }
        return $bestDir
    }

    function Resolve-PhoenixAppDir([string]$Dir) {
        if (-not $Dir) { return "" }
        $trimmed = $Dir.Trim().TrimEnd('\', '/')
        if (-not (Test-Path $trimmed -PathType Container)) { return $trimmed }
        $appSub = Join-Path $trimmed "app"
        if (Test-PhoenixAppDir $appSub) { return $appSub }
        if (Test-PhoenixAppDir $trimmed) { return $trimmed }
        $channelBuild = Get-ChannelNewestPhoenixBuild $trimmed
        if ($channelBuild) { return $channelBuild }
        return $trimmed
    }

    function Get-ChannelSunbirdHome([string]$PhoenixAppDir) {
        if (-not $PhoenixAppDir) { return $null }
        $leaf = Split-Path -Leaf $PhoenixAppDir
        if (-not (Get-PhoenixBuildVersionKey $leaf)) { return $null }
        $parent = Split-Path -Parent $PhoenixAppDir
        if (-not $parent) { return $null }
        if (-not (Test-Path (Join-Path $parent "Update.exe") -PathType Leaf)) { return $null }
        return (Join-Path $parent "phoenix\sunbird")
    }

    function Find-DiscordPhoenixInstalls {
        $found = New-Object System.Collections.Generic.List[string]

        $standaloneDefault = Join-Path $env:LOCALAPPDATA "DiscordPhoenix\app"
        if (Test-PhoenixAppDir $standaloneDefault) {
            $found.Add($standaloneDefault)
        }

        foreach ($root in @($env:LOCALAPPDATA, (Join-Path $env:LOCALAPPDATA "Programs"))) {
            if (-not (Test-Path $root)) { continue }
            foreach ($d in (Get-ChildItem -Path $root -Directory -ErrorAction SilentlyContinue)) {
                foreach ($cand in @((Join-Path $d.FullName "app"), $d.FullName)) {
                    if ((Test-PhoenixAppDir $cand) -and (-not $found.Contains($cand))) {
                        $found.Add($cand)
                    }
                }
                $channelBuild = Get-ChannelNewestPhoenixBuild $d.FullName
                if ($channelBuild -and (-not $found.Contains($channelBuild))) {
                    $found.Add($channelBuild)
                }
            }
        }
        return $found
    }

    function Get-PluginIndex {
        $wc = New-Object System.Net.WebClient
        $wc.Headers.Add("User-Agent", "equicord-sunbird-installer")
        $json = $wc.DownloadString($ExternalUrl)
        return ($json | ConvertFrom-Json)
    }

    function Add-EquicordSunbirdRepo([string]$HomeDir = $SunbirdHome) {
        New-Item -ItemType Directory -Force -Path $HomeDir | Out-Null
        $reposFile = Join-Path $HomeDir "repos.json"
        $list = @()
        if (Test-Path $reposFile) {
            try {
                $parsed = Get-Content -Raw $reposFile | ConvertFrom-Json
                if ($parsed -is [System.Collections.IEnumerable] -and -not ($parsed -is [string])) {
                    $list = @($parsed)
                }
            } catch {
                $list = @()
            }
        }
        if ($list -notcontains $ExternalUrl) {
            $list += $ExternalUrl
            $json = ConvertTo-Json -InputObject @($list)
            [System.IO.File]::WriteAllText($reposFile, $json + "`n", [System.Text.UTF8Encoding]::new($false))
        }
    }

    function Update-PluginSources([string[]]$InstalledNames, [string]$HomeDir = $SunbirdHome) {
        if ($InstalledNames.Count -eq 0) { return }
        New-Item -ItemType Directory -Force -Path $HomeDir | Out-Null
        $sourcesFile = Join-Path $HomeDir "plugin-sources.json"
        $map = @{}
        if (Test-Path $sourcesFile) {
            try {
                $existing = Get-Content -Raw $sourcesFile | ConvertFrom-Json
                foreach ($p in $existing.PSObject.Properties) {
                    $map[$p.Name] = $p.Value
                }
            } catch {
                $map = @{}
            }
        }
        foreach ($name in $InstalledNames) {
            $map[$name] = $ExternalUrl
        }
        $json = ConvertTo-Json -InputObject $map
        [System.IO.File]::WriteAllText($sourcesFile, $json + "`n", [System.Text.UTF8Encoding]::new($false))
    }

    function Install-SunbirdLauncher([string]$ChosenDiscordDir) {
        $asset = Get-SunbirdArchAsset
        $url = "https://github.com/sunbird-tools/sunbird/releases/latest/download/$asset"
        $tempExe = Join-Path $env:TEMP $asset

        $wc = New-Object System.Net.WebClient
        $wc.Headers.Add("User-Agent", "equicord-sunbird-installer")
        $wc.DownloadFile($url, $tempExe)

        New-Item -ItemType Directory -Force -Path $SunbirdLauncherDir | Out-Null
        Copy-Item -Force $tempExe $SunbirdLauncherExe
        Remove-Item -Force $tempExe -ErrorAction SilentlyContinue

        $resolvedChosen = Resolve-PhoenixAppDir $ChosenDiscordDir
        if ($resolvedChosen -and (Test-Path $resolvedChosen)) {
            [System.IO.File]::WriteAllText(
                (Join-Path $SunbirdLauncherDir "discord.txt"),
                $resolvedChosen,
                [System.Text.UTF8Encoding]::new($false)
            )
        }

        return $SunbirdLauncherExe
    }

    function Install-PluginEntry {
        param(
            [Parameter(Mandatory = $true)]$Entry,
            [Parameter(Mandatory = $true)][string]$OutDir
        )
        New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
        $wc = New-Object System.Net.WebClient
        $wc.Headers.Add("User-Agent", "equicord-sunbird-installer")
        $bytes = $wc.DownloadData($Entry.url)

        if ($Entry.sha256) {
            $sha = [System.Security.Cryptography.SHA256]::Create()
            $actual = ([BitConverter]::ToString($sha.ComputeHash($bytes)) -replace "-", "").ToLowerInvariant()
            if ($actual -ne $Entry.sha256.ToLowerInvariant()) {
                throw "SHA-256 mismatch for $($Entry.name): expected $($Entry.sha256), got $actual"
            }
        }

        $outPath = Join-Path $OutDir "$($Entry.name).js"
        [System.IO.File]::WriteAllBytes($outPath, $bytes)
    }

    if ($AllInOne) {
        $InstallSunbird = $true
        $RegisterRepo = $true
    }

    if ($InstallSunbird -or $InstallRecommended -or $InstallAll -or $RegisterRepo) {
        $phoenixInstalls = @(Find-DiscordPhoenixInstalls)
        $selectedDiscord = if ($DiscordDir) { Resolve-PhoenixAppDir $DiscordDir } elseif ($phoenixInstalls.Count -gt 0) { $phoenixInstalls[0] } else { "" }
        $channelHome = Get-ChannelSunbirdHome $selectedDiscord
        if (-not $PSBoundParameters.ContainsKey("TargetDir") -and $channelHome -and (Test-Path $channelHome)) {
            $TargetDir = Join-Path $channelHome "plugins"
        }

        if ($InstallSunbird) {
            if (-not $selectedDiscord) {
                Write-Warning "No Discord Phoenix install detected yet. Download/install Discord Phoenix from https://sunbird.tools/ first."
            }
            $exe = Install-SunbirdLauncher -ChosenDiscordDir $selectedDiscord
            Write-Host "Installed Sunbird launcher to $exe"
            if ($selectedDiscord) {
                Write-Host "Configured Discord Phoenix path: $selectedDiscord"
            }
        }

        $resolvedHome = Split-Path -Parent ($TargetDir.TrimEnd('\', '/'))
        if (-not $resolvedHome) { $resolvedHome = $SunbirdHome }

        if ($RegisterRepo -or $InstallRecommended -or $InstallAll) {
            Add-EquicordSunbirdRepo -HomeDir $resolvedHome
            Write-Host "Registered Sablinova/equicord-sunbird in $(Join-Path $resolvedHome 'repos.json')"
            if ($channelHome -and ($channelHome -ne $resolvedHome)) {
                Add-EquicordSunbirdRepo -HomeDir $channelHome
                Write-Host "Registered Sablinova/equicord-sunbird in $(Join-Path $channelHome 'repos.json')"
            }
        }

        if ($InstallRecommended -or $InstallAll) {
            $items = Get-PluginIndex
            $selected = if ($InstallAll) {
                $items
            } else {
                $items | Where-Object { $BuiltinOverlap -notcontains $_.name }
            }
            $installedNames = @()
            foreach ($item in $selected) {
                Install-PluginEntry -Entry $item -OutDir $TargetDir
                $installedNames += $item.name
                Write-Host "Installed $($item.name).js"
            }
            Update-PluginSources -InstalledNames $installedNames -HomeDir $resolvedHome
            Write-Host "Done! Installed $($selected.Count) plugin(s) to $TargetDir"
        } else {
            Write-Host "Done! Open Discord Phoenix -> Settings -> Sunbird -> Repositories to add the plugins you want."
        }

        if ($Launch -and (Test-Path $SunbirdLauncherExe)) {
            if ($selectedDiscord) {
                Start-Process -FilePath $SunbirdLauncherExe -ArgumentList @("--discord", $selectedDiscord)
            } else {
                Start-Process -FilePath $SunbirdLauncherExe
            }
        }
        return
    }

    Add-Type -AssemblyName System.Windows.Forms
    Add-Type -AssemblyName System.Drawing

    $bg = [System.Drawing.Color]::FromArgb(30, 31, 34)
    $surface = [System.Drawing.Color]::FromArgb(43, 45, 49)
    $text = [System.Drawing.Color]::FromArgb(242, 243, 245)
    $muted = [System.Drawing.Color]::FromArgb(148, 155, 164)
    $blurple = [System.Drawing.Color]::FromArgb(88, 101, 242)
    $green = [System.Drawing.Color]::FromArgb(35, 165, 90)
    $danger = [System.Drawing.Color]::FromArgb(218, 55, 60)

    $form = New-Object System.Windows.Forms.Form
    $form.Text = "Equicord -> Sunbird All-In-One Installer"
    $form.Size = New-Object System.Drawing.Size(720, 690)
    $form.MinimumSize = New-Object System.Drawing.Size(660, 600)
    $form.StartPosition = "CenterScreen"
    $form.BackColor = $bg
    $form.ForeColor = $text
    $form.Font = New-Object System.Drawing.Font("Segoe UI", 9.5)

    function New-Btn([string]$label, [int]$x, [int]$y, [int]$w, [System.Drawing.Color]$color) {
        $b = New-Object System.Windows.Forms.Button
        $b.Text = $label
        $b.Location = New-Object System.Drawing.Point($x, $y)
        $b.Size = New-Object System.Drawing.Size($w, 30)
        $b.FlatStyle = "Flat"
        $b.FlatAppearance.BorderSize = 0
        $b.BackColor = $color
        $b.ForeColor = $text
        return $b
    }

    $titleLbl = New-Object System.Windows.Forms.Label
    $titleLbl.Text = "Equicord -> Sunbird All-In-One Setup"
    $titleLbl.Font = New-Object System.Drawing.Font("Segoe UI Semibold", 13)
    $titleLbl.Location = New-Object System.Drawing.Point(16, 12)
    $titleLbl.AutoSize = $true
    $form.Controls.Add($titleLbl)

    $phoenixLbl = New-Object System.Windows.Forms.Label
    $phoenixLbl.Text = "Discord Phoenix folder:"
    $phoenixLbl.ForeColor = $muted
    $phoenixLbl.Location = New-Object System.Drawing.Point(16, 46)
    $phoenixLbl.AutoSize = $true
    $form.Controls.Add($phoenixLbl)

    $phoenixBox = New-Object System.Windows.Forms.TextBox
    $detectedInstalls = @(Find-DiscordPhoenixInstalls)
    $initialPhoenix = if ($DiscordDir) { Resolve-PhoenixAppDir $DiscordDir } elseif ($detectedInstalls.Count -gt 0) { $detectedInstalls[0] } else { "" }
    $phoenixBox.Text = $initialPhoenix
    $initialChannelHome = Get-ChannelSunbirdHome $initialPhoenix
    if (-not $PSBoundParameters.ContainsKey("TargetDir") -and $initialChannelHome -and (Test-Path $initialChannelHome)) {
        $TargetDir = Join-Path $initialChannelHome "plugins"
    }
    $phoenixBox.Location = New-Object System.Drawing.Point(16, 66)
    $phoenixBox.Size = New-Object System.Drawing.Size(486, 26)
    $phoenixBox.BackColor = $surface
    $phoenixBox.ForeColor = $text
    $phoenixBox.BorderStyle = "FixedSingle"
    $form.Controls.Add($phoenixBox)

    $browsePhoenixBtn = New-Btn "Browse..." 508 65 86 $surface
    $browsePhoenixBtn.Height = 27
    $browsePhoenixBtn.Add_Click({
        $dlg = New-Object System.Windows.Forms.FolderBrowserDialog
        if ($phoenixBox.Text) { $dlg.SelectedPath = $phoenixBox.Text }
        if ($dlg.ShowDialog() -eq "OK") {
            $phoenixBox.Text = Resolve-PhoenixAppDir $dlg.SelectedPath
        }
    })
    $form.Controls.Add($browsePhoenixBtn)

    $getPhoenixBtn = New-Btn "Get Phoenix" 600 65 92 $surface
    $getPhoenixBtn.Height = 27
    $getPhoenixBtn.Add_Click({ Start-Process "https://sunbird.tools/" })
    $form.Controls.Add($getPhoenixBtn)

    $pluginsLbl = New-Object System.Windows.Forms.Label
    $pluginsLbl.Text = "Sunbird plugins folder:"
    $pluginsLbl.ForeColor = $muted
    $pluginsLbl.Location = New-Object System.Drawing.Point(16, 100)
    $pluginsLbl.AutoSize = $true
    $form.Controls.Add($pluginsLbl)

    $pathBox = New-Object System.Windows.Forms.TextBox
    $pathBox.Text = $TargetDir
    $pathBox.Location = New-Object System.Drawing.Point(16, 120)
    $pathBox.Size = New-Object System.Drawing.Size(578, 26)
    $pathBox.BackColor = $surface
    $pathBox.ForeColor = $text
    $pathBox.BorderStyle = "FixedSingle"
    $form.Controls.Add($pathBox)

    $browseBtn = New-Btn "Browse..." 600 119 92 $surface
    $browseBtn.Height = 27
    $browseBtn.Add_Click({
        $dlg = New-Object System.Windows.Forms.FolderBrowserDialog
        $dlg.SelectedPath = $pathBox.Text
        if ($dlg.ShowDialog() -eq "OK") {
            $pathBox.Text = $dlg.SelectedPath
            & $refreshList
        }
    })
    $form.Controls.Add($browseBtn)

    $sunbirdChk = New-Object System.Windows.Forms.CheckBox
    $sunbirdChk.Text = "Install / update Sunbird launcher (%LOCALAPPDATA%\Sunbird\sunbird.exe)"
    $sunbirdChk.Checked = -not (Test-Path $SunbirdLauncherExe)
    $sunbirdChk.Location = New-Object System.Drawing.Point(16, 154)
    $sunbirdChk.AutoSize = $true
    $form.Controls.Add($sunbirdChk)

    $repoChk = New-Object System.Windows.Forms.CheckBox
    $repoChk.Text = "Register Sablinova/equicord-sunbird in Sunbird Repositories (in-app updates)"
    $repoChk.Checked = $true
    $repoChk.Location = New-Object System.Drawing.Point(16, 178)
    $repoChk.AutoSize = $true
    $form.Controls.Add($repoChk)

    $list = New-Object System.Windows.Forms.CheckedListBox
    $list.Location = New-Object System.Drawing.Point(16, 208)
    $list.Size = New-Object System.Drawing.Size(676, 336)
    $list.BackColor = $surface
    $list.ForeColor = $text
    $list.BorderStyle = "FixedSingle"
    $list.CheckOnClick = $true
    $form.Controls.Add($list)

    $statusLbl = New-Object System.Windows.Forms.Label
    $statusLbl.Text = "Loading plugin catalog from GitHub Releases..."
    $statusLbl.ForeColor = $muted
    $statusLbl.Location = New-Object System.Drawing.Point(16, 552)
    $statusLbl.Size = New-Object System.Drawing.Size(676, 22)
    $form.Controls.Add($statusLbl)

    $recBtn = New-Btn "Recommended" 16 582 132 $surface
    $allBtn = New-Btn "All" 154 582 76 $surface
    $noneBtn = New-Btn "Clear" 236 582 64 $surface
    $openBtn = New-Btn "Open Folder" 306 582 96 $surface
    $removeBtn = New-Btn "Remove" 408 582 78 $danger
    $launchBtn = New-Btn "Launch Sunbird" 492 582 104 $green
    $installBtn = New-Btn "Install" 602 582 90 $blurple

    $form.Controls.AddRange(@($recBtn, $allBtn, $noneBtn, $openBtn, $removeBtn, $launchBtn, $installBtn))

    $uiState = [pscustomobject]@{
        Catalog = @()
    }

    $refreshList = {
        $list.Items.Clear()
        $dir = $pathBox.Text.Trim()
        foreach ($entry in $uiState.Catalog) {
            $installed = Test-Path (Join-Path $dir "$($entry.name).js")
            $tag = if ($installed) { "[Installed] " } else { "" }
            $note = if ($BuiltinOverlap -contains $entry.name) { " (Overlaps Sunbird built-in)" } else { "" }
            $idx = $list.Items.Add("$tag$($entry.name)$note - $($entry.description)")
            $shouldCheck = $installed
            $list.SetItemChecked($idx, $shouldCheck)
        }
    }

    $recBtn.Add_Click({
        for ($i = 0; $i -lt $uiState.Catalog.Count; $i++) {
            $list.SetItemChecked($i, ($BuiltinOverlap -notcontains $uiState.Catalog[$i].name))
        }
    })

    $allBtn.Add_Click({
        for ($i = 0; $i -lt $list.Items.Count; $i++) { $list.SetItemChecked($i, $true) }
    })

    $noneBtn.Add_Click({
        for ($i = 0; $i -lt $list.Items.Count; $i++) { $list.SetItemChecked($i, $false) }
    })

    $openBtn.Add_Click({
        $dir = $pathBox.Text.Trim()
        New-Item -ItemType Directory -Force -Path $dir | Out-Null
        Start-Process explorer.exe $dir
    })

    $launchBtn.Add_Click({
        if (-not (Test-Path $SunbirdLauncherExe)) {
            [System.Windows.Forms.MessageBox]::Show(
                "Sunbird launcher is not installed yet. Check 'Install / update Sunbird launcher' and click Install first.",
                "Sunbird Not Found",
                [System.Windows.Forms.MessageBoxButtons]::OK,
                [System.Windows.Forms.MessageBoxIcon]::Warning
            ) | Out-Null
            return
        }
        $d = Resolve-PhoenixAppDir $phoenixBox.Text.Trim()
        if ($d -and (Test-Path $d)) {
            Start-Process -FilePath $SunbirdLauncherExe -ArgumentList @("--discord", $d)
        } else {
            Start-Process -FilePath $SunbirdLauncherExe
        }
    })

    $removeBtn.Add_Click({
        $dir = $pathBox.Text.Trim()
        $removed = 0
        foreach ($idx in $list.CheckedIndices) {
            $target = Join-Path $dir "$($uiState.Catalog[$idx].name).js"
            if (Test-Path $target) {
                Remove-Item -Force $target
                $removed++
            }
        }
        & $refreshList
        $statusLbl.Text = "Removed $removed plugin(s) from $dir"
    })

    $installBtn.Add_Click({
        $dir = $pathBox.Text.Trim().TrimEnd('\', '/')
        $targetHome = Split-Path -Parent $dir
        if (-not $targetHome) { $targetHome = $SunbirdHome }
        $checked = @($list.CheckedIndices)
        $installBtn.Enabled = $false
        try {
            $resolvedDiscord = Resolve-PhoenixAppDir $phoenixBox.Text.Trim()
            if ($resolvedDiscord) { $phoenixBox.Text = $resolvedDiscord }

            if ($sunbirdChk.Checked) {
                $statusLbl.Text = "Downloading latest Sunbird launcher..."
                [System.Windows.Forms.Application]::DoEvents()
                $null = Install-SunbirdLauncher -ChosenDiscordDir $resolvedDiscord
            } elseif ($resolvedDiscord -and (Test-Path $resolvedDiscord) -and (Test-Path $SunbirdLauncherDir)) {
                [System.IO.File]::WriteAllText(
                    (Join-Path $SunbirdLauncherDir "discord.txt"),
                    $resolvedDiscord,
                    [System.Text.UTF8Encoding]::new($false)
                )
            }

            if ($repoChk.Checked) {
                Add-EquicordSunbirdRepo -HomeDir $targetHome
                $guiChannelHome = Get-ChannelSunbirdHome $resolvedDiscord
                if ($guiChannelHome -and ($guiChannelHome -ne $targetHome)) {
                    Add-EquicordSunbirdRepo -HomeDir $guiChannelHome
                }
            }

            $done = 0
            $installedNames = @()
            foreach ($idx in $checked) {
                $entry = $uiState.Catalog[$idx]
                $statusLbl.Text = "Downloading and verifying $($entry.name).js ($($done + 1)/$($checked.Count))..."
                [System.Windows.Forms.Application]::DoEvents()
                Install-PluginEntry -Entry $entry -OutDir $dir
                $installedNames += $entry.name
                $done++
            }
            Update-PluginSources -InstalledNames $installedNames -HomeDir $targetHome
            & $refreshList
            if ($done -eq 0) {
                $statusLbl.Text = "Sunbird and repository ready. Add plugins inside Discord or pick above."
                [System.Windows.Forms.MessageBox]::Show(
                    "Setup complete!`n`nSunbird launcher and Sablinova/equicord-sunbird repository are ready.`nOpen Discord Phoenix -> Settings -> Sunbird -> Repositories to add only the plugins you want (or check plugins above and click Install).",
                    "Setup Complete",
                    [System.Windows.Forms.MessageBoxButtons]::OK,
                    [System.Windows.Forms.MessageBoxIcon]::Information
                ) | Out-Null
            } else {
                $statusLbl.Text = "Installed $done plugin(s). Click Launch Sunbird to start Discord Phoenix."
                [System.Windows.Forms.MessageBox]::Show(
                    "Setup complete!`n`nInstalled $done plugin(s) to:`n$dir`n`nClick 'Launch Sunbird' to open Discord Phoenix with Equicord plugins.",
                    "Install Complete",
                    [System.Windows.Forms.MessageBoxButtons]::OK,
                    [System.Windows.Forms.MessageBoxIcon]::Information
                ) | Out-Null
            }
        } catch {
            $statusLbl.Text = "Error: $($_.Exception.Message)"
            [System.Windows.Forms.MessageBox]::Show(
                $_.Exception.Message,
                "Install Failed",
                [System.Windows.Forms.MessageBoxButtons]::OK,
                [System.Windows.Forms.MessageBoxIcon]::Error
            ) | Out-Null
        } finally {
            $installBtn.Enabled = $true
        }
    })

    $form.Add_Shown({
        try {
            $uiState.Catalog = @(Get-PluginIndex)
            $recCount = @($uiState.Catalog | Where-Object { $BuiltinOverlap -notcontains $_.name }).Count
            $recBtn.Text = "Recommended ($recCount)"
            $allBtn.Text = "All ($($uiState.Catalog.Count))"
            & $refreshList
            $phoenixStatus = if ($phoenixBox.Text) { "Phoenix found" } else { "Phoenix not found (click Get Phoenix)" }
            $sunbirdStatus = if (Test-Path $SunbirdLauncherExe) { "Sunbird installed" } else { "Sunbird will be installed" }
            $statusLbl.Text = "$($uiState.Catalog.Count) plugins in repo (pick any or click Install for repo-only) | $phoenixStatus | $sunbirdStatus"
        } catch {
            $statusLbl.Text = "Failed to fetch catalog: $($_.Exception.Message)"
        }
    })

    [void]$form.ShowDialog()
}

$parsedInstallerArgs = Resolve-InstallerArguments -RawArgs $args
Invoke-EquicordSunbirdInstaller @parsedInstallerArgs
