<div align="center">
  <img src="./web/public/logo.svg" alt="基米伴学 JimiStudy Logo" width="84" height="84" />
  <h1>基米伴学 · JimiStudy</h1>
  <p><strong>本地优先的 AI 课件伴学工作台（PPTX / PDF）</strong><br />以「课程 → 章节 PPT → 逐页问答卡片 + 框选图钉」为锚点，彻底打通看课件、问 AI 与考前复习。</p>

  <p>
    <strong>简体中文</strong> · <a href="./README_EN.md">English</a>
  </p>

  <p>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-4f46e5.svg" alt="MIT License" /></a>
    <img src="https://img.shields.io/badge/Node.js-%3E%3D20-339933.svg" alt="Node.js >= 20" />
    <img src="https://img.shields.io/badge/Storage-100%25%20Local--First-0ea5e9.svg" alt="Local-First" />
    <img src="https://img.shields.io/badge/AI%20Mode-Zero--API%20Web%20%2B%20OpenAI%20API-8b5cf6.svg" alt="Zero-API + OpenAI API" />
  </p>
</div>

---

## 为什么做「基米伴学」？

平时看专业课 PPT 学习时，最割裂的体验往往是：
- 看课件遇到看不懂的公式或图表 → 切截图软件 → 切到网页 AI 粘贴提问 → 看完答案关掉窗口，几天后复习时**彻底忘了当时在哪一页问过什么**；
- 从 Gemini / ChatGPT 复制包含数学公式的回答回笔记软件时，**LaTeX 公式断裂、重复渲染、表格错位**，整理成本极高；
- 临近考试只想快速过一遍自己记录的难点问答，却不得不一页一页翻几百页 PPT。

**基米伴学（JimiStudy）** 就是为了彻底解决这套流程而生的本地学习工作台：
- **每一页 PPT 自带专属问答子页**：问题、答案、公式、框选图钉、难点标记全部精准绑定到对应页码；
- **免 API 网页 AI 丝滑协同**：直接配合浏览器侧边栏里已登录的 Gemini / ChatGPT / Kimi / DeepSeek 使用，**零 API 费用、100% 合规**，同时原生支持 OpenAI 兼容 API 直连；
- **100% 本地私有存储**：所有课件、问答卡片与图片都存在本地 `data/` 目录，不上传云端。

---

## 核心功能详解

### 1. 课程 → 多章节课件管理 & 智能章节排序

大学一门课通常有十几讲 PPT。基米伴学以**课程文件夹 → 章节列表**组织课件，告别散乱的单文件管理：

- **批量导入 `.pptx` / `.ppt` / `.pdf`**：支持一次多选或直接拖入整门课的所有章节文件；
- **高保真 PPTX 转换 & 备注提取**：Windows 下自动调用本机 PowerPoint / WPS（或 LibreOffice）后台静默导出高清 PDF，公式排版 100% 还原，同时自动解析每页 **PPT 演讲者备注（Speaker Notes）**；
- **中英文混合智能章节排序**：自动识别 `绪论`、`第一章 ~ 第九十九章`、`第 1 讲`、`Chapter 01` 等命名，点击「按章节号一键排序」即可秒排正确顺序；也支持卡片拖拽或点击 `←` / `→` 手动微调；
- **学习进度一眼掌握**：每张章节卡片自动统计已记录笔记页数、问答轮数与难点页数。

![书架与课程章节管理](./docs/images/library.png)

---

### 2. 「伴学」×「复习」双场景布局 + 页面直接文字批注 & 贴图

围绕「**平时边看 PPT 边问 AI**」和「**考前关掉 AI 全屏复盘**」两种真实学习状态，提供一键切换的双布局，同时支持直接在原 PPT / PDF 页面上写批注和贴图：

#### 伴学模式（配合右侧浏览器侧边栏 / 分屏网页 AI）
- **无浪费满幅 PPT 画布**：去掉冗余边栏，让 PPT 占据最大可视面积，支持**鼠标上下滚轮**及**键盘 `← / → / ↑ / ↓` 方向键**丝滑翻页、`Ctrl + 滚轮` 缩放；
- **统一底栏快捷工具条**：左侧放置页码、自适应缩放、标注显隐与演讲者备注；右侧紧邻 Chrome Gemini 底部输入框排布 **「文字」「贴图」** 与 **「框选」「页图」「笔记」**，既不占用 PPT 横向空间，鼠标几乎零移动即可完成提问与记卡；
- **页面直接文字批注（快捷键 `T`）**：在 PPT 上**拖拽画框**直接定好**换行宽度（框宽）与初始字号（框高，实时显示 `Aa` 预览）**，或单击即输；选中文字框后浮出轻量化工具栏，支持微调字号、加粗、5 种批注色与 4 种底色（透明 / 白底遮盖 / 便签黄 / 淡蓝底），可随时拖动位置、拉右边调换行宽或拉右下角等比缩放；
- **页面直接贴图（`Ctrl + V` / `贴图` / 拖入图片）**：复制任意截图或图表后在 PPT 页面直接按 `Ctrl + V`（或点「贴图」/ 拖入本地图片），即刻贴到当前页上，支持自由拖拽与锁比例四角缩放，全部持久保存在本地。

![伴学模式：满幅 PPT、页面文字批注与底栏快捷操作](./docs/images/workspace-companion.png)

#### 复习模式（关闭右侧 AI 后全屏复盘）
- 顶部一键切换为 **「左 PPT + 右宽栏问答卡片」**；
- 翻页时右侧实时同步本页沉淀的所有 **Q1 / Q2 问答卡片**，并针对中文与公式阅读体验采用 **编辑级排版规范**（`65ch` 舒适行宽、`1.82` 宽裕行距、标题近邻节奏、无竖线书本式表格与柔和内联代码），长篇公式解析久看不累；
- 之前框选提问过的公式/图表会在 PPT 原位置保留 **编号标注图钉 `①` `②`**，点击图钉或卡片标签即可双向定位；
- 顶部支持一键切换章节、标记 **「重点难点 / 待复习 / 已掌握」**，并支持 `Ctrl + K` 课件内全局搜索（同时检索 PPT 原文、页面文字批注、问答卡片与备注）。

![复习模式：左 PPT + 右编辑级排版 KaTeX 问答卡片](./docs/images/workspace-review.png)

---

### 3. 免 API 网页 AI 协同 & HTML/KaTeX 智能问答拆卡引擎

无需配置复杂 API Key，直接复用你浏览器里已登录的网页版 AI（Gemini、ChatGPT、Kimi、DeepSeek、Claude 等），同时内置多项针对理工科公式与笔记体验的深度优化：

- **告别外部截图软件**：点击右侧竖栏 **「页图」** 复制整页高清 PNG，或点 **「框选」**（快捷键 `S` / `Alt + 拖拽`）框出单个公式或图表直接进剪贴板，去右侧 AI 输入框 `Ctrl + V` 即可提问；
- **智能还原 LaTeX 公式（专治复制乱码）**：在网页 AI 中鼠标拖选「你的问题 + AI 回答」并 `Ctrl + C`，回到基米伴学点击 **「粘贴问答卡片」**（或直接 `Ctrl + V`）。内置 **HTML/KaTeX 剪贴板解析引擎**会优先读取剪贴板富文本中的 Gemini `data-math` 与 KaTeX `<annotation>` 原始 LaTeX 源码，自动清理重复渲染节点和 `image_*.png` 杂项，并修复 Markdown 表格内绝对值竖线 `|z|` 导致的串列问题；
- **多轮问答自动拆卡**：一次拖选复制多轮「问题 + 回答」，自动按「**问题作为标题 → 渲染排版后的答案**」拆分为多张独立问答卡片；
- **可选 API 直连模式**：如果你希望完全在软件内置面板中对话，可在设置中切换为「API 直连」，兼容任意 OpenAI Chat Completions 接口（通义千问 VL、DeepSeek、豆包视觉、OpenAI、Gemini、OpenRouter、本地 Ollama），支持多模型配置切换、视觉识图/纯文本自动回退、流式输出、`±1` 跨页上下文以及 AI 一键总结进笔记。

---

### 4. 纯笔记总览、自测刷题 & 一键分类导出

临近考前不想一页页翻 PPT 时，点击顶部 **「纯笔记」** 进入纯粹的笔记阅读与自测中心：

- **双维度分类视图**：支持按 **「课程 → 章节」** 顺着讲义复习，或按 **「重点难点 / 待复习 / 已掌握」** 集中攻克薄弱环节；
- **自测模式（只看问题）**：一键开启「**自测：只看问题**」，自动折叠全部答案，只展示你学习过程中问过的问题清单——先自己回忆思路，再点击单张卡片核对答案；
- **精准回溯原页**：每条笔记右上角自带 `查看原 PPT` 链接，遇到遗忘上下文一键跳回对应课件页；
- **一键导出讲义**：支持按当前分类与筛选条件导出**带目录的 Markdown（`.md`）**，或直接调用排版优化的 **「打印 / 另存为 PDF」** 生成纸质/平板复习讲义。

![纯笔记总览与自测导出](./docs/images/notes-hub.png)

---

## 快速开始

### 环境要求
- [Node.js](https://nodejs.org/) `>= 20`（推荐 22 / 24 LTS）
- 如需直接导入 `.pptx` / `.ppt`：本机已安装 Microsoft PowerPoint、WPS Office 或 LibreOffice（导入 `.pdf` 无需任何额外依赖）

### Windows 一键无黑框启动（推荐）

1. 克隆仓库到本地：
   ```bash
   git clone https://github.com/Huangkkkw/JimiStudy.git
   cd JimiStudy
   ```
2. 直接双击根目录下的 **`启动StudyHelper.vbs`**（或 `启动StudyHelper.bat`）：
   - 首次运行会自动执行依赖安装与前后端构建；
   - 启动后**后台静默运行（无丑陋 CMD 黑框）**，并优先调用 Google Chrome 打开 `http://127.0.0.1:3456`；
   - 推荐右键 `scripts/start-silent.vbs` →「发送到 → 桌面快捷方式」并自定义图标，即可一键从桌面启动。
3. 安全关闭服务：点击网页右上角 **电源退出按钮**，或双击 **`停止StudyHelper.bat`**。

### macOS / Linux / 通用命令行启动

```bash
git clone https://github.com/Huangkkkw/JimiStudy.git
cd JimiStudy
npm install
npm run build
npm run start
# 浏览器打开 http://127.0.0.1:3456
```

### 开发者热重载模式

```bash
npm run dev
# 前端 Vite: http://127.0.0.1:5173
# 后端 Express: http://127.0.0.1:3456
```

---

## 推荐学习工作流

### 方式 A：免 API 网页 AI 伴学 3 步流（最推荐）
1. **左课件 + 右 AI 分屏**：用 Google Chrome 打开 `http://127.0.0.1:3456`，在右侧打开 Chrome 自带的 **Ask Gemini 侧边栏**（或使用系统分屏把 ChatGPT / Kimi / DeepSeek 网页放在右半屏）。
2. **零截图工具提问**：在左侧「**伴学**」模式下滚轮看 PPT，遇到不懂的地方点右分界线的 **「框选」** 或 **「页图」**，切到右侧 AI 输入框按 `Ctrl + V` 直接贴图发问。
3. **一键存为问答卡片**：在右侧网页 AI 拖选「问题 + 回答」按 `Ctrl + C`，回到左侧点 **「笔记」** → **「粘贴问答卡片」**（或直接 `Ctrl + V`），自动还原公式并保存为当前页子页卡片（若此前框选过区域，还会自动生成图钉 `①`）。

### 方式 B：考前复习与自测
1. 关掉右侧 AI 窗口，切到 **「复习」** 模式全屏左滑 PPT、右看问答卡片；
2. 考前冲刺进入 **「纯笔记总览」**，筛选 **「重点难点」** 并开启 **「自测：只看问题」** 逐题过关；
3. 需要打印或放进 iPad 复习时，点击 **「打印 / 存 PDF」** 或 **「一键导出分类笔记 (.md)」**。

### 方式 C：开启内置 API 直连（可选）
1. 点击顶部 **「网页 AI 协同 (免 API)」** 打开设置弹窗，切换到 **「API 直连模式」**；
2. 选择预设模型（通义千问 VL、DeepSeek、OpenAI、Gemini、Ollama 等）或自定义 OpenAI 兼容 Base URL 与 API Key，点击测试连接并保存；
3. 回到学习工作台即可在右侧内置对话面板中直接带着当前页画面与上下文流式问答，并支持「提炼并写入笔记」。

---

## 常用快捷键

| 快捷键 | 功能 |
| --- | --- |
| `鼠标滚轮` 或 `←` / `→` / `↑` / `↓` | 切换上一页 / 下一页 PPT |
| `Ctrl + 鼠标滚轮` | 放大 / 缩小 PPT 画布 |
| `T` | 在当前 PPT 上画框输入文字批注（高=字号，宽=换行宽） |
| `Ctrl + V`（页面空白处） | 直接把剪贴板图片贴到当前 PPT 页面上 |
| `S` 或 `Alt + 鼠标拖拽` | 框选 PPT 局部区域（复制高清图 + 关联标注图钉） |
| `N` | 快速展开 / 收起当前页问答笔记 |
| `Ctrl + K` | 课件内全局搜索（同步搜原文、页面文字批注、问答卡片、备注） |
| `Delete` / `Backspace` | 删除当前选中的页面文字框或贴图 |
| `Esc` | 退出绘制/框选模式或关闭当前弹窗 |

---

## 技术栈与项目结构

- **前端**：React 19 + TypeScript 5.8 + Vite 6 + Tailwind CSS v4 + `pdfjs-dist`（离线本地 CMap / 标准字体支持）+ `react-markdown` / `remark-gfm` / `remark-math` / `rehype-katex`
- **后端**：Node.js + Express 5 + TypeScript + `adm-zip` / `fast-xml-parser`
- **本地存储与安全**：全部数据以可读 JSON + PDF + 图片保存在本地 `data/`（已加入 `.gitignore`，备份迁移只需拷贝 `data/` 文件夹）；服务仅绑定 `127.0.0.1` 且启用本地同源 CORS 保护。

```text
JimiStudy/
├── server/src/          # 本地 Express 后端、PPTX/PDF 转换器、OpenAI 兼容流式代理与本地存储
├── shared/              # 前后端共享 TypeScript 类型与中英文智能章节号排序算法
├── web/
│   ├── public/logo.svg  # 默认开源矢量图标（支持本地放置 web/public/icon.png 自动覆盖）
│   └── src/
│       ├── components/  # 书架、学习工作台、PDF 交互画布、问答笔记卡、纯笔记中心、设置弹窗
│       └── lib/         # HTML/KaTeX 剪贴板解析引擎、PDF 高清渲染与截图工具、API 客户端
├── scripts/             # Windows 静默无黑框启动 / 停止脚本
├── docs/images/         # README 功能演示截图（全部基于合成示例课件生成）
└── data/                # 运行后自动生成的本地学习数据（不纳入 Git 版本控制）
```

> **个性化图标小提示**：如果你想替换成自己的本地软件图标，只需将透明 PNG 放到 `web/public/icon.png`（已在 `.gitignore` 中忽略，不会误提交到仓库）并重新运行 `npm run build` 即可自动生效；未放置时自动使用内置 `logo.svg`。

---

## License

本项目基于 [MIT License](./LICENSE) 开源，欢迎 Star、Issue 与 PR！
