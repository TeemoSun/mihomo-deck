# Token 对照表：DESIGN.md 变量 ← M3 / Apple 出处

查询工具：`product-design-guides/scripts/material-token.py`（离线 bundle v42.0.1）。
本表回答"每个数值从哪来"；视觉决策（选哪个色、哪款字体）见根目录 `DESIGN.md`。

## 字号阶梯（M3 typescale → web rem）

| CSS 变量 | M3 token | 值（pt→px/rem） | line-height | tracking | 项目用途 |
|---|---|---|---|---|---|
| `--fs-display` | `md.sys.typescale.headline-small` | 24 → 1.5rem | 32/24 = 1.333 | -0.01em | 页面标题（中文界面不用 display-large 以上） |
| `--fs-title` | `md.sys.typescale.title-medium` | 16 → 1rem | 24/16 = 1.5 | 0 | 区块/组标题 |
| `--fs-metric` | `md.sys.typescale.headline-small` | 24 → 1.5rem | 1.333 | -0.01em | 指标数值（tabular-nums） |
| `--fs-body-large` | `md.sys.typescale.body-large` | 16 → 1rem | 24/16 = 1.5 | +0.5pt≈0.0313em | 弹窗说明长文 |
| `--fs-body` | `md.sys.typescale.body-medium` | 14 → 0.875rem | 20/14 = 1.4286 | +0.25pt≈0.0179em | 默认正文 |
| `--fs-label` | `md.sys.typescale.label-medium` | 12 → 0.75rem | 16/12 = 1.3333 | +0.1pt≈0.0083em | 徽标/元数据（weight 500） |

未采用：display-large 57/64、display-medium 45/52、headline-large 32/40（运营型大字，与克制基调不符）、label-small 11px（过小）。

## 组件尺寸

| 度量 | M3 token / 出处 | 值 | 项目落地 |
|---|---|---|---|
| 按钮高度 | `md.comp.button.container.height` | 40dp → 40px | `h-10`（md）、`h-9`（sm 密度用） |
| 最小触控目标 | M3 a11y minimum touch target | 48dp → **44px**（任务书取 Apple 44×44pt 的 web 移植） | 移动断点高频控件 `min-h-11`，行内操作全档 ≥44 |
| 图标按钮 | `md.comp.icon-button.container.height` | 40dp | `h-10 w-10` |
| 开关轨道 | `md.comp.switch.track.{width,height}` | 52×32dp → web 紧凑化 40×22（记录为适配，胶囊档圆角） | `h-5 w-10` + 44px 命中行 |
| 分段控件 | `md.comp.outlined-segmented-button.container.height` 40dp / iOS segmented 32pt | web 取 36 视觉 + 移动 44 命中 | 胶囊轨道 + 内衬 thumb |
| 输入框高度 | `md.comp.text-field` 常规 56dp → 密度版 | 40px（与按钮同档，控制台密度） | `h-10` |

## 间距刻度（M3 4dp 基准 → spacing scale）

| 档位 | M3 token | 值 | 用途 |
|---|---|---|---|
| xs | `md.sys.measurement.space50` | 4px | 图标与文字 |
| sm | `md.sys.measurement.space100` | 8px | 行内元素、组内紧凑 |
| md | `md.sys.measurement.space150` | 12px | 组内默认 |
| lg | `md.sys.measurement.space200` | 16px | 组间 |
| xl | `md.sys.measurement.space300` | 24px | 区块间、页头下 |
| 2xl | `md.sys.measurement.space400` | 32px | 页面级分区 |

## 形状圆角（M3 shape → Tailwind 档）

| 档位 | M3 token | 值 | 用途 |
|---|---|---|---|
| control | `md.sys.shape.corner.small` | 8px | 按钮、输入框、行内选中底、导航项 |
| container | `md.sys.shape.corner.medium` | 12px | 卡片、分组、菜单、toast（`rounded-xl`） |
| surface | `md.sys.shape.corner.large` | 16px | 弹窗、抽屉（`rounded-2xl`） |
| full | `md.sys.shape.corner.full` | 999px | 开关轨道、分段轨道、状态点 |

## Elevation（M3 elevation → web 柔影）

| 档位 | M3 token | web 映射 | 用途 |
|---|---|---|---|
| level-0 | `md.sys.elevation.level0` | 无阴影 + 1px border-soft | 卡片、分组 |
| level-1 | `md.sys.elevation.level1` (1dp) | `0 1px 2px rgba(0,0,0,.06), 0 2px 8px rgba(0,0,0,.08)` | 下拉、tooltip |
| level-2 | `md.sys.elevation.level3` (6dp) | `0 4px 12px rgba(0,0,0,.12), 0 12px 32px rgba(0,0,0,.16)` | 弹窗、抽屉、toast |
| 暗色 | M3 dark tonal elevation | 阴影退场，用表面色阶差 + 更亮边框 | 全部 |

## 交互状态（M3 state layers）

| 状态 | M3 token | 值 | 项目落地 |
|---|---|---|---|
| hover | `md.sys.state.hover.state-layer-opacity` | 8% 前景叠加 | `hover:bg-*` 等效（中性面 hover=surface-muted） |
| pressed | `md.sys.state.pressed.state-layer-opacity` | 10% | `active:bg-*` |
| focus | `md.sys.state.focus.state-layer-opacity` + `focus-indicator.thickness 3dp / outer-offset 2dp` | 2px outline, offset 2 | `focus-visible:outline-2 outline-offset-2 outline-accent` |

## 色彩角色映射（M3 color roles → CSS 变量）

| CSS 变量 | M3 角色 | 浅色 | 深色 | 依据 |
|---|---|---|---|---|
| `--canvas` | surface（最低层） | #F7F7F9 | #101114 | M3 深色 surface = 低明度冷灰阶 |
| `--surface` | surface-container-high / card | #FFFFFF | #17181C | 卡片面高于 canvas |
| `--surface-muted` | surface-container-highest | #EFEFF2 | #202128 | hover 面、徽标底 |
| `--inset` | surface-container-low | #F2F3F5 | #131417 | 输入框、内嵌区 |
| `--border` | outline-variant | #DDDEE3 | #2E3036 | 强分隔 |
| `--border-soft` | outline-variant（弱） | #E7E8EC | #232529 | hairline、卡片描边 |
| `--text` | on-surface | #16181D | #E8E9EC | 对比 ≥15:1 / ≥13:1 |
| `--text-muted` | on-surface-variant | #5B6069 | #9BA0AA | 对比 ≈6.8:1 / ≈7.6:1 |
| `--accent` | primary | #2159D6 | #9EBAFF | M3 primary 浅色取 40 明度位、深色取 80 |
| `--accent-soft` | primary-container | #E8EEFC | #1D2A4C | 选中底 |
| `--danger` | error | #B3261E | #F2B8B5 | **M3 规范值** |
| `--success` | 自建扩展（M3 无 success 角色） | #1B7F4B | #6FCFA0 | 按 on-surface 对比规则自建，≥4.5:1 |
| `--warning` | 自建扩展 | #9A6A00 | #E5C069 | 同上 |
| `--chart-download` | primary（图表位） | #2159D6 | #9EBAFF | Two-Semaphore Rule |
| `--chart-upload` | tertiary 位（图表位） | #0D9488 | #2DD4BF | Two-Semaphore Rule |

## Apple HIG 决策对照（骨架）

| 决策 | 出处（apple-*.md） |
|---|---|
| 层级靠排版/留白/hairline，最大内容置顶靠前 | layout-and-adaptivity §1 [MUST] |
| 每视图 1–2 个强调操作；style 而非 size 区分主次 | buttons-and-actions §2 [SHOULD]/[MUST] |
| 破坏性动作不占 primary；确认焦点落取消 | buttons-and-actions §3 [MUST] |
| 工具栏：leading 导航/标题、trailing 动作；标题 ≤15 字 | navigation-and-bars §3–4 |
| 底部标签栏只导航不做动作；"更多"只作显式抽屉（避免溢出 tab 反例） | navigation-and-bars §2 [MUST] |
| 44×44 点击区 | buttons-and-actions §1 → web 44 CSS px（borrowing-for-mobile-web [TRANSFER]） |
| 文字对比 4.5:1 / 3:1（大字） | borrowing-for-mobile-web §1 [MUST]（WCAG 1.4.3） |
| 断点按可用宽度（compact <600 / medium 600–839 / expanded ≥840） | material-adaptive-layout §1；Apple size class 同构 |
| 长表单动作可达；弹层 Esc/焦点归还 | borrowing-for-mobile-web §1–2 [TRANSFER] |

## 本地适配（记录为 TRANSFER，非 M3 原值）

- 按钮高 40px（M3 56dp 文本框/72dp 大按钮对控制台过松）；输入框 40px。
- 开关轨道 40×22（M3 52×32 网页过重），命中行 ≥44px。
- 分段控件 36px 视觉（iOS segmented 32pt 与 M3 40dp 之间），移动 44px 命中。
- 不采用 tonal surface（任务书禁项）——hover/选中用 accent-soft 与中性面阶替代。
