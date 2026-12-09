param(
    [switch]$InstallRecommended,
    [switch]$InstallAll,
    [string]$TargetDir = (Join-Path $env:LOCALAPPDATA "DiscordPhoenix\sunbird\plugins")
)

$ErrorActionPreference = "Stop"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$ExternalUrl = "https://github.com/Sablinova/equicord-sunbird/releases/latest/download/external.json"
$BuiltinOverlap = @("clearURLs", "textReplace")

function Get-PluginIndex {
    $wc = New-Object System.Net.WebClient
    $wc.Headers.Add("User-Agent", "equicord-sunbird-installer")
    $json = $wc.DownloadString($ExternalUrl)
    return ($json | ConvertFrom-Json)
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

if ($InstallRecommended -or $InstallAll) {
    $items = Get-PluginIndex
    $selected = if ($InstallAll) {
        $items
    } else {
        $items | Where-Object { $BuiltinOverlap -notcontains $_.name }
    }
    foreach ($item in $selected) {
        Install-PluginEntry -Entry $item -OutDir $TargetDir
        Write-Host "Installed $($item.name).js"
    }
    Write-Host "Done! Installed $($selected.Count) plugin(s) to $TargetDir"
    return
}

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$bg = [System.Drawing.Color]::FromArgb(30, 31, 34)
$surface = [System.Drawing.Color]::FromArgb(43, 45, 49)
$text = [System.Drawing.Color]::FromArgb(242, 243, 245)
$muted = [System.Drawing.Color]::FromArgb(148, 155, 164)
$blurple = [System.Drawing.Color]::FromArgb(88, 101, 242)
$danger = [System.Drawing.Color]::FromArgb(218, 55, 60)

$form = New-Object System.Windows.Forms.Form
$form.Text = "Equicord -> Sunbird Plugin Installer"
$form.Size = New-Object System.Drawing.Size(680, 610)
$form.MinimumSize = New-Object System.Drawing.Size(620, 520)
$form.StartPosition = "CenterScreen"
$form.BackColor = $bg
$form.ForeColor = $text
$form.Font = New-Object System.Drawing.Font("Segoe UI", 9.5)

$titleLbl = New-Object System.Windows.Forms.Label
$titleLbl.Text = "Equicord Plugins for Discord Phoenix (Sunbird)"
$titleLbl.Font = New-Object System.Drawing.Font("Segoe UI Semibold", 13)
$titleLbl.Location = New-Object System.Drawing.Point(16, 14)
$titleLbl.AutoSize = $true
$form.Controls.Add($titleLbl)

$subLbl = New-Object System.Windows.Forms.Label
$subLbl.Text = "Tip: You can also add 'Sablinova/equicord-sunbird' inside Settings -> Sunbird -> Repositories for auto-updates."
$subLbl.ForeColor = $muted
$subLbl.Location = New-Object System.Drawing.Point(16, 42)
$subLbl.Size = New-Object System.Drawing.Size(630, 20)
$form.Controls.Add($subLbl)

$pathBox = New-Object System.Windows.Forms.TextBox
$pathBox.Text = $TargetDir
$pathBox.Location = New-Object System.Drawing.Point(16, 70)
$pathBox.Size = New-Object System.Drawing.Size(540, 26)
$pathBox.BackColor = $surface
$pathBox.ForeColor = $text
$pathBox.BorderStyle = "FixedSingle"
$form.Controls.Add($pathBox)

$browseBtn = New-Object System.Windows.Forms.Button
$browseBtn.Text = "Browse..."
$browseBtn.Location = New-Object System.Drawing.Point(564, 69)
$browseBtn.Size = New-Object System.Drawing.Size(84, 27)
$browseBtn.FlatStyle = "Flat"
$browseBtn.BackColor = $surface
$browseBtn.ForeColor = $text
$browseBtn.Add_Click({
    $dlg = New-Object System.Windows.Forms.FolderBrowserDialog
    $dlg.SelectedPath = $pathBox.Text
    if ($dlg.ShowDialog() -eq "OK") {
        $pathBox.Text = $dlg.SelectedPath
        & $refreshList
    }
})
$form.Controls.Add($browseBtn)

$list = New-Object System.Windows.Forms.CheckedListBox
$list.Location = New-Object System.Drawing.Point(16, 108)
$list.Size = New-Object System.Drawing.Size(632, 355)
$list.BackColor = $surface
$list.ForeColor = $text
$list.BorderStyle = "FixedSingle"
$list.CheckOnClick = $true
$form.Controls.Add($list)

$statusLbl = New-Object System.Windows.Forms.Label
$statusLbl.Text = "Loading plugin catalog from GitHub Releases..."
$statusLbl.ForeColor = $muted
$statusLbl.Location = New-Object System.Drawing.Point(16, 472)
$statusLbl.Size = New-Object System.Drawing.Size(632, 22)
$form.Controls.Add($statusLbl)

function New-Btn([string]$label, [int]$x, [int]$y, [int]$w, [System.Drawing.Color]$color) {
    $b = New-Object System.Windows.Forms.Button
    $b.Text = $label
    $b.Location = New-Object System.Drawing.Point($x, $y)
    $b.Size = New-Object System.Drawing.Size($w, 32)
    $b.FlatStyle = "Flat"
    $b.FlatAppearance.BorderSize = 0
    $b.BackColor = $color
    $b.ForeColor = $text
    return $b
}

$recBtn = New-Btn "Select Recommended" 16 504 148 $surface
$allBtn = New-Btn "Select All" 172 504 92 $surface
$noneBtn = New-Btn "Clear" 272 504 72 $surface
$openBtn = New-Btn "Open Folder" 352 504 102 $surface
$removeBtn = New-Btn "Remove" 462 504 80 $danger
$installBtn = New-Btn "Install Selected" 550 504 100 $blurple

$form.Controls.AddRange(@($recBtn, $allBtn, $noneBtn, $openBtn, $removeBtn, $installBtn))

$script:catalog = @()

$refreshList = {
    $list.Items.Clear()
    $dir = $pathBox.Text.Trim()
    foreach ($entry in $script:catalog) {
        $installed = Test-Path (Join-Path $dir "$($entry.name).js")
        $tag = if ($installed) { "[Installed] " } else { "" }
        $note = if ($BuiltinOverlap -contains $entry.name) { " (Overlaps Sunbird built-in)" } else { "" }
        $idx = $list.Items.Add("$tag$($entry.name)$note - $($entry.description)")
        $shouldCheck = $installed -or ($BuiltinOverlap -notcontains $entry.name)
        $list.SetItemChecked($idx, $shouldCheck)
    }
}

$recBtn.Add_Click({
    for ($i = 0; $i -lt $script:catalog.Count; $i++) {
        $list.SetItemChecked($i, ($BuiltinOverlap -notcontains $script:catalog[$i].name))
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

$removeBtn.Add_Click({
    $dir = $pathBox.Text.Trim()
    $removed = 0
    foreach ($idx in $list.CheckedIndices) {
        $target = Join-Path $dir "$($script:catalog[$idx].name).js"
        if (Test-Path $target) {
            Remove-Item -Force $target
            $removed++
        }
    }
    & $refreshList
    $statusLbl.Text = "Removed $removed plugin(s) from $dir"
})

$installBtn.Add_Click({
    $dir = $pathBox.Text.Trim()
    $checked = @($list.CheckedIndices)
    if ($checked.Count -eq 0) {
        $statusLbl.Text = "Select at least one plugin first."
        return
    }
    $installBtn.Enabled = $false
    $done = 0
    try {
        foreach ($idx in $checked) {
            $entry = $script:catalog[$idx]
            $statusLbl.Text = "Downloading and verifying $($entry.name).js ($($done + 1)/$($checked.Count))..."
            [System.Windows.Forms.Application]::DoEvents()
            Install-PluginEntry -Entry $entry -OutDir $dir
            $done++
        }
        & $refreshList
        $statusLbl.Text = "Installed $done plugin(s) to $dir. Restart or reload Sunbird plugins in Settings."
        [System.Windows.Forms.MessageBox]::Show(
            "Installed $done plugin(s) into:`n$dir`n`nOpen Discord Phoenix -> Settings -> Sunbird to enable or configure them.",
            "Install Complete",
            [System.Windows.Forms.MessageBoxButtons]::OK,
            [System.Windows.Forms.MessageBoxIcon]::Information
        ) | Out-Null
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
        $script:catalog = @(Get-PluginIndex)
        & $refreshList
        $statusLbl.Text = "Loaded $($script:catalog.Count) plugins. Choose plugins and click Install Selected."
    } catch {
        $statusLbl.Text = "Failed to fetch catalog: $($_.Exception.Message)"
    }
})

[void]$form.ShowDialog()
