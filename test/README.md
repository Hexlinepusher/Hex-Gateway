# test/

模板的回归测试，使用 Node.js 测试运行器、本地模拟服务和 PowerShell 7。

- [命令说明](../DOCUMENTS/Commands.md#检查)：测试与开发检查命令
- [模板使用说明](../DOCUMENTS/模板使用说明.md)：接口与运行规则

## 文件组织

- **[`basic.test.js`](basic.test.js)**：统一的基础测试，覆盖启动、HTTP 接口与鉴权、两种协议的测试响应及请求保存、消费者调度与超时、统计和控制台、统一日志与关闭流程
- **[`protocols.test.js`](protocols.test.js)**：参数优先级、空值与有效值规则，以及消息结构和响应模型名称
- **[`test-model.test.js`](test-model.test.js)**：本地测试模型的 HTTP 用量契约，覆盖 OpenAI 流式用量选项、事件顺序和两种协议的零用量
- **[`service-interface.test.js`](service-interface.test.js)**：真实 HTTP 服务扩展、内置路由归属、模型映射和取消通知
- **[`execution-lifecycle.test.js`](execution-lifecycle.test.js)**：占用释放、通知顺序、通知失败后的收尾与调度
- **[`downstream-errors.test.js`](downstream-errors.test.js)**：入口与执行错误分类、JSON/SSE 错误结构及 Retry-After
- **[`request-logging.test.js`](request-logging.test.js)**：真实 HTTP 拒绝与异常记录、非 Error 值、响应发送失败和客户端取消的归属
- **[`execution-logging.test.js`](execution-logging.test.js)**：日志占位符、安全收尾结果、未知响应去向、同步与异步回调异常及收尾故障注入
- **[`console-lifecycle.test.js`](console-lifecycle.test.js)**：请求超时、取消、重置结果核对、模型重试和页面恢复
- **[`source-archive.test.js`](source-archive.test.js)**：可重复导出、私有数据拦截和压缩内容核对
- **[`helpers/createExecutionFixture.js`](helpers/createExecutionFixture.js)**：建立收尾测试使用的独立执行与响应状态

## 运行说明

安装 Node.js 22 和 PowerShell 7 后，在项目根目录执行 `npm test`。测试会启动临时 HTTP 服务和命令入口子进程，结束时关闭服务与连接。

测试产物按用途保留在 `.docs/trashcan/` 下的独立目录，不写入根目录 `data/`。测试使用模拟资源与假凭证，真实上游验证由具体服务另行执行。
