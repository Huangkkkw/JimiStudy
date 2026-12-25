# StudyHelper · 本地 AI 课件伴学工作台

> **Local-first AI Slide Study Workbench (PPTX / PDF)** — 以“课程 → 章节 PPT → 每一页问答卡片子页”为锚点，彻底解决看 PPT 时“课件、问 AI、记笔记三者割裂”的痛点。所有课件、笔记、问答记录与配置 **100% 存储在本地**。

---

## 核心特性

### 1. 课程 → 多章节课件管理
- **课程文件夹体系**：按课程归类（如《通信概论》《机器学习》《操作系统》），支持一次多选/拖拽批量导入多个章节的 `.pdf`、`.pptx`、`.ppt`。
- **高保真 PPTX 导入**：Windows 下自动调用本机 PowerPoint / WPS（或 LibreOffice）后台无窗导出高清 PDF，排版与公式 100% 还原，同时自动解析 PPT **演讲者备注（Speaker Notes）**。
- **中英文智能章节排序**：自动识别 `第一章 ~ 第九十九章`、`第1讲`、`Chapter 01`、`绪论` 等命名一键排序，也支持卡片直接拖拽或点击 `←` / `→` 微调顺序。
- **跨章节快捷切换**：学习页面顶部内置章节下拉菜单，学完本章直接跳下一章。

### 2. 为伴学与复习打磨的双场景布局
- **伴学模式（配合浏览器侧边栏 / 分屏网页 AI）**：
  - PPT 占满可视区域，支持**鼠标上下滚轮直接翻页**（`Ctrl + 滚轮` 缩放）；
  - PPT 右侧分界线紧贴一条极窄竖栏，依次排布 **「框选」「页图」「笔记」** 三个高频按钮，紧邻右侧 Gemini / ChatGPT 网页侧边栏输入框，几乎零鼠标移动距离。
- **复习模式（关掉右侧 AI 窗口后全屏复盘）**：
  - 顶部一键切换为 **左 PPT + 右宽栏问答卡片**，滚轮翻页时右侧同步切换本页所有问答笔记。
- **纯笔记总览 & 自测模式（脱离 PPT 刷笔记）**：
  - 按 **「课程 → 章节」** 或 **「重点难点 / 待复习 / 已掌握」** 分类通读全部问答卡片；
  - 支持 **「自测：只看问题」**（先藏答案，看自己问过的问题列表自测，点击展开核对答案）；
  - 支持 **一键导出带目录的分类 Markdown（`.md`）** 或 **打印 / 另存为 PDF 讲义**。

### 3. 免 API 网页 AI 协同 + 可选 API 直连
- **免 API 网页 AI 协同（默认，零费用 · 100% 合规）**：
  - 点 **「页图」** 或 **「框选」**（`Alt + 拖拽`）直接复制高清 PNG 进系统剪贴板，去右侧 Chrome Gemini / ChatGPT / Kimi / DeepSeek 侧边栏 `Ctrl+V` 提问，彻底告别外部截图软件；
  - 在网页 AI 中**鼠标拖选「问题 + 回答」后 `Ctrl+C`**，回 StudyHelper 点 **「粘贴问答卡片」** 或直接 `Ctrl+V`：内置 **HTML/KaTeX 剪贴板解析引擎**，自动还原原始 LaTeX 公式（避免纯文本复制导致的公式断裂与重复）、过滤图片附件杂项、保留表格与加粗，并**自动按「问题标题 → 答案」拆成独立卡片**（一次复制多轮问答也能自动拆成多张卡！）；
  - 若此前框选过 PPT 局部公式/图表，粘贴后会自动在 PPT 原位置生成 **编号标注图钉 `①` `②`**，点击可与问答卡片双向定位。
- **API 直连模式（可选）**：
  - 兼容任意 OpenAI Chat Completions 接口（通义千问 VL、DeepSeek、豆包视觉、OpenAI、Gemini、OpenRouter、本地 Ollama 等），支持多配置一键切换、视觉看图与纯文本自动回退、流式输出、`±1页` 跨页上下文及 AI 一键提炼笔记。

---

## 快速开始

### 环境要求
- [Node.js](https://nodejs.org/) `>= 20`（推荐 22 / 24 LTS）
- 如需直接导入 `.pptx` / `.ppt`：本机已安装 Microsoft PowerPoint、WPS 或 LibreOffice（纯 `.pdf` 导入无额外依赖）

### Windows 一键无黑框启动（推荐）
1. 克隆或下载本项目到本地目录：
   ```bash
   git clone https://github.com/Huangkkkw/StudyHelper.git
   cd StudyHelper
   ```
2. 直接双击根目录下的 **`启动StudyHelper.vbs`**（或 **`启动StudyHelper.bat`**）：
   - 首次运行会自动安装依赖并构建；
   - 之后每次双击都会**后台静默启动（无黑框）**，并优先使用 Google Chrome 打开 `http://127.0.0.1:3456`。
3. 关闭后台服务：点击网页右上角 **电源退出按钮**，或双击 **`停止StudyHelper.bat`**。

### 通用命令行启动（Windows / macOS / Linux）
```bash
npm install
npm run build
npm run start
# 浏览器打开 http://127.0.0.1:3456
```

### 开发模式
```bash
npm run dev
# 前端热重载 http://127.0.0.1:5173 + 后端 API http://127.0.0.1:3456
```

---

## 常用快捷键

| 快捷键 | 功能 |
| --- | --- |
| `鼠标滚轮 上/下` 或 `←` / `→` | 切换上一页 / 下一页 PPT |
| `Ctrl + 鼠标滚轮` | 放大 / 缩小 PPT |
| `S` 或 `Alt + 鼠标拖拽` | 框选 PPT 局部区域复制 / 提问 / 贴图 |
| `N` | 快速展开 / 收起本页问答笔记 |
| `Ctrl + K` | 课件内全局搜索（同步搜原文、问答卡片、备注） |
| `Esc` | 退出框选或关闭弹窗 |

---

## 技术栈与目录结构

- **前端**：React 19 + TypeScript + Vite + Tailwind CSS v4 + `pdfjs-dist`（离线 CMap 中文字体支持）+ `react-markdown` / `remark-gfm` / `remark-math` / `rehype-katex`
- **后端**：Node.js + Express 5 + TypeScript + `adm-zip` / `fast-xml-parser`
- **本地存储**：纯本地 JSON + PDF + 静态图片保存在 `data/` 目录（已加入 `.gitignore`，迁移或备份只需拷贝 `data/` 目录），服务仅监听 `127.0.0.1` 且限制同源本地 CORS。

```text
StudyHelper/
├── server/src/       # 本地 Express 后端、PPTX 转换器、流式模型代理与持久化存储
├── shared/           # 前后端共享类型与中英文智能章节号排序
├── web/src/          # React 学习工作台、HTML/KaTeX 剪贴板解析、PDF 画布与纯笔记总览
├── scripts/          # Windows 静默无黑框启动/停止脚本
└── data/             # 运行后自动生成的本地学习数据（不纳入 Git 版本控制）
```

## License

[MIT](./LICENSE)
