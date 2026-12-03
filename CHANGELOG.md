# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- 上游适配指南、本地模拟服务接入示例，以及两种下游协议的 PowerShell 验收示例。
- 请求处理、响应发送、执行收尾和回调失败的异常事件及回归测试。
- 模型别名、下游名称还原、输出上限空值规则和默认配置。
- 下游取消信号、消费者释放通知及服务控制台路由扩展。
- 控制台请求超时、页面恢复与操作结果核对；源码白名单导出和哈希验证。
- 模型映射、错误分类、执行收尾和前端生命周期的回归测试；CI 执行格式、ESLint、测试及导出。

### Changed

- 公开文档补充排错路径与验证范围，明确未知响应、错误日志来源、关闭收尾及按需资源恢复的边界。
- 请求边界统一记录入口拒绝与异常；安全收尾日志保留实际结果，未知响应事件纠正为 `execution.unknownresult` 并说明请求去向。
- 输出上限统一选择与校验；服务管理路由使用独立上下文，内置路由由模板处理。
- 消费者占用释放与服务通知分离；前端统一生命周期状态，导出工具按操作拆分。
- 上游 401/402/403 返回下游 502，限流保留已知 Retry-After。

- 测试模型统一命名为 `[${服务名}]Gateway-Test`。
- 测试请求记录中的 JSON 正文按 2 个空格缩进，直接显示 Unicode 字符，保留必要的字符串转义和原始请求头。
- 运行概览的耗时以秒显示，统计日期提示统一为 `UTC0:00更新`。
- Docker 镜像名称随 Compose 项目名生成。

### Deprecated

### Removed

- 自动内置的 `<服务名>-default` 模型；普通模型由具体服务显式提供。

### Fixed

- 响应发送异常不再丢失原因或误报客户端取消；非 Error 捕获值不会中断常规错误处理，收尾和回调异常即时记录。
- 本地测试模型的 OpenAI 流式响应在请求 `stream_options.include_usage: true` 时报告零用量，并在 `[DONE]` 前发送独立用量事件。
- 将未纳入版本控制的本地设计文档引用改为路径说明，避免发布后的失效链接。

### Security
