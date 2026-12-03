function Assert-SourceArchiveContent {
    param([object[]]$Files, [Collections.Generic.HashSet[string]]$PrivateValues, [string]$SecretNamePattern)

    foreach ($file in $Files) {
        $content = [IO.File]::ReadAllText($file.absolutePath)
        foreach ($value in $PrivateValues) {
            if ($content.Contains($value, [StringComparison]::Ordinal)) {
                throw "源文件含有本机私有数据，请先检查：$($file.path)"
            }
        }
        if ($file.path -ne '.env.example') { continue }
        foreach ($line in ($content -split '\r?\n')) {
            $match = [regex]::Match($line, '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$')
            if ($match.Success -and $match.Groups[1].Value -match $SecretNamePattern -and $match.Groups[2].Value.Trim().Trim('"').Trim("'").Length -gt 0) {
                throw '.env.example 的凭证字段必须为空。'
            }
        }
    }
}
