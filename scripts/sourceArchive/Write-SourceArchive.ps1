function Write-SourceArchive {
    param([string]$ArchivePath, [string]$ProjectName, [object[]]$Files)

    $archive = [IO.Compression.ZipFile]::Open($ArchivePath, [IO.Compression.ZipArchiveMode]::Create)
    try {
        foreach ($file in $Files) {
            $entry = $archive.CreateEntry("$ProjectName/$($file.path)", [IO.Compression.CompressionLevel]::Optimal)
            $entry.LastWriteTime = [DateTimeOffset]::new(2000, 1, 1, 0, 0, 0, [TimeSpan]::Zero)
            $inputStream = [IO.File]::OpenRead($file.absolutePath)
            try {
                $outputStream = $entry.Open()
                try { $inputStream.CopyTo($outputStream) } finally { $outputStream.Dispose() }
            } finally {
                $inputStream.Dispose()
            }
        }
        $manifest = $archive.CreateEntry("$ProjectName/SOURCE-MANIFEST.json")
        $manifest.LastWriteTime = [DateTimeOffset]::new(2000, 1, 1, 0, 0, 0, [TimeSpan]::Zero)
        $writer = [IO.StreamWriter]::new($manifest.Open(), [Text.UTF8Encoding]::new($false))
        try {
            $writer.Write((@($Files | Select-Object path, sha256) | ConvertTo-Json -Depth 5))
        } finally {
            $writer.Dispose()
        }
    } finally {
        $archive.Dispose()
    }
}
