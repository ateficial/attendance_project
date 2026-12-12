$utf8 = New-Object Text.UTF8Encoding($false)
$sketchName = 'attendance_terminal_lan'

function Initialize-AttendanceCertificate([string] $Target) {
    $ca = Join-Path $state 'ca.pem'
    $caKey = Join-Path $state 'ca-key.pem'
    $key = Join-Path $state 'server-key.pem'
    $cert = Join-Path $state 'server.pem'
    $openssl = (Get-Command openssl.exe -ErrorAction SilentlyContinue).Source
    if (!$openssl) { $openssl = Join-Path $env:ProgramFiles 'Git/usr/bin/openssl.exe' }
    if (!(Test-Path -LiteralPath $openssl)) { throw 'Install Git for Windows or put OpenSSL on PATH.' }

    if ((Test-Path -LiteralPath $ca) -and (Test-Path -LiteralPath $key) -and (Test-Path -LiteralPath $cert)) {
        & $openssl verify -CAfile $ca -verify_ip $Target $cert
        if ($LASTEXITCODE -eq 0) { return }
    }
    $opensslConfig = Join-Path $state 'openssl.cnf'
    $extension = Join-Path $state 'server.ext'
    $request = Join-Path $state 'server.csr'
    [IO.File]::WriteAllLines($opensslConfig, [string[]]@('[req]', 'distinguished_name = dn', '[dn]'))
    [IO.File]::WriteAllLines($extension, [string[]]@(
        'basicConstraints=critical,CA:FALSE', 'keyUsage=critical,digitalSignature,keyEncipherment',
        'extendedKeyUsage=serverAuth', "subjectAltName=IP:$Target"
    ))
    if (!(Test-Path -LiteralPath $ca) -or !(Test-Path -LiteralPath $caKey)) {
        & $openssl req -config $opensslConfig -x509 -newkey rsa:2048 -nodes -days 3650 -sha256 -subj '/CN=Attendance LAN CA' `
            -addext 'basicConstraints=critical,CA:TRUE,pathlen:0' -addext 'keyUsage=critical,keyCertSign,cRLSign' -keyout $caKey -out $ca
        if ($LASTEXITCODE) { throw 'Could not generate the local signing certificate.' }
    }
    $previousKey = Test-Path -LiteralPath $key
    $keyArguments = if ($previousKey) { @('-key', $key) } else { @('-newkey', 'rsa:2048', '-nodes', '-keyout', $key) }
    & $openssl req -config $opensslConfig -new @keyArguments -subj "/CN=$Target" -out $request
    if ($LASTEXITCODE) { throw 'Could not generate the gateway key.' }
    & $openssl x509 -req -in $request -CA $ca -CAkey $caKey -CAcreateserial -out $cert -days 730 -sha256 -extfile $extension
    if ($LASTEXITCODE) { throw 'Could not sign the gateway certificate.' }
    & $openssl verify -CAfile $ca -verify_ip $Target $cert
    if ($LASTEXITCODE) { throw 'The generated gateway certificate failed verification.' }
}

function ConvertTo-CppString([string] $Value) {
    $escaped = [Text.Encoding]::UTF8.GetBytes($Value) | ForEach-Object { '\x' + $_.ToString('X2') }
    return '"' + ($escaped -join '') + '"'
}

function Write-TerminalSketch([string] $Target, [string] $Token, [string] $WifiPassword) {
    $folder = Join-Path $state $sketchName
    $null = New-Item -ItemType Directory -Force -Path $folder
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot "$sketchName/$sketchName.ino") -Destination $folder -Force
    $ca = [IO.File]::ReadAllText((Join-Path $state 'ca.pem')).Trim()
    $header = @"
#pragma once
namespace TerminalConfig {
constexpr char WifiSsid[] = $(ConvertTo-CppString $ssid);
constexpr char WifiPassword[] = $(ConvertTo-CppString $WifiPassword);
constexpr char ApiOrigin[] = "https://${Target}:8450";
constexpr char ClockOrigin[] = "http://${Target}:8451";
constexpr char DeviceToken[] = $(ConvertTo-CppString $Token);
constexpr char RootCaPem[] = R"PEM($ca
)PEM";
constexpr unsigned char LcdAddress = 0x27;
constexpr bool SerialDiagnostics = true;
} // namespace TerminalConfig
"@
    [IO.File]::WriteAllText((Join-Path $folder 'terminal_config.h'), $header, $utf8)
    return (Join-Path $folder "$sketchName.ino")
}
