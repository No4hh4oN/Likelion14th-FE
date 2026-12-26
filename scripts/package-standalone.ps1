# Compatibility wrapper. The packaging and .env* checks live in package-standalone.mjs.
# Keep this file ASCII-only: Windows PowerShell 5.1 misreads UTF-8 without a BOM.
$ErrorActionPreference = "Stop"

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  throw "Node.js was not found in PATH. Install Node.js 20.9.0 or later."
}

& node (Join-Path $PSScriptRoot "package-standalone.mjs")
exit $LASTEXITCODE
