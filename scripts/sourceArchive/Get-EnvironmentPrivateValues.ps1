function Get-EnvironmentPrivateValues {
    param([string]$EnvironmentFile, [string]$SecretNamePattern)

    if (-not (Test-Path -LiteralPath $EnvironmentFile)) { return }
    foreach ($line in [IO.File]::ReadAllLines($EnvironmentFile)) {
        $match = [regex]::Match($line, '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$')
        if (-not $match.Success -or $match.Groups[1].Value -notmatch $SecretNamePattern) { continue }
        $value = $match.Groups[2].Value.Trim().Trim('"').Trim("'")
        if ($value.Length -ge 8) { $value }
    }
}
