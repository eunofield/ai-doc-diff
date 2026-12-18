# AI Doc Diff Roadmap

轻量级双机/多 Agent 协作路线图。任何协作者或 AI 助手在开工前应先 `git pull --rebase`，完成后同步更新本文件并运行 `python3 tests/smoke_test.py`。

## 正在进行（In Progress）

- [ ] 完善双机直连 GitHub 协作与自动化回归质检（`tests/smoke_test.py` + GitHub Actions CI）

## 实战需求池（Backlog）

- [ ] **复杂 LaTeX / Markdown 表格与公式块可读性优化**：进一步提升长表格单元格内联改动与行间公式改动的视觉对照清晰度
- [ ] **`--strict` 机器可修复报错提示**：在质检警告中直接给出建议的 `section` ID 与双向 `jumpToNote` 补齐片段，降低 AI Agent 首次调用试错率
- [ ] **多轮累计审校与意见回传体验**：优化导出审校意见的上下文锚点，便于 AI 直接定位并自动重跑下一轮 diff
- [ ] **官网交互 Demo 扩充（`docs/`）**：补充 Word 商业/办公文书审校与学术论文长文改稿两个脱敏交互案例

## 已完成（Done）

- [x] `d40c17f` 面向非技术用户重写 `docs/` 项目主页文案并折叠 CLI 参考
- [x] `a91c23d` 上线 Cloudflare Pages 项目主页与交互式演示
- [x] `8e18445` 通用文档格式支持（Word `.docx/.doc`、ODT、RTF、HTML、EPUB、RST/AsciiDoc/Org、多编码 TXT）与 `--list-sections`
- [x] `2f40328` 新增 `SKILL.md`、`sample_rules.json`、Agent 快速上手指引与 Python 3.9 兼容修复
- [x] `7bfccf0` 初始版本发布：单文件 HTML 审校面板、6 色原子意图荧光、对称双栏联动与 `--strict` 质检
