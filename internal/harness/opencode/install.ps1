$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$arch = if ($env:PROCESSOR_ARCHITEW6432) { $env:PROCESSOR_ARCHITEW6432 } else { $env:PROCESSOR_ARCHITECTURE }
$target = switch ($arch) {
    'AMD64' { 'x64-baseline' }
    'ARM64' { 'arm64' }
    default { throw "Unsupported Windows architecture: $arch" }
}
$name = "opencode-windows-$target.zip"
$release = Invoke-RestMethod 'https://api.github.com/repos/anomalyco/opencode/releases/latest'
$asset = $release.assets | Where-Object { $_.name -eq $name }
if (!$asset -or $asset.digest -notmatch '^sha256:[0-9a-f]{64}$') {
    throw "Missing release or checksum for $name"
}
$dir = Join-Path $HOME '.opencode\bin'
$tmp = Join-Path $dir ([guid]::NewGuid().ToString())
New-Item -ItemType Directory -Force -Path $tmp | Out-Null
try {
    $zip = Join-Path $tmp $name
    Invoke-WebRequest -UseBasicParsing -Uri $asset.browser_download_url -OutFile $zip
    if ("sha256:$((Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash)" -ne $asset.digest) {
        throw 'OpenCode checksum mismatch'
    }
    Expand-Archive -LiteralPath $zip -DestinationPath $tmp
    $exe = Join-Path $tmp 'opencode.exe'
    & $exe --version
    if ($LASTEXITCODE -ne 0) { throw 'OpenCode failed to start' }
    Move-Item -LiteralPath $exe -Destination (Join-Path $dir 'opencode.exe') -Force
} finally {
    Remove-Item -LiteralPath $tmp -Recurse -Force
}
