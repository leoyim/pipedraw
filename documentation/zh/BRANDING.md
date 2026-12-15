# 品牌与 Logo 方案

## 1. 品牌信息

| 项目 | 内容 |
| --- | --- |
| 名称 | **PipeDraw** |
| GitHub 仓库 | `pipedraw`（`github.com/leoyim/pipedraw`） |
| npm 作用域 | `@pipedraw/*` |
| 中文宣传语 | **画布与脚本，实时同步。** |
| 英文宣传语 | **Draw pipelines, sync scripts.** / **Canvas and Jenkinsfile, always in sync.** |
| 定位关键词 | Open-source visual IDE for Jenkins Declarative Pipelines — bidirectional canvas ⇄ IR ⇄ Jenkinsfile |

## 2. Logo

### 2.1 正式资产

当前项目统一使用提供的方形图像作为唯一 Logo：

- 源文件：`assets/logo.png`（1080×1080，透明背景 PNG）
- Web 站点副本：`web/public/logo.png`
- README 页头、应用顶栏与浏览器 favicon 均引用该图像

不再保留旧版 SVG 字标、纯图标或派生组合；所有位置使用同一张图像，确保品牌一致性。

### 2.2 图形概念

Logo 为透明背景上的青绿 → 蓝色渐变双向环形回路：

1. **两条相向箭头**：上方向右、下方向左，构成闭环，表达「图形画布 ⇄ Jenkinsfile」的实时双向同步与 Pipeline IR 作为共同事实源。
2. **四颗白色圆心节点**：分布在回路四角，代表流水线中的 `Pipeline → Stage → Step` 节点与连接点，也呼应画布上的可编排节点。
3. **青绿到蓝色的渐变**：蓝色对应代码/脚本侧，青绿色对应可视化/运行侧，两者在回路上连续过渡，体现从编写到渲染的统一体验。
4. **透明背景**：图像本身无底色，可自然融入 README、文档、应用顶栏与深色/浅色界面；在白色页面上呈现清爽的蓝绿图形，在深色背景上白色圆心与彩色箭头依然醒目。

### 2.3 配色

| 角色 | 名称 | Hex | 使用场景 |
| --- | --- | --- | --- |
| 主色 | Flow Blue | `#0B63F6` | 回路上半段、右侧节点、主视觉强调 |
| 辅助色 | Flow Teal | `#10D9A0` | 回路下半段、左侧节点、同步/流动状态 |
| 节点圆心 | White | `#FFFFFF` | 四个节点圆心，与彩色圆环形成高对比 |
| 图形底 | Transparent | — | Logo PNG 背景，不自带底色 |
| 文档文字 | Ink / Slate | `#0F172A` / `#64748B` | 标题与说明文字（非 Logo 图形） |

- Logo 颜色固定，不随应用内主题色（蓝 / 红 / 橙 / 紫 / 绿）切换。
- 透明底使 Logo 可直接叠放在浅色或深色表面上；避免与低对比度杂色背景混用。

### 2.4 排版与组合

- README 页头：Logo 图像（建议宽度 220px）居中，下方为 `PipeDraw` 文字标题。
- 应用顶栏：30×30px Logo 紧邻 `PipeDraw` 字标与副标题。
- Favicon：直接使用 `web/public/logo.png`，在小尺寸下保留双向箭头与节点识别特征。
- 字体：`Inter` 优先，回退 `Segoe UI / -apple-system / Helvetica / Arial, sans-serif`；字标使用 Bold（700）。

### 2.5 适用场景

| 场景 | 用法 |
| --- | --- |
| GitHub 仓库头像 / 社交预览 | 使用 `assets/logo.png`，建议 512×512 及以上；可按需叠加浅色或深色底 |
| README / 文档页头 | 使用 `assets/logo.png`，展示宽度 180–260px |
| 浏览器 favicon / 应用图标 | 使用 `web/public/logo.png`，保证 24px 下可辨识 |
| 演示文稿 / 封面 | 可放在浅色或深色背景上，文字标题置于其下方或侧边 |
| 与 Jenkins 并列展示 | 使用文字 “for Jenkins Declarative Pipelines” 说明兼容性，不将 Jenkins 商标并入 Logo |

### 2.6 使用规范

- **安全边距**：Logo 四周至少保留图像宽度 10% 的空白。
- **最小尺寸**：不小于 24×24px；低于 24px 时箭头与节点可能难以辨认。
- **禁止**：拉伸变形、旋转、裁切节点、替换配色、添加投影/描边/发光、与低对比度背景混用。
- **一致性**：所有平台与文档引用同一张 `logo.png`，不另存或重新绘制变体。

### 2.7 资产文件

| 文件 | 说明 |
| --- | --- |
| `assets/logo.png` | 唯一正式 Logo 源文件（1080×1080 透明 PNG） |
| `web/public/logo.png` | 站点 favicon 与应用顶栏使用的副本 |
