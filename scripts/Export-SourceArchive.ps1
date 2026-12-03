param()

$ErrorActionPreference = 'Stop'
$sourceRoot = [IO.Path]::GetFullPath((Split-Path -Parent $PSScriptRoot))
$helperDirectory = Join-Path $PSScriptRoot 'sourceArchive'
foreach ($helper in @(
    'Get-EnvironmentPrivateValues', 'Get-DataPrivateValues', 'Get-SourceArchiveFiles',
    'Assert-SourceArchiveContent', 'Write-SourceArchive', 'Assert-SourceArchive'
)) {
    . (Join-Path $helperDirectory "$helper.ps1")
}
$policy = Get-Content -LiteralPath (Join-Path $helperDirectory 'policy.json') -Raw | ConvertFrom-Json
$privateValues = [Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
foreach ($value in Get-EnvironmentPrivateValues (Join-Path $sourceRoot '.env') $policy.environmentSecretPattern) {
    [void]$privateValues.Add($value)
}
foreach ($value in Get-DataPrivateValues (Join-Path $sourceRoot 'data') $policy.privateDataFields) {
    [void]$privateValues.Add($value)
}
$files = @(Get-SourceArchiveFiles $sourceRoot $policy)
Assert-SourceArchiveContent $files $privateValues $policy.environmentSecretPattern

$projectName = Split-Path -Leaf $sourceRoot
$outputDirectory = Join-Path $sourceRoot 'dist'
[void][IO.Directory]::CreateDirectory($outputDirectory)
$archivePath = Join-Path $outputDirectory "$projectName-$(Get-Date -Format 'yyyyMMdd-HHmmssfff')-$([Guid]::NewGuid().ToString('N').Substring(0, 8)).zip"
$partialPath = $archivePath + '.incomplete'
Write-SourceArchive $partialPath $projectName $files
Assert-SourceArchive $partialPath $projectName $files
if (-not $archivePath.StartsWith($outputDirectory + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) { throw '压缩包路径越界。' }
Move-Item -LiteralPath $partialPath -Destination $archivePath
[pscustomobject]@{
    Archive = $archivePath
    Files = $files.Count
    SHA256 = (Get-FileHash -LiteralPath $archivePath -Algorithm SHA256).Hash
}
