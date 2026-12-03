# frontend/

原生 HTML、CSS 和 JavaScript 实现的单页控制台，展示运行概览与模型列表。

- [模板使用说明](../../DOCUMENTS/模板使用说明.md#控制台)：页面使用、统计范围与刷新方式

## 文件组织

- **[`index.html`](index.html)**：页面结构与模块入口
- **[`styles.css`](styles.css)**：概览、模型列表和窄屏样式
- **[`createConsoleState.js`](createConsoleState.js)**：创建页面元素引用、请求生命周期和读取状态
- **[`isConsoleRequestCurrent.js`](isConsoleRequestCurrent.js)**：判断请求是否仍属于当前有效生命周期
- **[`requestJson.js`](requestJson.js)**：组织 JSON 请求、响应读取和请求控制的释放
- **[`createRequestCancellation.js`](createRequestCancellation.js)**：连接取消信号与超时，提供取消结果和监听清理
- **[`readJsonResponse.js`](readJsonResponse.js)**：读取 JSON 正文并识别明确的服务器拒绝
- **[`resumeConsole.js`](resumeConsole.js)**：创建新请求生命周期，恢复读取与轮询
- **[`suspendConsole.js`](suspendConsole.js)**：取消本轮请求并暂停轮询
- **[`refreshModels.js`](refreshModels.js)**：读取模型列表，保留成功结果，失败时可重试
- **[`main.js`](main.js)**：建立页面状态，连接按钮并启动首次读取与定时刷新
- **[`startConsoleRefresh.js`](startConsoleRefresh.js)**：每 5 秒重试未完成的模型读取，并在概览操作空闲时刷新概览
- **[`runOverviewOperation.js`](runOverviewOperation.js)**：顺序运行概览读取和重置操作
- **[`refreshOverview.js`](refreshOverview.js)**：读取并更新概览，失败时显示提示
- **[`resetOverviewMetric.js`](resetOverviewMetric.js)**：禁用对应按钮，顺序执行重置并更新概览
- **[`reconcileMetricReset.js`](reconcileMetricReset.js)**：重置结果未确认时读取最新统计并更新页面
- **[`requestOverview.js`](requestOverview.js)**：请求运行概览
- **[`requestModelList.js`](requestModelList.js)**：请求控制台模型清单
- **[`requestMetricReset.js`](requestMetricReset.js)**：提交指定指标的重置请求
- **[`renderOverview.js`](renderOverview.js)**：更新服务名、容量与统计值
- **[`renderModelList.js`](renderModelList.js)**：按模型 ID 更新列表
- **[`formatDuration.js`](formatDuration.js)**：格式化耗时与无样本占位
- **[`formatSuccessRate.js`](formatSuccessRate.js)**：格式化成功率与无样本占位
