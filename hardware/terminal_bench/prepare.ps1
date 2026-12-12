[CmdletBinding()]
param(
    [Parameter(Mandatory)][string] $LanAddress,
    [string] $RoomCode,
    [switch] $GatewayOnly
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$parsedAddress = $null
if ($LanAddress -notmatch '^(?:\d{1,3}\.){3}\d{1,3}$' -or
    !([ipaddress]::TryParse($LanAddress, [ref]$parsedAddress)) -or $LanAddress -eq '0.0.0.0') {
    throw 'Pass the current IPv4 address of the laptop on the ESP32 network.'
}

$terminalConfig = Join-Path $PSScriptRoot '../attendance_terminal/terminal_config.h'
if (!$GatewayOnly) {
    if (Test-Path -LiteralPath $terminalConfig) { throw 'terminal_config.h already exists. Move it aside if you intend to provision a different device.' }
    $null = Invoke-RestMethod 'http://127.0.0.1:8090/api/health' -TimeoutSec 5
    if ([string]::IsNullOrWhiteSpace($RoomCode)) { $RoomCode = Read-Host 'Room code from the local portal' }
    if ([string]::IsNullOrWhiteSpace($RoomCode)) { throw 'Enter a room code from the local portal.' }
}

$certDir = Join-Path $PSScriptRoot ".local/$LanAddress"
$ca = Join-Path $certDir 'ca.pem'
$server = Join-Path $certDir 'server.pem'
$serverKey = Join-Path $certDir 'server-key.pem'
if (!(Test-Path -LiteralPath $ca) -or !(Test-Path -LiteralPath $server) -or !(Test-Path -LiteralPath $serverKey)) {
    $openssl = (Get-Command openssl.exe -ErrorAction SilentlyContinue).Source
    if (!$openssl) { $openssl = Join-Path $env:ProgramFiles 'Git/usr/bin/openssl.exe' }
    if (!(Test-Path -LiteralPath $openssl)) { throw 'OpenSSL from Git for Windows is required.' }
    $null = New-Item -Path $certDir -ItemType Directory -Force
    $caKey = Join-Path $certDir 'ca-key.pem'
    $request = Join-Path $certDir 'server.csr'
    $extensions = Join-Path $certDir 'server.ext'
    $config = Join-Path $certDir 'openssl.cnf'
    Set-Content -LiteralPath $config -Encoding Ascii -Value '[req]','distinguished_name = dn','[dn]'
    Set-Content -LiteralPath $extensions -Encoding Ascii -Value @(
        'basicConstraints=critical,CA:FALSE', 'keyUsage=critical,digitalSignature,keyEncipherment',
        'extendedKeyUsage=serverAuth', "subjectAltName=IP:$LanAddress"
    )
    & $openssl req -config $config -x509 -newkey rsa:2048 -nodes -days 365 -subj '/CN=Attendance RFID Bench CA' `
        -addext 'basicConstraints=critical,CA:TRUE,pathlen:0' -addext 'keyUsage=critical,keyCertSign,cRLSign' -keyout $caKey -out $ca
    if ($LASTEXITCODE) { throw 'Could not create the test CA.' }
    & $openssl req -config $config -new -newkey rsa:2048 -nodes -subj "/CN=$LanAddress" -keyout $serverKey -out $request
    if ($LASTEXITCODE) { throw 'Could not create the test server key.' }
    & $openssl x509 -req -in $request -CA $ca -CAkey $caKey -CAcreateserial -out $server -days 180 -sha256 -extfile $extensions
    if ($LASTEXITCODE) { throw 'Could not sign the test server certificate.' }
    Remove-Item -LiteralPath $caKey,$request,$extensions,$config,(Join-Path $certDir 'ca.srl')
}

if ($GatewayOnly) { return }

$portal = 'http://127.0.0.1:3000'
$admin = Read-Host 'Local portal admin email'
$adminPassword = Read-Host 'Local portal admin password' -AsSecureString
$ssid = Read-Host 'ESP32 Wi-Fi name (2.4 GHz)'
$wifiPassword = Read-Host 'ESP32 Wi-Fi password' -AsSecureString
if (!$ssid -or !$wifiPassword.Length) { throw 'Enter the Wi-Fi name and password.' }

function Read-Secret([securestring] $value) {
    return [System.Net.NetworkCredential]::new('', $value).Password
}

function As-CppString([string] $value) {
    return '"' + $value.Replace('\', '\\').Replace('"', '\"') + '"'
}

$loginBody = @{role='admin'; email=$admin; password=(Read-Secret $adminPassword)} | ConvertTo-Json -Compress
try {
    $login = Invoke-WebRequest -Uri "$portal/api/custom/auth/browser/login" -Method Post -Headers @{Origin=$portal} `
        -ContentType 'application/json' -Body $loginBody -TimeoutSec 10 -UseBasicParsing
} finally {
    $loginBody = $null
    $adminPassword.Dispose()
}
$sessionCookie = [regex]::Match(($login.Headers['Set-Cookie'] -join '; '), '__Host-attendance=at_[A-Za-z0-9]{64}').Value
$headers = @{Origin=$portal; 'X-Attendance-CSRF'=($login.Content | ConvertFrom-Json).csrf}
if (!$sessionCookie -or !$headers['X-Attendance-CSRF']) { throw 'The local portal did not return a browser session.' }
$webSession = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$webSession.Cookies.SetCookies([uri]$portal, $sessionCookie)
$portalOptions = @{Headers=$headers; WebSession=$webSession; TimeoutSec=10}

try {
    $page = 1
    do {
        $rooms = (Invoke-RestMethod @portalOptions -Uri "$portal/api/custom/admin/records/rooms?page=$page&perPage=100").data
        $room = $rooms.items | Where-Object {$_.room_code -eq $RoomCode.Trim()} | Select-Object -First 1
        $page++
    } while (!$room -and $page -le $rooms.totalPages)
    if (!$room) { throw "Room $RoomCode was not found in the local portal." }

    $deviceBody = @{room_id=$room.id; label='ESP32 RFID bench'} | ConvertTo-Json -Compress
    $device = (Invoke-RestMethod @portalOptions -Uri "$portal/api/custom/admin/devices" -Method Post `
        -ContentType 'application/json' -Body $deviceBody).data
    try {
        $deviceHeaders = @{Authorization="Bearer $($device.device_token)"}
        $roomState = Invoke-RestMethod -Uri 'http://127.0.0.1:8090/api/device/v1/session/current' -Headers $deviceHeaders -TimeoutSec 10
        if ($roomState.status -ne 'ok') { throw 'The new device could not read its room state.' }
        $pem = [IO.File]::ReadAllText($ca).Trim()
        $configText = @"
#pragma once
#define ATTENDANCE_DIAGRAM_WIRING
namespace TerminalConfig {
constexpr char WifiSsid[] = $(As-CppString $ssid);
constexpr char WifiPassword[] = $(As-CppString (Read-Secret $wifiPassword));
constexpr char ApiOrigin[] = "https://${LanAddress}:8443";
constexpr char DeviceToken[] = $(As-CppString $device.device_token);
constexpr char RootCaPem[] = R"PEM($pem
)PEM";
constexpr char NtpServer[] = "pool.ntp.org";
constexpr unsigned char LcdAddress = 0x27;
constexpr bool SerialDiagnostics = true;
}  // namespace TerminalConfig
"@
        $target = [IO.File]::Open($terminalConfig, [IO.FileMode]::CreateNew)
        try {
            $bytes = [Text.Encoding]::UTF8.GetBytes($configText)
            $target.Write($bytes, 0, $bytes.Length)
        } finally { $target.Dispose() }
    } catch {
        $null = Invoke-RestMethod @portalOptions -Uri "$portal/api/custom/admin/devices/$($device.device_id)/revoke" -Method Post
        throw
    }
    Write-Host "Prepared terminal_config.h for room $($room.room_code)."
    if ($roomState.active) { Write-Host 'The room already has an active class.' }
} finally {
    $wifiPassword.Dispose()
    $null = Invoke-RestMethod @portalOptions -Uri "$portal/api/custom/auth/browser/logout" -Method Post
}
