function Assert-SourceArchive {
    param([string]$ArchivePath, [string]$ProjectName, [object[]]$Files)

    $archive = [IO.Compression.ZipFile]::OpenRead($ArchivePath)
    try {
        if ($archive.Entries.Count -ne $Files.Count + 1) { throw '压缩包文件数量不符。' }
        foreach ($file in $Files) {
            $stream = $archive.GetEntry("$ProjectName/$($file.path)").Open()
            try {
                $hash = [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($stream))
            } finally {
                $stream.Dispose()
            }
            if ($hash -ne $file.sha256) { throw "压缩内容校验失败：$($file.path)" }
        }
        $reader = [IO.StreamReader]::new($archive.GetEntry("$ProjectName/SOURCE-MANIFEST.json").Open())
        try {
            $manifest = @($reader.ReadToEnd() | ConvertFrom-Json)
        } finally {
            $reader.Dispose()
        }
        if ($manifest.Count -ne $Files.Count) { throw '压缩包清单数量不符。' }
        for ($index = 0; $index -lt $Files.Count; $index++) {
            if ($manifest[$index].path -ne $Files[$index].path -or $manifest[$index].sha256 -ne $Files[$index].sha256) {
                throw '压缩包清单内容不符。'
            }
        }
    } finally {
        $archive.Dispose()
    }
}
