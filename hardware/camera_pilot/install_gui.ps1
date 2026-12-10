$ErrorActionPreference = 'Stop'
$appName = 'Attendance Camera'
$appFolder = $PSScriptRoot
$consolePython = Join-Path $appFolder '.venv\Scripts\python.exe'
$windowPython = Join-Path $appFolder '.venv\Scripts\pythonw.exe'
$entry = Join-Path $appFolder 'desktop_app.py'
if (!(Test-Path -LiteralPath $windowPython) -or !(Test-Path -LiteralPath $entry)) {
    throw 'Set up the camera pilot Python environment before installing the app.'
}
& $consolePython -c 'import tkinter, cv2, PIL.ImageTk, arabic_reshaper, bidi'
if ($LASTEXITCODE -ne 0) { throw 'Install the camera pilot requirements before installing the app.' }

$arguments = '"' + $entry + '"'
$command = '"' + $windowPython + '" ' + $arguments
$protocol = 'HKCU:\Software\Classes\attendance-camera'
$handler = Join-Path $protocol 'shell\open\command'
if (Test-Path -LiteralPath $handler) {
    $current = (Get-Item -LiteralPath $handler).GetValue('')
    if ($current -and $current -ne $command) { throw 'The attendance-camera link is already registered to another installation.' }
}

$shell = New-Object -ComObject WScript.Shell
$locations = @([Environment]::GetFolderPath('DesktopDirectory'), [Environment]::GetFolderPath('Programs'))
$links = @($locations | Where-Object { $_ } | ForEach-Object { Join-Path $_ "$appName.lnk" } | Select-Object -Unique)
foreach ($link in $links) {
    if (!(Test-Path -LiteralPath $link)) { continue }
    $existing = $shell.CreateShortcut($link)
    if ($existing.TargetPath -ne $windowPython -or $existing.Arguments -ne $arguments) {
        throw "A different shortcut already uses the name $appName in $(Split-Path -Parent $link)."
    }
}

$registration = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey('Software\Classes\attendance-camera')
try {
    $registration.SetValue('', 'URL:Attendance Camera')
    $registration.SetValue('URL Protocol', '')
    $open = $registration.CreateSubKey('shell\open\command')
    try { $open.SetValue('', $command) } finally { $open.Dispose() }
} finally { $registration.Dispose() }
foreach ($link in $links) {
    $shortcut = $shell.CreateShortcut($link)
    $shortcut.TargetPath = $windowPython
    $shortcut.Arguments = $arguments
    $shortcut.WorkingDirectory = $appFolder
    $shortcut.Description = 'Register student faces and preview camera attendance'
    $shortcut.Save()
    Write-Output $link
}
