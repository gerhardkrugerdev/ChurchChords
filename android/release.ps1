# Builds the app for a GitHub release. Installed copies look for the latest release tagged with
# its version name and holding ChurchChords.apk (see Updater.java).
#   powershell -ExecutionPolicy Bypass -File android\release.ps1            build and say how to upload it
#   powershell -ExecutionPolicy Bypass -File android\release.ps1 -Publish   build and release it with gh
param([switch]$Publish, [string]$Notes = 'Bug fixes and improvements.')
$ErrorActionPreference = 'Stop'

$here = $PSScriptRoot
$project = Split-Path $here

if ($Publish) {
    if (-not (Get-Command gh -ErrorAction SilentlyContinue)) { throw 'Install the GitHub CLI (gh) and run "gh auth login" first.' }
    # the release must be made from what is on GitHub
    if (git -C $project status --porcelain) { throw 'Commit your changes first.' }
    git -C $project fetch --quiet origin main
    $commit = git -C $project rev-parse HEAD
    if ($commit -ne (git -C $project rev-parse origin/main)) { throw 'Push to main first.' }
}

& "$here\build.ps1" | Out-Host

$tools = "$env:LOCALAPPDATA\ChurchChords-android-tools"
$bt = (Get-ChildItem "$tools\sdk\build-tools-35.0.0" -Directory | Select-Object -First 1).FullName
$apk = "$project\ChurchChords.apk"
$badging = & "$bt\aapt2.exe" dump badging $apk
if (($badging -join "`n") -notmatch "versionName='([^']+)'") { throw 'Could not read the version from the APK.' }
$version = $Matches[1]
$tag = "v$version"

if ($Publish) {
    gh release create $tag $apk --repo gerhardkrugerdev/ChurchChords --target $commit --title "Church Chords $version" --notes $Notes --latest
    if ($LASTEXITCODE -ne 0) { throw 'The release was not created.' }
} else {
    Write-Host ''
    Write-Host 'To release it, go to https://github.com/gerhardkrugerdev/ChurchChords/releases/new'
    Write-Host "  Tag:    $tag   (exactly this, or installed apps will not see it)"
    Write-Host "  Attach: $apk"
    Write-Host '  then publish it as the latest release.'
}
