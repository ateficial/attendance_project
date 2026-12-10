param([string] $DataDirectory = (Join-Path $PSScriptRoot 'pb_data'))

$ErrorActionPreference = 'Stop'
$runtime = Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot 'runtime.json') | ConvertFrom-Json
$exe = Join-Path $PSScriptRoot '.runtime/pocketbase.exe'
$expected = 'pocketbase version ' + $runtime.version
if (!(Test-Path -LiteralPath $exe) -or ((& $exe --version) -ne $expected)) {
    $installer = Join-Path $PSScriptRoot '../../ops/install_runtime.py'
    & python $installer
    if ($LASTEXITCODE -ne 0) { throw 'Could not install the pinned PocketBase runtime.' }
}

$data = [IO.Path]::GetFullPath($DataDirectory)
Push-Location -LiteralPath $PSScriptRoot
try {
    & $exe serve --http=127.0.0.1:8090 "--dir=$data" --hooksDir=pb_hooks --migrationsDir=pb_migrations
    if ($LASTEXITCODE -ne 0) { throw "PocketBase exited with status $LASTEXITCODE." }
} finally {
    Pop-Location
}
