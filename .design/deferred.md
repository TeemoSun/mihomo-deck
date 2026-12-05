# 未决事项（需要项目所有者决策或后端配合）

本文件记录 UI 重构过程中发现、但不属于"改外观与交互"范畴的事项。
按任务约定：涉及后端 API / 数据库 / 依赖大版本 / 删除功能的，一律不擅改，记录在此。

> **状态更新（2026-12-05）**：经项目所有者决策，第 1、2、5 条与第 6 条中的 F24/F37/F42/F43
> 已实施完毕（见第 8 节）；第 3、4、7 条为记录备查性质。

## 1. ~~延迟历史批量测速不可中止~~ ✅ 已实施（2026-12-05）

- **实现**：新增测速会话协议——`POST /api/mihomo/group-delay/session`（受控并发 3、
  最多 64 组、服务端会话）+ `DELETE`（取消），进度经 `/api/ws/live` 的 `grouptest`
  事件推送（running/done/failed/total/results）。前端「全部测速/单组测速」走会话，
  桌面按钮变「取消测速 N/M」，移动端有底部进度条+取消（F43）。
- **遗留**：会话仅存于进程内存（deck 重启即消失），多实例部署时互斥不跨进程——
  当前单容器部署无影响，如未来支持多实例需引入共享存储。

## 2. ~~运行模式的双数据源~~ ✅ 已实施（2026-12-05）

- **实现**：collector 缓存 run mode 并在变化时广播 `mode` 事件；WS `init` 后立即
  补发一条 mode；`GET /api/mihomo/configs`（响应学习）与 `PATCH /configs`（请求学习）
  两个入口都会更新缓存。前端顶栏与 ModeSwitcher 改订阅 live store，30s 轮询删除。
- **说明**：mode 的服务端推送依赖"有人读过一次 configs"来初始化缓存；deck 启动后
  第一个打开控制台的客户端会触发这次学习。多端场景下以第一个学习值为准，后续
  变更全走推送。

## 3. critique F8 前提更正（非 bug，记录避免误改）

- **核实**：`QueryDelays`（backend/internal/database/telemetry_queries.go:414）已经是
  `ORDER BY tested_at DESC, id DESC LIMIT ?`，返回即最新在前。
- **结论**：基线评审中「可能展示最旧 10 条」的推测不成立；前端本次仍补上了
  「最近 10 条 · 共 N 条」的截断披露与降序渲染，属于无害加强。

## 4. 切换节点的撤销依赖再次 selectProxy（无后端缺口）

- **说明**：撤销实现为对原节点再发一次 `PUT /api/mihomo/proxies/{group}`，语义与
  Mihomo 一致（选中即固定）。后端无需改动；撤销窗口（12s）内若用户手动再切换，
  以最后一次操作为准，前端文案已按「恢复到 X」表述。

## 5. ~~演示环境工具未入库~~ ✅ 已入库（2026-12-05）

- `backend/cmd/{fakeupstream,seeddemo,deckshell}` 现为仓库正式的开发演示工具：
  fakeupstream = 假 Mihomo 外部控制器（REST + WebSocket 流）；seeddemo = 30 天
  仿真遥测灌库；deckshell = 用假上游跑真实 deck 后端。用法见 README「本地演示环境」。

## 6. 复评 UX 开放项实施情况（2026-12-05）

- **F24 键盘快捷键** ✅：`/` 聚焦搜索、`t` 全部测速、`Esc` 清除筛选（输入时不触发）。
- **F37 新鲜度行内可见** ✅（静默方案）：样本超过 1 小时，延迟值旁显示「旧」小标。
- **F42 固定语义可视化** ✅：自动组（URLTest/Fallback）内切换 toast 表述为「已固定」。
- **F43 移动端测速进度/取消** ✅：随第 1 条一并落地（底部进度条 + 取消按钮）。

## 7. 复评已修复项（备查）

F30 菜单裁剪、F31 AppShell 圆角出档、F32 命中层重叠、F33 mode 跨页同步（后由第 2 条
取代）、F34 radiogroup 语义、F35 图表 role=img+ariaLabel、F36 收藏架自动组解释、
F38 切换 pending 反馈、F39 措辞统一、F40 筛选计数 3/50、F41 收藏架空态、
F45 选中副行对比度；theme-color 旧值残留；danger 按钮 token 绕过。

## 8. 本轮实施记录（2026-12-05，经所有者授权）

- 后端：`internal/api/grouptest.go`（会话+互斥+取消）、`collector.Broadcast/SetRunMode/
  RunMode`、`ws.go` init 补发 mode、`mihomo_proxy.go` configs 学习/patch 广播、路由注册。
- 前端：live store 增加 `runMode`/`groupTest`，AppShell 删轮询，ProxiesPage 接会话
  （进度/取消/完成 toast）、快捷键、「旧」标、自动组「已固定」文案。
- 验证：端到端 8/8（真实浏览器驱动：进度条、取消按钮、完成 toast、徽标 WS 同步）、
  交互回归 10/10、tsc+build 零报错、后端测试全绿。
