# Run on Windows after npm run dist. All test files live under a new temporary directory.
$ErrorActionPreference = 'Stop'
$source = (Resolve-Path "$PSScriptRoot\..\build-extra\Kona Uninstaller.exe").ProviderPath
$root = Join-Path ([IO.Path]::GetTempPath()) ("kona-folder-test-" + [guid]::NewGuid())
$install = Join-Path $root 'Kona'
function Check-Folder($operation, $expected) {
    $process = Start-Process $checker -ArgumentList "$operation `"$install`"" -Wait -PassThru
    if ($process.ExitCode -ne $expected) {
        throw "$operation returned $($process.ExitCode), expected $expected"
    }
}
try {
    [void][IO.Directory]::CreateDirectory((Join-Path $install 'resources'))
    $checker = Join-Path $root 'checker.exe'
    [IO.File]::Copy($source, $checker)
    # Placeholders for owned files. Reaching NSIS during a blocked removal would fail the test.
    foreach ($name in 'Kona.exe', 'Uninstall Kona.exe', 'resources\app.asar') {
        [IO.File]::WriteAllText((Join-Path $install $name), 'owned')
    }
    Check-Folder '--check-folder' 0
    foreach ($name in 'pessoal.dat', 'resources\pessoal.txt') {
        $file = Join-Path $install $name
        [IO.File]::WriteAllText($file, 'preserve')
        Check-Folder '--check-folder' 3
        Check-Folder '--remove' 3
        if ([IO.File]::ReadAllText($file) -ne 'preserve') { throw "$name changed" }
        [IO.File]::Delete($file)
    }
    'Installer folder checks passed.'
} finally {
    if (Test-Path -LiteralPath $root) { Remove-Item -LiteralPath $root -Recurse -Force }
}
