# sourceArchive/

源码导出的独立操作，由上级 [Export-SourceArchive.ps1](../Export-SourceArchive.ps1) 顺序调用。

- [policy.json](policy.json)：源码路径白名单、必要文件与私有字段识别规则
- [Get-EnvironmentPrivateValues.ps1](Get-EnvironmentPrivateValues.ps1)：读取环境文件中可识别的私有值
- [Get-DataPrivateValues.ps1](Get-DataPrivateValues.ps1)：读取数据 JSON 中可识别的私有值
- [Get-SourceArchiveFiles.ps1](Get-SourceArchiveFiles.ps1)：筛选工作树文件，检查路径与链接，生成文件哈希
- [Assert-SourceArchiveContent.ps1](Assert-SourceArchiveContent.ps1)：检查源码中的已知私有值与示例凭证
- [Write-SourceArchive.ps1](Write-SourceArchive.ps1)：写入源码压缩包和文件清单
- [Assert-SourceArchive.ps1](Assert-SourceArchive.ps1)：回读压缩包，核对文件数量、哈希与清单
