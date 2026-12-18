# AI Doc Diff Roadmap

轻量级双机/多 Agent 协作路线图。任何协作者或 AI 助手在开工前应先 `git pull --rebase`，完成后同步更新本文件并运行 `python3 tests/smoke_test.py`。

## 正在进行（In Progress）

- [ ] 持续迭代审校阅读体验与多场景交接工作流

## 实战需求池（Backlog）

- [ ] **复杂 LaTeX / Markdown 表格与公式块可读性优化**：进一步提升长表格单元格内联改动与行间公式改动的视觉对照清晰度
- [ ] **`--strict` 机器可修复报错提示**：在质检警告中直接给出建议的 `section` ID 与双向 `jumpToNote` 补齐片段，降低 AI Agent 首次调用试错率
- [ ] **多轮累计审校与意见回传体验**：优化导出审校意见的上下文锚点，便于 AI 直接定位并自动重跑下一轮 diff

## 已完成（Done）

- [x] **官网交互 Demo 扩充与主 Demo 升级**：主 Demo 升级为 `jumpToNotes` 多目标拆分跳转并预置上一轮已接受浅灰记录；新增脱敏 Word 商业方案（`demo-business.html`）与 LaTeX 学术论文（`demo-academic.html`）交互演示；新增 macOS 可选 `--reload-tab` 原地刷新浏览器标签页并同步打磨首页文案
- [x] 上下对照视觉分层（成对容器 + 修改前/后胶囊）、右栏双区常驻筛选面板（零重叠）、板块胶囊切换、去 Git 术语化「修改时间」视图与轻量自定义悬浮提示
- [x] `0f53577` 新增 `ROADMAP.md`、自动化回归测试 `tests/smoke_test.py` 与 GitHub Actions CI
- [x] `d40c17f` 面向非技术用户重写 `docs/` 项目主页文案并折叠 CLI 参考
- [x] `a91c23d` 上线 Cloudflare Pages 项目主页与交互式演示
- [x] `8e18445` 通用文档格式支持（Word `.docx/.doc`、ODT、RTF、HTML、EPUB、RST/AsciiDoc/Org、多编码 TXT）与 `--list-sections`
- [x] `2f40328` 新增 `SKILL.md`、`sample_rules.json`、Agent 快速上手指引与 Python 3.9 兼容修复
- [x] `7bfccf0` 初始版本发布：单文件 HTML 审校面板、6 色原子意图荧光、对称双栏联动与 `--strict` 质检
