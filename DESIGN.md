---
name: Mihomo Deck
description: 自托管 Mihomo 控制台——静默仪表：排版驱动层级，色彩只作语义信号
world: quiet-instrument
colors:
  canvas: "#F7F7F9"
  surface: "#FFFFFF"
  surface-muted: "#EFEFF2"
  inset: "#F2F3F5"
  border: "#DDDEE3"
  border-soft: "#E7E8EC"
  text: "#16181D"
  text-muted: "#5B6069"
  accent: "#2159D6"
  accent-soft: "#E8EEFC"
  accent-contrast: "#FFFFFF"
  danger: "#B3261E"
  success: "#1B7F4B"
  warning: "#9A6A00"
  chart-download: "#2159D6"
  chart-upload: "#0D9488"
  canvas-dark: "#101114"
  surface-dark: "#17181C"
  surface-muted-dark: "#202128"
  inset-dark: "#131417"
  border-dark: "#2E3036"
  border-soft-dark: "#232529"
  text-dark: "#E8E9EC"
  text-muted-dark: "#9BA0AA"
  accent-dark: "#9EBAFF"
  accent-soft-dark: "#1D2A4C"
  danger-dark: "#F2B8B5"
  success-dark: "#6FCFA0"
  warning-dark: "#E5C069"
  chart-download-dark: "#9EBAFF"
  chart-upload-dark: "#2DD4BF"
typography:
  display:
    fontFamily: "'Avenir Next', 'Segoe UI Variable Text', 'Segoe UI', ui-sans-serif, system-ui, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei UI', 'Microsoft YaHei', 'Noto Sans CJK SC', sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: 1.333
    letterSpacing: "-0.01em"
  title:
    fontFamily: "同 display"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1.5
    letterSpacing: "0em"
  metric:
    fontFamily: "同 display"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: 1.333
    letterSpacing: "-0.01em"
  body:
    fontFamily: "同 display"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.4286
    letterSpacing: "0.0179em"
  body-large:
    fontFamily: "同 display"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "0.0313em"
  label:
    fontFamily: "同 display"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.3333
    letterSpacing: "0.0083em"
  mono:
    fontFamily: "ui-monospace, 'SF Mono', 'Cascadia Code', Consolas, monospace"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.3333
    letterSpacing: "0em"
rounded:
  control: "8px"
  container: "12px"
  surface: "16px"
  full: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
  2xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.accent-contrast}"
    rounded: "{rounded.control}"
    height: "40px"
  button-primary-dark:
    backgroundColor: "{colors.accent-dark}"
    textColor: "{colors.canvas-dark}"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.control}"
    height: "40px"
  button-quiet:
    backgroundColor: "transparent"
    textColor: "{colors.text-muted}"
    rounded: "{rounded.control}"
    height: "40px"
  input:
    backgroundColor: "{colors.inset}"
    textColor: "{colors.text}"
    rounded: "{rounded.control}"
    height: "40px"
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.container}"
  card-dark:
    backgroundColor: "{colors.surface-dark}"
    textColor: "{colors.text-dark}"
  list-item-selected:
    backgroundColor: "{colors.accent-soft}"
    textColor: "{colors.accent}"
    rounded: "{rounded.control}"
  switch-on:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.accent-contrast}"
    rounded: "{rounded.full}"
---

# Design System: Mihomo Deck — 静默仪表

## Overview

**Creative North Star: "The Quiet Instrument（静默仪表）"**

这是一个仪表，不是展柜。自托管代理控制台的用户在深夜排障、在地铁上切节点，他们需要的界面是一台安静的仪器：结构由排版与留白承载，色彩只作为语义信号出现，每一个像素的强调都必须对应一个真实的状态变化。旧版界面的问题是"所有数字都在喊"——延迟值着三色、收藏星占用警示黄、五种紫蓝并存；新版的第一定律是**安静是强调的前提**：没有安静的中性面，就没有任何东西能被强调。

骨架遵循 Apple HIG（iOS/iPadOS 分栏与分组列表的排版层级、视图级唯一强调操作、工具栏动词文案），度量遵循 Material 3（字阶、组件高度、触控目标、间距刻度、形状档位、色彩角色、state layer），两者分工不混搭：Apple 负责"长什么样、放在哪"，M3 负责"具体多大、多圆、多重"。不引入 FAB / bottom-sheet 导航 / navigation rail / tonal surface 等 Android 专属控件；网页即网页。

**Key Characteristics:**
- 排版驱动层级：组标题、留白、一条 hairline 分隔线，取代卡片套卡片
- 色彩三纪律：accent 只给交互态；状态色只给真实状态；普通数据一律中性
- 单一主色钴蓝（浅色 40 / 深色 80 两个明度位），图表双色是仅有的数据编码例外
- M3 度量：40px 控件高度、44px 触控目标、4px 间距基准、8/12/16 三档圆角
- 暗色模式是 M3 色彩角色重映射（低明度表面阶 + 高明度文字 + 主色提亮），不是反相

## Colors

一句话：一面冷灰工作台，一枚钴蓝指示灯，三盏状态灯（红/绿/黄）只在真实状态亮起。

### Primary
- **钴蓝指示灯**（浅色 #2159D6 / 深色 #9EBAFF）：全部交互态——选中、聚焦、主按钮、链接、开关开启。对齐 M3 primary 角色（浅色暗色各一个明度位，替换旧版 indigo-600/accent/#6366f1/#5652cb 五色并存）。

### Neutral
- **冷灰工作台**（浅色 canvas #F7F7F9 / surface #FFFFFF / muted #EFEFF2 / inset #F2F3F5；深色 #101114 / #17181C / #202128 / #131417）：对应 M3 surface / surface-container-high / surface-container / surface-container-low 四级表面。文字 text #16181D（on-surface）与 text-muted #5B6069（on-surface-variant）。

### 状态色（扩展角色）
- **错误红**（#B3261E / #F2B8B5）：直接采用 M3 error 角色规范值。只给真实失败、危险操作、死节点。
- **在线绿**（#1B7F4B / #6FCFA0）：M3 无内置 success，按 on-surface 对比规则自建（两主题均 ≥4.5:1）。只给在线/可用/成功。
- **注意黄**（#9A6A00 / #E5C069）：只给降级/重连/配额将尽。不再用于收藏星。

### Named Rules
**The Quiet Ink Rule.** 普通数据一律中性色。延迟数值、字节量、计数不用状态色；延迟只在"死/超时"标红，其余用带相对时间的中性值表达新鲜度。
**The One Voice Rule.** 每个视图最多一个 accent 强调操作。选中态用 accent-soft 底 + accent 文字，不再制造第二套选中表达。
**The Two-Semaphore Rule.** 图表只允许两个数据色：下载=accent、上传=teal（#0D9488 / #2DD4BF）。这是全站唯一的数据编码用色例外。

## Typography

**西文/显示字体：** Avenir Next（Apple 系统内置人体几何无衬线）→ Segoe UI Variable / Segoe UI（Windows）→ ui-sans-serif/system-ui 兜底
**中文字体：** PingFang SC → Hiragino Sans GB → Microsoft YaHei UI / YaHei → Noto Sans CJK SC（系统栈，不加载 webfont——CSP 'self' 与离线可用性要求）
**等宽字体：** ui-monospace / SF Mono / Cascadia Code——仅用于 IP:端口、正则、原始 JSON 等代码与测量数据

**Character:** 西文几何无衬线 + 中文黑体，同属新怪格拉勒系，x-height 匹配，混排不跳。旧栈首位 Inter 已移除（从不曾真正加载）。

### Hierarchy（M3 字阶映射，全站只用这 6 档）
- **Display（600，24/32，-0.01em）**：页面标题（headline-small 位；中文页面不使用 display-large 以上）
- **Metric（600，24/32，tabular-nums）**：概览指标数值（同 headline-small）
- **Title（600，16/24，0）**：区块与组标题（title-medium）
- **Body（400，14/20，+0.25）**：默认正文与列表项（body-medium）
- **Body-large（400，16/24，+0.5）**：弹窗与说明长文（body-large）
- **Label（500，12/16，+0.1）**：徽标、元数据、计数（label-medium；禁全大写 eyebrow）
- **Mono（400，12/16）**：等宽数据（body-medium 的等宽变体）

### Named Rules
**The Tabular Rule.** 所有多变数字（速率、字节、延迟、计数）必须 tabular-nums；列对齐是数据界面的礼节。

## Layout

内容列上限 **1440px**（旧 1840px 收窄——超宽行让节点名与延迟相距半屏，扫读成本过高），页边距 clamp(16px, 2.5vw, 24px)。桌面 ≥768px：左侧固定 220px 侧边栏（Apple split view 骨架）+ 顶部工具栏（leading=页标题，trailing=该页唯一强调操作）+ 内容列。移动 <768px：底部标签栏（5 项 + 更多，MUST 不用 More 溢出隐藏——"更多"是显式抽屉列出全部次级页面）。断点从可用宽度推导（compact <600 / medium 600–839 / expanded ≥840，M3 breakpoints），不嗅探设备。

间距刻度（M3 4dp 基准）：组内 12 / 组间 16 / 区块间 24 / 页头下 24；**标题上方留白 ≥ 标题下方**。列表行高 40px（桌面）/ 44px（移动触控行）；双行数据行（主行 + 元数据行）按内容取 64px，行内操作目标仍须 ≥44px。

## Elevation & Depth

平面优先：层级主要由表面色阶（四级中性面）与一条 hairline 边框表达；阴影只留给"浮起于页面之上"的东西。M3 elevation 档位映射为 web 柔影，零偏移彩色光晕属于装饰，禁止。

### Shadow Vocabulary
- **level-0（默认）**：无阴影。卡片/分组 = surface + 1px border-soft。
- **level-1（下拉、浮出菜单、tooltip）**：`0 1px 2px rgba(0,0,0,.06), 0 2px 8px rgba(0,0,0,.08)`
- **level-2（弹窗、抽屉、toast）**：`0 4px 12px rgba(0,0,0,.12), 0 12px 32px rgba(0,0,0,.16)`
- **暗色模式**：阴影几乎不可见——层级改由表面色阶差（canvas→surface→muted 逐级提亮）表达，边框换为更亮的 border-dark。这正是 M3 dark elevation 的 tonal 做法。

## Shapes

三档圆角 + 胶囊，全站不允许第四档：**控件 8px**（按钮、输入框、行内选中底）、**容器 12px**（卡片、分组、菜单）、**大容器 16px**（弹窗、抽屉）、**胶囊 full**（开关轨道、状态点）。旧版 4/6/8/12 无刻度混用一并清场。卡片不嵌套：分组列表内部用 hairline + 留白，不再出现 Card 内 Card。

## Components

### Buttons
- **Shape：** 控件档 8px；高度 40px（M3 container.height）；移动端高频触控按钮提高至 44px 命中区
- **Primary（每视图 ≤1 个）**：accent 底 + accent-contrast 字；hover = state layer 8% 白/黑叠加；disabled = 38% 不透明度
- **Secondary**：surface 底 + hairline 边框；hover = surface-muted
- **Quiet**：无边框透明底 + text-muted 字；hover = surface-muted 底。表格行内、工具栏次要动作
- **Destructive**：错误红。**MUST 不占用 primary 位**；破坏性确认弹窗默认焦点落在取消
- **文案**：动词开头、用户语言（"保存修改"非"提交"、"断开全部"非"清除连接池"）

### Inputs / Fields
- inset 底 + 无边框，聚焦时 2px accent outline（offset 2）；错误 = danger 边框 + 字段下方 danger 文字（role=alert）
- 高度 40px；标签在字段上方（label 档），提示在下方

### 分组列表（本产品的主组件）
- 组 = Title 档标题 + 计数 + hairline；节点行 = Body 项 + Label 元数据，行高 44px
- 选中行 = accent-soft 底 + Check 图标（唯一选中表达，收藏区复用同一 token）
- 行内操作 ≤2 个常驻（切换 + 延迟），低频操作收进行尾菜单

### Navigation
- 桌面侧边栏 220px：当前项 accent-soft 底；底部版本与状态区 Label 档
- 移动底部栏：5 个高频 + "更多"抽屉；图标 24px + Label 文字，选中 accent
- 内核离线：页面顶部全局警示横幅（warning 角色）——状态必须越过侧边栏的小圆点被看见

### Dialogs
- 桌面居中 Modal / 移动底部 Drawer（同组件随断点换 placement），16px 圆角，level-2 阴影
- 按钮序：取消左（quiet），主操作右（primary；破坏性=danger + 焦点落取消）
- Esc 关闭、backdrop 点击关闭、关闭后焦点归还触发元素（沿用现有 a11y 骨架）

## Motion

原则：动效只表达**状态转换**，不做入场表演。标准缓动 `cubic-bezier(0.2, 0, 0, 1)`（M3 standard easing），时长 150–250ms；弹层 = 8px 上移 + fade；切换 = 内容交叉淡入。禁止：逐区块 fade-in-up、无限循环动画、装饰性 hover 位移。`prefers-reduced-motion` 全局兜底（现有实现保留）。

## Do's and Don'ts

### Do:
- **Do** 用排版与留白建层级：组标题 Title 档、留白分组、一条 hairline——先拆卡片，再想要不要边框
- **Do** 每个视图只保留一个 accent 强调操作，其余用 secondary/quiet
- **Do** 状态色三问：这是失败吗？这是降级吗？这是用户必须处置的吗？——三问皆否则用中性色
- **Do** 触控目标 ≥44×44 CSS px（视觉 36 + 命中扩展可用，相邻目标间距 ≥8px）
- **Do** 文字对比 ≥4.5:1（正文）/ 3:1（大字）——浅深两主题各验一遍
- **Do** 延迟值带测速时间（"87 ms · 5 分钟前"），新鲜度是数据的一部分
- **Do** 错误信息给出原因与出路（保留 ApiError.message，附重试）

### Don't:
- **Don't** 渐变横幅、毛玻璃卡片堆叠、"A · B · C" 中点串、全大写 eyebrow、逐区块 fade-in-up、全站同一圆角、"→"后缀按钮（任务书禁项）
- **Don't** 给普通数据上状态色；收藏星不用警示黄
- **Don't** 嵌套卡片；行内放置 ≥3 个常驻操作
- **Don't** 用 indigo-600/硬编码十六进制——色彩必须来自 token 变量
- **Don't** 在深色模式做浅色反相——按 M3 角色重映射
- **Don't** mono 字体做"技术感"装饰——只用于代码与测量数据
