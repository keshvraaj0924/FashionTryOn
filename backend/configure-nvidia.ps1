# Windows DPAPI protects this file for the current Windows user.
$ErrorActionPreference='Stop'
if ($env:OS -ne 'Windows_NT') {throw 'Use Windows PowerShell for local key storage.'}
$secret=Read-Host 'Replacement NVIDIA API key (hidden)' -AsSecureString
try {
    if ($secret.Length -lt 16) {throw 'The key is too short.'}
    $secret | ConvertFrom-SecureString | Set-Content -LiteralPath (Join-Path $PSScriptRoot '.env.nvidia.dpapi') -Encoding Ascii
    Write-Host 'Saved for this Windows account. Try Draft with NVIDIA in the garment editor.'
} finally { $secret.Dispose() }
