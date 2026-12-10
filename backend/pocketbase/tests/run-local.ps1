param(
    [string] $NodePath = 'node',
    [string] $PocketBasePath,
    [int] $Port = 48102,
    [ValidateSet('phase2', 'phase3', 'both')] [string] $Suite = 'both'
)

$ErrorActionPreference = 'Stop'
$backend = Split-Path $PSScriptRoot
$exe = if ($PocketBasePath) { (Resolve-Path -LiteralPath $PocketBasePath).Path } else { Join-Path $backend '.runtime/pocketbase.exe' }
if (!(Test-Path -LiteralPath $exe)) { throw 'Install the pinned runtime with python ops/install_runtime.py from the repository root.' }
$db = Join-Path ([IO.Path]::GetTempPath()) ('attendance-fixture-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $db | Out-Null
$credentials = Join-Path $db 'test-credentials.json'
$state = Join-Path $db 'test-state.json'
$site = "http://127.0.0.1:$Port"
$account = @{identity='local-attendance@example.invalid';password=[guid]::NewGuid().ToString('N')}
$account | ConvertTo-Json | Set-Content -LiteralPath $credentials -Encoding utf8

function Start-Fixture {
    $script:server = Start-Process -FilePath $exe -ArgumentList @('serve',"--http=127.0.0.1:$Port",'--dev=false',"--dir=`"$db`"",'--hooksDir=pb_hooks','--migrationsDir=pb_migrations') -WorkingDirectory $backend -WindowStyle Hidden -PassThru
    for ($attempt=0; $attempt -lt 40; $attempt++) {
        if ($script:server.HasExited) { throw 'Disposable PocketBase process exited' }
        try {
            $null = Invoke-RestMethod "$site/api/health" -TimeoutSec 1
            if ($script:server.HasExited) { throw 'Disposable PocketBase process exited' }
            return
        } catch { Start-Sleep -Milliseconds 200 }
    }
    throw 'Disposable PocketBase did not start'
}

function Stop-Fixture {
    if ($script:server -and !$script:server.HasExited) {
        Stop-Process -Id $script:server.Id
        $script:server.WaitForExit()
    }
}

try {
    Push-Location -LiteralPath $backend
    try {
        & $exe superuser upsert $account.identity $account.password --dev=false "--dir=$db" --hooksDir=pb_hooks --migrationsDir=pb_migrations
        if ($LASTEXITCODE) { throw 'Could not initialize the disposable database' }
    } finally { Pop-Location }
    Start-Fixture
    if ($Suite -in @('phase2', 'both')) {
        & $NodePath (Join-Path $PSScriptRoot 'attendance-calendar.test.cjs')
        if ($LASTEXITCODE) { throw 'Attendance calendar checks failed' }
        & $NodePath (Join-Path $PSScriptRoot 'phase2-smoke.mjs') $site $credentials $state
        if ($LASTEXITCODE) { throw 'Attendance workflow checks failed' }
        Stop-Fixture
        Start-Fixture
        & $NodePath (Join-Path $PSScriptRoot 'phase2-smoke.mjs') $site $credentials $state resume
        if ($LASTEXITCODE) { throw 'Attendance recovery checks failed' }
    }
    if ($Suite -in @('phase3', 'both')) {
        & $NodePath (Join-Path $PSScriptRoot 'phase3-smoke.mjs') $site $credentials
        if ($LASTEXITCODE) { throw 'Browser authentication checks failed' }
    }
} finally {
    Stop-Fixture
    foreach ($file in @($credentials, $state)) {
        if (Test-Path -LiteralPath $file) { Remove-Item -LiteralPath $file }
    }
}
