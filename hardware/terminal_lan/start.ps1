[CmdletBinding()]
param([switch] $Pair, [switch] $AllowBoard)

$ErrorActionPreference = 'Stop'
$laptop = '192.168.1.100'
$board = '192.168.1.2'
$ip = Get-NetIPAddress -IPAddress $laptop -AddressFamily IPv4 -ErrorAction SilentlyContinue
if (!$ip) { throw "Connect this laptop to the same Wi-Fi as the ESP32 and check that its address is $laptop." }
$network = Get-NetConnectionProfile -InterfaceIndex $ip.InterfaceIndex
if ($network.NetworkCategory -ne 'Private') {
    throw 'On your trusted Wi-Fi, set the Windows network profile to Private and try again.'
}
$node = (Get-Command node.exe).Source
if ($AllowBoard) {
    $name = 'Attendance-Demo-ESP32'
    $options = @{
        Name = $name
        Direction = 'Inbound'
        Profile = 'Private'
        Action = 'Allow'
        Enabled = 'True'
        Program = $node
        InterfaceAlias = $ip.InterfaceAlias
        LocalAddress = $laptop
        RemoteAddress = $board
        Protocol = 'TCP'
        LocalPort = @(8450, 8451)
    }
    if (Get-NetFirewallRule -Name $name -ErrorAction SilentlyContinue) {
        Set-NetFirewallRule @options | Out-Null
    } else {
        New-NetFirewallRule @options -DisplayName 'Attendance demo ESP32' | Out-Null
    }
    exit 0
}

. "$PSScriptRoot/pair.ps1"
$base = Join-Path $env:LOCALAPPDATA 'AttendanceTerminal'
$state = Join-Path $base 'demo'
$previous = Join-Path $base 'tedata'
if (!$Pair -and !(Test-Path "$state/device-token.txt") -and (Test-Path "$previous/device-token.txt")) {
    $state = $previous
}
$tokenFile = Join-Path $state 'device-token.txt'
if ($Pair -or !(Test-Path $tokenFile)) {
    $null = New-Item -ItemType Directory -Force -Path $state
    Initialize-AttendanceCertificate $laptop
    $ssid = Read-Host 'Enter the exact 2.4 GHz Wi-Fi name'
    $secret = Read-Host 'Wi-Fi password for the generated sketch' -AsSecureString
    try {
        $wifi = [Net.NetworkCredential]::new('', $secret).Password
        if (!$ssid -or !$wifi) { throw 'Wi-Fi name and password are required.' }
        $token = if (Test-Path $tokenFile) { [IO.File]::ReadAllText($tokenFile).Trim() } else {
            'dev_' + [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')
        }
        $null = Write-TerminalSketch $laptop $token $wifi
        [IO.File]::WriteAllText($tokenFile, $token, $utf8)
    } finally {
        $secret.Dispose()
        $wifi = $null
        $token = $null
    }
}
$sketchFolder = Join-Path $state $sketchName
$sketch = Join-Path $sketchFolder "$sketchName.ino"
if (!(Test-Path -LiteralPath $sketch) -or !(Test-Path -LiteralPath (Join-Path $sketchFolder 'terminal_config.h'))) {
    throw 'The generated sketch or its local header is missing. Run Start-ESP32.cmd -Pair.'
}
Write-Host "In Arduino IDE, use File > Open and paste this full path:"
Write-Host $sketch
foreach ($file in 'ca.pem','server.pem','server-key.pem') {
    if (!(Test-Path (Join-Path $state $file))) { throw "Missing $file. Run Start-ESP32.cmd -Pair and upload the new sketch." }
}
$rule = Get-NetFirewallRule -Name 'Attendance-Demo-ESP32' -ErrorAction SilentlyContinue
if (!$rule -or $rule.Enabled -ne 'True') {
    Write-Host "Approve the Windows prompt to allow only $board to reach Node on TCP 8450 and 8451 on this private network."
    $process = Start-Process -FilePath powershell.exe -Verb RunAs -WindowStyle Hidden -Wait -PassThru -ArgumentList @(
        '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ('"' + $PSCommandPath + '"'), '-AllowBoard'
    )
    if ($process.ExitCode) { throw 'Could not add the ESP32 firewall rule.' }
}
$python = if (Get-Command py.exe -ErrorAction SilentlyContinue) { 'py.exe' } else { 'python.exe' }
& $python "$PSScriptRoot/../../ops/demo.py" --terminal $state --laptop $laptop
exit $LASTEXITCODE
