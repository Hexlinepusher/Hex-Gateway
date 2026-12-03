function Get-SourceArchiveFiles {
    param([string]$SourceRoot, $Policy)

    $rootPrefix = $SourceRoot + [IO.Path]::DirectorySeparatorChar
    $candidates = @(git -C $SourceRoot -c core.quotepath=false ls-files --cached --others --exclude-standard)
    if ($LASTEXITCODE -ne 0) { throw '源码导出需要在 Git 工作副本内执行。' }
    $files = [Collections.Generic.List[object]]::new()
    foreach ($relativePath in ($candidates | Sort-Object -Unique)) {
        $allowed = $relativePath -in $Policy.rootFiles
        foreach ($pattern in $Policy.allowedPathPatterns) {
            if ($relativePath -match $pattern) { $allowed = $true; break }
        }
        if (-not $allowed -or $relativePath -match $Policy.excludedPathPattern) { continue }
        $absolutePath = [IO.Path]::GetFullPath((Join-Path $SourceRoot $relativePath))
        if (-not $absolutePath.StartsWith($rootPrefix, [StringComparison]::OrdinalIgnoreCase)) { throw '源码路径越界。' }
        if (-not (Test-Path -LiteralPath $absolutePath -PathType Leaf)) { continue }
        $ancestor = Get-Item -LiteralPath $absolutePath -Force
        while ($ancestor.FullName -ne $SourceRoot) {
            if ($ancestor.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw "不导出链接文件：$relativePath" }
            $ancestor = Get-Item -LiteralPath (Split-Path -Parent $ancestor.FullName) -Force
        }
        $files.Add([pscustomobject]@{
            path = $relativePath
            absolutePath = $absolutePath
            sha256 = (Get-FileHash -LiteralPath $absolutePath -Algorithm SHA256).Hash
        })
    }
    foreach ($required in $Policy.requiredFiles) {
        if ($required -notin $files.path) { throw "源码导出缺少必要文件：$required" }
    }
    $files
}
