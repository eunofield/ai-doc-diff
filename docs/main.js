(function () {
  var STORAGE_KEY = "ai_doc_diff_site_lang";
  var PROMPTS = {
    zh: "请为当前写作项目启用 ai-doc-diff（协议文档：https://diff.eunofield.com/SKILL.md）：1）安装、复用与更新：优先检查本机独立工具目录（如 ~/.tools/ai-doc-diff，切勿混入文章项目；若无权访问请提醒我授权或改用可用独立目录）。已安装则直接复用并检查更新，有新版时升级并重读本地最新 SKILL.md（离线或升级失败时直接沿用本机版本并告知）；未安装则克隆 https://github.com/eunofield/ai-doc-diff 到独立工具目录并完成环境自检（若无法直连 GitHub，则下载解压 https://diff.eunofield.com/ai-doc-diff.zip，如受网络限制则提醒我手动下载解压后指定目录）。2）本地版本存档与持续协作：首次接入若当前文稿尚不在本地 Git 仓库内，默认自动配置纯本地 Git 存档与 .gitignore 并存下初始底稿（绝不推送远端；无 Git 时自动改用本地快照）。严格按本地 SKILL.md 核对章节并通过严格质检：若当前已有改稿，立即生成单文件 HTML 审校页发给我（macOS 下原地刷新标签页）；若尚未改稿，简短确认已就绪即可。此后每次改稿自动重生成审校页并继承审校进度，处理批注前先评估风险并保留已接受段落不动；每轮全部确认定稿后，自动本地阶段存档、归档审校页并推进下一轮对比起点。",
    en: "Please enable ai-doc-diff for this writing project (protocol: https://diff.eunofield.com/SKILL.md): 1) Install, reuse, and keep updated: first check for an existing standalone tool directory (such as ~/.tools/ai-doc-diff; never mix tool files into my manuscript folder, and if access is blocked, ask me to grant permission or use another standalone directory). If installed, reuse it, check for updates, upgrade when a newer release exists, and re-read the local SKILL.md (if offline or if upgrading fails, keep using the local copy and let me know). If missing, clone https://github.com/eunofield/ai-doc-diff into the standalone tool directory and run the environment check (if GitHub is unreachable, download and extract https://diff.eunofield.com/ai-doc-diff.zip instead, or if network access is restricted, ask me to download and extract it manually and point to the folder). 2) Local version archiving & continuous collaboration: on first intake, if the manuscript is not yet inside a local Git repository, automatically initialize local-only Git archiving with .gitignore and save the initial baseline (never push to any remote; fall back to local snapshots if Git is unavailable). Follow the local SKILL.md strictly to verify sections and pass strict quality checks: if revised text already exists, generate the standalone HTML review page right away (reloading the open tab in place on macOS); otherwise confirm briefly that it is ready. After every future edit, auto-regenerate the review page carrying prior review progress forward, evaluate risks before applying notes, leave approved passages untouched, and once a round is fully approved, automatically save a local stage checkpoint, archive the review page, and advance the next comparison baseline."
  };

  var DEMOS = [
    { src: "./demo.html", capKey: "demo1_cap" },
    { src: "./demo-business.html", capKey: "demo2_cap" },
    { src: "./demo-academic.html", capKey: "demo3_cap" }
  ];

  var SCENARIOS = {
    zh: [
      "请帮我润色/修改《文件名》，改完后用 ai-doc-diff 生成带修改理由的审校网页发给我。",
      "请用 ai-doc-diff 把《文件名》最近几轮累计改过的内容整理成一份审校网页，按修改阶段和修改脉络排好。",
      "请用 ai-doc-diff 对比《原稿.docx》和《新稿.docx》，把主要改动和修改理由写清楚，生成一个网页文件方便我发给同事或导师看。",
      "我已经在审校网页里标好了「✓ 接受」和「✎ 需修改」意见，并从顶栏「AI 交接指令」复制了修改清单发给你。请保留已接受的段落不要乱动，只按清单里的意见继续修改，改完后生成新一轮审校网页。"
    ],
    en: [
      "Please polish/revise <filename>, then use ai-doc-diff to create a review web page with clear margin reasons for each change.",
      "Use ai-doc-diff to combine all changes made to <filename> over recent rounds into one review web page organized by revision stage and theme.",
      "Use ai-doc-diff to compare <old.docx> and <new.docx>, explain the main changes in margin notes, and create a single web page I can share with a colleague or advisor.",
      "I marked Approved and Revise items in the review page and copied the self-contained AI Handoff prompt below. Please leave approved passages intact, revise only the flagged items, and generate the next round's review page."
    ]
  };

  var COPY = {
    zh: {
      page_title: "AI Doc Diff · 文稿审校：让 AI 改稿走出黑箱，每一轮推进都清晰可控",
      meta_desc: "把 AI 修改前后的 Word、Markdown、LaTeX、网页或 PDF 变成一个本机审校网页：左看正文增删，右看修改理由，改对的一键确认保留，不满意的直接标出发回重改。",
      skip_link: "跳至主要内容",
      iframe_title: "AI Doc Diff 交互审校演示",
      aria_home: "AI Doc Diff 首页",
      aria_nav: "主导航",
      aria_lang: "语言切换",
      aria_stage: "在线交互审校演示",
      aria_stage_tabs: "演示场景",
      aria_scenario_tabs: "日常使用场景",
      copy_failed: "复制失败，请手动复制",
      nav_stage: "在线演示",
      nav_howto: "怎么用",
      nav_features: "核心功能",
      nav_formats: "支持格式",
      nav_share: "分享",
      nav_support: "支持",
      nav_menu: "菜单",
      aria_menu_open: "展开导航菜单",
      aria_menu_close: "收起导航菜单",
      hero_title: "让 AI 改稿走出黑箱，每一轮推进都清晰可控。",
      hero_subtitle: "AI 协作改稿常会出现不符合预期的改动，甚至顺手改乱原本想保留的段落。AI Doc Diff 把修改前后的文稿生成一份本地审校网页，逐字对照变动并用旁注说明理由，帮你高效判断每一轮改动是否符合预期；改对的一键确认保留，不满意的直接标出重来，每轮定稿自动留存阶段底稿，多轮修改清楚可控。",
      hero_trust: "只在自己电脑运行，稿子不会发到网上 · 个人及非商业使用免费",
      cta_howto: "让 AI 帮你启用 ↓",
      demo1_t: "综合长文改稿",
      demo2_t: "Word 商业方案",
      demo3_t: "学术论文 LaTeX",
      demo1_cap: "可直接切换视图、筛选旁注、点击「✓ 接受 / ✎ 需修改」与双向跳转",
      demo2_cap: "原生解析 Word 标题、列表、预算表格与修订定稿，内置多轮批注示例",
      demo3_cap: "真实 LaTeX 源码对照，展示计量公式、回归表格与跨节论证拆分跳转",
      stage_open: "新窗口全屏打开 ↗",
      howto_title: "不用懂代码，在写稿对话里把这段话发给 AI 助手就行",
      howto_lead: "只需要一个能读写本机文件的 AI 助手（例如 Cursor、Claude Code、Codex、WorkBuddy、Trae、通义灵码等）。无需另开配置窗口，直接在当前写稿对话里发送下面这段通用指令：未安装时自动安装并检测环境，已安装时直接复用并检查更新，刚改完稿还会直接生成审校网页。",
      prompt_label: "通用启用指令（适用于首次安装、新项目接入与版本更新）",
      prompt_hint: "换新项目或新对话时直接重发同一段，不会重复安装；无法直连 GitHub 时会自动改用本站镜像包安装。",
      btn_copy: "一键复制这段话",
      btn_copy_short: "复制",
      copied: "已复制 ✓",
      loop_title: "配好之后，日常怎样把控每一轮 AI 改稿？",
      loop_lead: "长文章往往要改好几轮。每轮改了什么、哪些已经拍板、哪些还要重来，都在同一个网页里看得清清楚楚，不让 AI 暗中改乱定稿。",
      loop1_title: "AI 改稿并交给你一个审校网页",
      loop1_desc: "照常让 AI 润色或修改文稿，改完后它会生成一个审校网页。双击用浏览器打开，首次可点顶栏「使用引导」按模块上手；左边看正文具体增删，右边看每一处为什么要这样改。",
      loop2_title: "逐条或批量把关表态",
      loop2_desc: "改对的点「✓ 接受」，正文和旁注卡片同步退为浅灰，视线只留在剩余未审的彩色高亮上；不满意的点「✎ 需修改」写下意见，也支持「☑ 多选」批量勾选，或按修改脉络、修订范围整组确认。",
      loop3_title: "意见自动留存，随时可导出副本",
      loop3_desc: "每次点击和输入都会自动保存在浏览器本机，刷新页面也不会丢，无需先点保存。需要把带批注的审校页存档或发给同事、导师时，点顶栏「导出副本」即可。",
      loop4_title: "复制「AI 交接指令」，只改需要改的地方",
      loop4_desc: "审完直接点顶栏「AI 交接指令」，指令里已自动带上全部「✎ 需修改」意见与准确进度统计。一键复制发回 AI，明确要求保留已接受段落不动；全审通过后即可留好阶段底稿，作为下一轮对比起点。",
      usage_title: "平时遇到这 4 种情况，直接这样跟 AI 说",
      use1_tab: "改完稿出审校页",
      use2_tab: "看多轮累计改动",
      use3_tab: "对比两份文件",
      use4_tab: "按网页里的意见续改",
      dev_note_prefix: "需要手动命令行用法或完整参数表？",
      dev_note_link: "直接查看 GitHub README ↗",
      feat_title: "由你全程把关，每一轮 AI 修改都看得清、管得住",
      feat_lead: "既充分借助 AI 改稿提效，又不错漏任何一处擅自改动，专为长文多轮审校设计。",
      feat1_t: "整篇文章连贯阅读，三种对照版式与护眼纸色",
      feat1_d: "可在「行内标改」「左右分栏」「上下对照」间一键切换，支持切换暖纸「护眼」主题与查看「源码」；界面控件层次清晰，只高亮真正改动的字词句，修改前以较浅同色底加红色删除线标出，修改后以饱满同色底突出，电脑与手机端都能顺畅审阅。",
      feat2_t: "6 色荧光旁注、单行紧凑筛选与划词批注",
      feat2_d: "6 种荧光色把正文改动和右侧理由一一对应；搜索统一收在顶栏（支持切换正文/旁注），右侧旁注栏顶部可按视角、审阅状态（默认只看「未审」）和修改脉络快速筛选，正文拖选即可直接标记「考虑删除」或「批注 / 改写」。",
      feat3_t: "整段删掉或挪到别处，点一下就能核实",
      feat3_d: "如果 AI 删掉一整段、新写了一段，或把某段拆分挪到了后面的章节，旁注卡片都会写明去向和由来；点一下直接跳过去核实，看完还能一键回到原处。",
      feat4_t: "表格、插图、引用与多文件整书同页对照",
      feat4_d: "Word 表格、本地图片、LaTeX 矢量图与 BibTeX 文献引用变动直接嵌入审校网页原地对照；还支持把多份章节文件或 Quarto 书稿合并进同一份审校页，跨章对照审阅。",
      feat5_t: "「AI 交接指令」自带完整意见，不用先保存即可发回续改",
      feat5_d: "所有审阅标记实时保存在本机；点顶栏「AI 交接指令」会自动把全部「✎ 需修改」意见与准确进度打包进复制指令，发回 AI 时明确要求保留已接受段落不动；定稿后可归档阶段快照，在顶栏「历史版本」面板中随时查看历次审校页、复制跨版本对比或单条恢复指令。",
      feat6_t: "离线单文件运行，联网自动提醒新版本",
      feat6_d: "整份审校页就是一个独立网页，默认不记录本机文件夹路径，断网也能正常查阅和批注，只有包含公式时才按需加载公式显示组件；点左上角品牌菜单可随时检查更新，联网检测到新版本时左下角会自动提醒，一键复制指令即可让 AI 助手完成升级。",
      formats_title: "平时写文章用的文件，几乎都能直接对比",
      formats_lead: "不用装额外软件，常见的办公文档、网页、电子书、笔记和论文都能直接对照，不同格式之间也能互相比较。",
      fmt_word_t: "Word 文档",
      fmt_word_d: "自动保留标题、加粗斜体、列表和表格，支持新版与旧版 Word，有修订痕迹时自动按定稿内容对比。",
      fmt_md_t: "笔记与学术论文",
      fmt_md_d: "支持常见笔记软件与学术论文排版文件，完整保留数学公式、表格与参考文献，插图与 LaTeX 图表也能直接嵌在网页里前后对照。",
      fmt_odt_t: "其他办公与富文本",
      fmt_odt_d: "兼容 WPS、LibreOffice 和 Mac「文本编辑」保存的文档，中文内容正常显示不乱码。",
      fmt_web_t: "网页与电子书",
      fmt_web_d: "自动去掉网页里的多余代码和广告干扰，按章节顺序提取干净的正文来对比。",
      fmt_tech_t: "知识库与说明文档",
      fmt_tech_d: "自动识别章节标题并整理成清晰的对照结构，也支持和其他格式的文件互相比较。",
      fmt_txt_t: "纯文本与 PDF",
      fmt_txt_d: "纯文本自动识别中文编码不乱码（很长的文章会自动分段）；文字型 PDF 同样支持对比（首次遇到时如缺少解析组件，AI 会自动提醒安装；扫描件需先文字识别）。",
      handoff_title: "不只是给 AI 改稿用，也适合发给同事、导师或编辑",
      handoff_lead: "不用配置专业工具，也不用另写长篇修改说明邮件。把新旧两份文稿打包成一个网页文件发给对方，双击就能看到正文改动、修改理由和你的全部审阅意见。",
      ho1_t: "任意两份稿都能直接对照",
      ho1_d: "不需要懂版本管理，把修改前和修改后的两份文件交给 AI，就能打包成一份清晰的审校网页。",
      ho2_t: "发过去就能双击打开",
      ho2_d: "对方不用安装任何软件或插件，浏览器双击即看；审完点顶栏「导出副本」即可把带批注的网页发回。",
      ho3_t: "改动、理由和审阅意见集中在一页",
      ho3_d: "哪些已经同意、哪些还要再改一目了然，既能逐段核对，也能按修改脉络快速看懂整轮思路。",
      faq_title: "常见问题",
      faq1_q: "需要付费吗？",
      faq1_a: "个人及非商业使用免费，本工具本身的源代码公开托管在 GitHub（PolyForm Noncommercial 1.0.0 协议）。如有商业使用需求，欢迎来信联系 hello@eunofield.com 沟通授权。",
      faq2_q: "我的稿件会上传到云端服务器吗？怎么确认没有隐蔽上传或后门？",
      faq2_a: "不会。文稿对比、审校网页生成、批注记录和副本导出全部在你自己的电脑上完成，默认也不记录本地文件夹路径，断网同样可用（仅在含数学公式时按需加载 MathJax，以及联网时只读检查一次 version.json 版本号，可关闭）。本工具本身的全部源代码公开托管在 GitHub（github.com/eunofield/ai-doc-diff）；不懂代码也没关系，你可以直接把工具仓库地址发给自己的 AI 助手，让它逐文件核查是否存在任何数据上传或后门。",
      faq3_q: "需要我自己提前安装 Python 或其他软件吗？",
      faq3_a: "不用提前折腾。首次把启用指令发给 AI 助手后，它会自动检测本机环境，缺少运行环境时直接提醒并协助你装好（macOS 与 Windows 均可）。",
      faq4_q: "如果没有能读写本地文件的 AI 助手，能用吗？",
      faq4_a: "日常使用最省心的方式是配合支持本机文件的 AI 助手；如果你熟悉命令行，也可以按 GitHub README 直接在终端运行脚本生成审校网页。",
      faq5_q: "对比 PDF 有什么限制？",
      faq5_a: "支持提取并对比文字型 PDF；如本机尚未安装解析组件，首次对比 PDF 时 AI 会自动提醒安装。纯图片扫描版 PDF 需先做文字识别（OCR）。",
      faq6_q: "以后有新功能怎么更新？",
      faq6_a: "点击审校网页左上角「AI Doc Diff | 文稿审校 ▾」可随时检查更新，联网检测到新版本时左下角也会自动提示；也可以直接在任意对话里重发上面的通用启用指令，或告诉 AI 助手“帮我更新 AI Doc Diff”即可自动升级，不会影响已有的文稿和批注。",
      footer_copy: "© 2026 Eunofield · 晴旷之野 · 文稿审校 (PolyForm Noncommercial 1.0.0)",
      footer_demo: "全屏交互演示",
      footer_skill: "AI 操作说明 (SKILL.md)",
      footer_version: "版本清单",
      tour_dock_label: "▶ 互动引导",
      tour_pill_0: "1. 切换对比视图",
      tour_pill_1: "2. 标记「接受」",
      tour_pill_2: "3. 跳转到挪动位置",
      tour_pill_3: "4. 直接对照表格",
      tour_pill_4: "5. 复制指令发给 AI",
      tour_prev: "上一步",
      tour_next: "下一步",
      tour_done: "完成引导",
      support_sec_title: "免费使用与支持",
      support_sec_body: "本项目免费提供，不设付费门槛（限个人及非商业使用），不希望费用成为思考、学习与创作的阻碍。如果对你有所帮助，欢迎分享给有需要的人，也感谢你的支持与赞赏，支持作者持续开发和维护更多免费作品，让更多人受益。",
      share_sec_cta: "分享给朋友",
      share_copied: "已复制推荐语，欢迎分享。",
      share_failed: "当前环境限制自动复制，可直接转发本页链接。",
      share_text: "推荐《文稿审校 · AI Doc Diff》（Eunofield 晴旷之野）：把 AI 修改前后的文稿生成单文件本地审校网页，逐字对照增删并用旁注说明理由，个人及非商业使用免费：https://diff.eunofield.com",
      support_sec_cta: "支持项目 →"
    },
    en: {
      page_title: "AI Doc Diff: Keep AI Writing Out of the Black Box",
      meta_desc: "Turn before-and-after Word docs, Markdown, LaTeX, web pages, or PDFs into a local review web page: see exact edits on the left, reasons on the right, keep what works, and send back only what needs revision.",
      skip_link: "Skip to main content",
      iframe_title: "AI Doc Diff interactive review demo",
      aria_home: "AI Doc Diff home",
      aria_nav: "Primary navigation",
      aria_lang: "Language",
      aria_stage: "Live interactive review demo",
      aria_stage_tabs: "Demo scenarios",
      aria_scenario_tabs: "Usage scenarios",
      copy_failed: "Copy failed, please copy manually",
      nav_stage: "Demo",
      nav_howto: "How to Use",
      nav_features: "Features",
      nav_formats: "Formats",
      nav_share: "Share",
      nav_support: "Support",
      nav_menu: "Menu",
      aria_menu_open: "Open navigation menu",
      aria_menu_close: "Close navigation menu",
      hero_title: "Keep AI writing out of the black box. Review every round with confidence.",
      hero_subtitle: "AI edits do not always match what you intended, and can alter passages you wanted to keep. AI Doc Diff turns before-and-after drafts into a local review page pairing word-level changes with margin reasons, so you can quickly judge whether each round meets your expectations, keep what works, flag what does not, and lock in each approved round with a local checkpoint.",
      hero_trust: "Runs only on your computer and never sends your drafts online · Free for personal & noncommercial use",
      cta_howto: "Enable with your AI ↓",
      demo1_t: "Long-Form Essay",
      demo2_t: "Word Proposal",
      demo3_t: "LaTeX Paper",
      demo1_cap: "Switch diff layouts, filter margin notes, test Approved / Revise marks, and follow jump links",
      demo2_cap: "Native Word headings, lists, KPI tables, and Track Changes with pre-loaded review notes",
      demo3_cap: "Real LaTeX source diff with econometric equations, regression tables, and cross-section jumps",
      stage_open: "Open Full Screen ↗",
      howto_title: "No coding required: paste this prompt right inside your writing chat",
      howto_lead: "Works with any AI assistant that can read and write local files (Cursor, Claude Code, Codex, WorkBuddy, Trae, Tongyi Lingma, and more). No separate setup window needed: if not yet installed it sets up the local tool, if already installed it reuses the tool and checks for updates, and if edits already exist it builds the review page immediately.",
      prompt_label: "Universal enable prompt (first-time setup, new projects, or updates)",
      prompt_hint: "Reuse this same prompt in any new writing project or chat without re-installing; if GitHub is unreachable, your AI will automatically fall back to the direct mirror package.",
      btn_copy: "Copy Message",
      btn_copy_short: "Copy",
      copied: "Copied ✓",
      loop_title: "How you keep control across every round of AI editing",
      loop_lead: "Long drafts take multiple rounds. Everything changed, approved, or flagged for revision stays visible in one page, so you stay in control across every pass.",
      loop1_title: "AI revises and gives you a review page",
      loop1_desc: "Ask your AI to edit your document as usual. It creates a single review web page: double-click to open (click Guide in the top bar for a modular walkthrough), with exact additions and deletions on the left and clear reasons on the right.",
      loop2_title: "Approve or flag item by item or in batches",
      loop2_desc: "Click ✓ Approve on edits you like and both the highlight and margin card fade to light gray so unreviewed changes stand out. Click Revise to leave inline notes, or decide in batches with Multi-select and thread or round controls.",
      loop3_title: "Auto-saves in browser; export a copy anytime",
      loop3_desc: "Every click and note saves automatically in local browser storage and survives refreshes without clicking Save first. Use Export Copy in the top bar whenever you want a standalone annotated HTML file to archive or share.",
      loop4_title: "Copy the self-contained AI Handoff prompt",
      loop4_desc: "Click AI Handoff in the top bar to copy a prompt that automatically embeds all Revise comments and exact review counts, instructing your AI to leave approved passages untouched. Once finished, your AI saves a local checkpoint as the next diff baseline.",
      usage_title: "What to say to your AI in 4 everyday situations",
      use1_tab: "Review After Edits",
      use2_tab: "Review Multiple Rounds",
      use3_tab: "Compare Two Files",
      use4_tab: "Apply Review Notes",
      dev_note_prefix: "Looking for manual CLI flags or full documentation?",
      dev_note_link: "Read the GitHub README ↗",
      feat_title: "Human in the loop, so every AI round stays trustworthy",
      feat_lead: "Get the speed of AI drafting without losing control of your voice, terms, or structure.",
      feat1_t: "Continuous reading across three layouts and eye-care paper mode",
      feat1_d: "Switch between Inline, Side-by-Side, and Top-Bottom views, toggle warm-paper Eye-Care mode, or inspect raw Source. Controls stay clear and uncluttered: only actual changed words are highlighted, with lighter matching tints and red strikethrough for deletions and fuller tints for additions.",
      feat2_t: "Six-color margin notes, compact single-row rail, and drag-select notes",
      feat2_d: "Six highlight colors pair body edits with margin reasons. Search lives in one top-bar box (body or notes), the margin rail fits view, status (Pending by default), and thread filters into a single row, and selecting any body text lets you flag Consider Deleting or Add Note / Rewrite.",
      feat3_t: "Verify deleted or moved paragraphs in one click",
      feat3_d: "Whole-paragraph deletions, additions, and cross-section moves state where they came from or went. Click once to jump and verify, then jump right back.",
      feat4_t: "Compare tables, figures, citations, and multi-file books in one page",
      feat4_d: "Word tables, local images, LaTeX vector diagrams, and BibTeX citation changes render right inside the review HTML. You can also combine multiple chapter files or a Quarto book into a single cross-chapter review page.",
      feat5_t: "Self-contained AI Handoff prompt, no save step required",
      feat5_d: "Review state saves automatically as you work. Clicking AI Handoff bundles your full Revise list and exact progress counts directly into the copied prompt, telling your AI to leave approved passages untouched. Archive finalized milestones into the top-bar History snapshots menu to browse past rounds or copy compare and restore prompts.",
      feat6_t: "Single offline file with automatic update notices",
      feat6_d: "Everything lives in one standalone HTML file that omits local file paths by default, works offline, and loads the math engine only when formulas are present. Check for updates anytime from the top-left menu, or follow the bottom-left notice when online to copy a one-click AI upgrade prompt.",
      formats_title: "Compare almost any document you already write in",
      formats_lead: "No extra apps to install. Compare office files, web pages, e-books, notes, and papers directly, even across different formats.",
      fmt_word_t: "Microsoft Word",
      fmt_word_d: "Keeps headings, bold/italic, lists, and tables intact for modern and older Word files, reading final Track Changes text automatically.",
      fmt_md_t: "Notes & Academic Papers",
      fmt_md_d: "Supports popular note-taking and academic paper formats, preserving equations, tables, references, and inline before/after figures.",
      fmt_odt_t: "Other Office & Rich Text",
      fmt_odt_d: "Reads documents from LibreOffice, WPS, and Apple TextEdit cleanly without garbled text.",
      fmt_web_t: "Web Pages & E-books",
      fmt_web_d: "Strips away web clutter and keeps clean chapters in reading order.",
      fmt_tech_t: "Knowledge Bases & Docs",
      fmt_tech_d: "Recognizes section headings automatically and compares cleanly with any other format.",
      fmt_txt_t: "Plain Text & PDF",
      fmt_txt_d: "Reads plain text without garbled characters (auto-splitting very long drafts) and compares text-based PDFs (your AI prompts to install the parser on demand if missing; scanned PDFs require OCR first).",
      handoff_title: "Not just for AI drafts: easy to share with colleagues, advisors, or editors",
      handoff_lead: "No special tools to install and no long handoff emails. Send one self-contained web page showing the edits, the reasons, and all your review comments.",
      ho1_t: "Compare any two drafts directly",
      ho1_d: "No version-control setup needed. Hand the old and new files to your AI to package into one review web page.",
      ho2_t: "Double-click to open anywhere",
      ho2_d: "Your reviewer needs no plugins or apps. Open in any browser, add comments, and click Export Copy to send the annotated page back.",
      ho3_t: "Edits, reasons, and decisions in one place",
      ho3_d: "Approved and pending items are clear at a glance, whether reading section by section or by revision theme.",
      faq_title: "FAQ",
      faq1_q: "Is it free to use?",
      faq1_a: "Free for personal and noncommercial use, with this tool's own source code publicly hosted on GitHub (PolyForm Noncommercial 1.0.0). For commercial use or licensing, please contact hello@eunofield.com.",
      faq2_q: "Are my manuscripts ever uploaded to a server? How can I verify there are no backdoors?",
      faq2_a: "Never. Diffing, review notes, and exports run locally on your computer, omitting local file paths by default and working offline (the only two read-only network requests are loading MathJax on demand for equations and checking version.json for updates, which can be disabled). This tool's own full source code is publicly readable at github.com/eunofield/ai-doc-diff. Even if you do not read code, you can send that tool repository URL to your AI assistant and ask it to audit every file for any data upload or backdoor.",
      faq3_q: "Do I need to install Python or other software myself first?",
      faq3_a: "No prep needed. Once you send the setup message to your AI assistant, it checks your local environment automatically and walks you through installing anything missing (macOS and Windows supported).",
      faq4_q: "Can I use it without a file-capable AI assistant?",
      faq4_a: "Using a file-capable AI assistant is the smoothest path; if you are comfortable with a terminal, you can also run the script directly following the GitHub README.",
      faq5_q: "What are the limits for comparing PDFs?",
      faq5_a: "Text-based PDFs are supported directly. If the local PDF parser is missing, your AI offers to install it the first time you compare a PDF. Image-only scanned PDFs need OCR first.",
      faq6_q: "How do I update when new features arrive?",
      faq6_a: "Click AI Doc Diff in the top-left corner of any review page to check for updates anytime; review pages also notify you automatically when online. Re-paste the universal enable prompt in any chat or ask your AI assistant to update AI Doc Diff, and your existing manuscripts and review notes stay untouched.",
      footer_copy: "© 2026 Eunofield · AI Doc Diff (PolyForm Noncommercial 1.0.0)",
      footer_demo: "Full-Screen Demo",
      footer_skill: "AI Guide (SKILL.md)",
      footer_version: "Version Manifest",
      tour_dock_label: "▶ Guided Tour",
      tour_pill_0: "1. Switch view",
      tour_pill_1: "2. Mark as approved",
      tour_pill_2: "3. Jump to moved text",
      tour_pill_3: "4. Compare tables",
      tour_pill_4: "5. Copy prompt for AI",
      tour_prev: "Previous",
      tour_next: "Next",
      tour_done: "Finish",
      support_sec_title: "Free Access & Support",
      support_sec_body: "This project is free to use with no paywalls (for personal and noncommercial use), so that cost does not get in the way of thinking, learning, or creative work. If you find it helpful, please share it with others. Any support or sponsorship is genuinely appreciated: it helps the author continue developing and maintaining quality work so that more people can benefit.",
      share_sec_cta: "Share with Friends",
      share_copied: "Copied share note; feel free to pass it along.",
      share_failed: "Could not copy automatically; please share the page link.",
      share_text: "Check out AI Doc Diff (by Eunofield): turns before-and-after AI edits into a single local HTML review page with side-by-side diffs and margin reasons, free for personal & noncommercial use: https://diff.eunofield.com",
      support_sec_cta: "Support →"
    }
  };

  var currentLang = "en";
  var currentDemo = 0;
  var currentScenario = 0;

  function applyDemo(idx) {
    if (!DEMOS[idx]) idx = 0;
    currentDemo = idx;
    var item = DEMOS[idx];
    var frame = document.getElementById("live-demo-frame");
    var openLink = document.getElementById("stage-open-link");
    var caption = document.getElementById("stage-caption");
    var embedSrc = item.src + "?embed=1&v=20261227a";
    if (frame && frame.getAttribute("src") !== embedSrc) {
      frame.setAttribute("src", embedSrc);
    }
    if (openLink) openLink.setAttribute("href", item.src);
    if (caption && COPY[currentLang] && COPY[currentLang][item.capKey]) {
      caption.textContent = COPY[currentLang][item.capKey];
    }
    var stagePanel = document.getElementById("stage-panel");
    var tabs = document.querySelectorAll(".stage-tab");
    for (var i = 0; i < tabs.length; i++) {
      var active = i === idx;
      tabs[i].classList.toggle("is-active", active);
      tabs[i].setAttribute("aria-selected", active ? "true" : "false");
      tabs[i].setAttribute("tabindex", active ? "0" : "-1");
    }
    if (stagePanel && tabs[idx]) {
      stagePanel.setAttribute("aria-labelledby", tabs[idx].id);
    }
  }

  function applyLang(lang) {
    if (!COPY[lang]) lang = "zh";
    currentLang = lang;
    var dict = COPY[lang];
    document.documentElement.lang = lang === "zh" ? "zh-Hans" : "en";
    document.title = dict.page_title;

    var metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc && dict.meta_desc) metaDesc.setAttribute("content", dict.meta_desc);
    var frame = document.getElementById("live-demo-frame");
    if (frame && dict.iframe_title) frame.setAttribute("title", dict.iframe_title);
    var brand = document.querySelector(".wordmark");
    if (brand && dict.aria_home) brand.setAttribute("aria-label", dict.aria_home);
    var nav = document.querySelector(".site-nav");
    if (nav && dict.aria_nav) nav.setAttribute("aria-label", dict.aria_nav);
    var langGrp = document.querySelector(".lang-switch");
    if (langGrp && dict.aria_lang) langGrp.setAttribute("aria-label", dict.aria_lang);
    var stageShell = document.querySelector(".stage-shell");
    if (stageShell && dict.aria_stage) stageShell.setAttribute("aria-label", dict.aria_stage);
    var stageTabs = document.querySelector(".stage-tabs");
    if (stageTabs && dict.aria_stage_tabs) stageTabs.setAttribute("aria-label", dict.aria_stage_tabs);
    var scTabs = document.querySelector(".scenario-tabs");
    if (scTabs && dict.aria_scenario_tabs) scTabs.setAttribute("aria-label", dict.aria_scenario_tabs);

    var nodes = document.querySelectorAll("[data-i18n]");
    for (var i = 0; i < nodes.length; i++) {
      var key = nodes[i].getAttribute("data-i18n");
      if (key && dict[key] !== undefined) {
        nodes[i].textContent = dict[key];
      }
    }

    var promptEl = document.getElementById("agent-prompt-text");
    if (promptEl) promptEl.textContent = PROMPTS[lang];

    var scEl = document.getElementById("scenario-prompt-text");
    if (scEl) scEl.textContent = SCENARIOS[lang][currentScenario] || SCENARIOS[lang][0];

    var caption = document.getElementById("stage-caption");
    var item = DEMOS[currentDemo] || DEMOS[0];
    if (caption && dict[item.capKey]) {
      caption.textContent = dict[item.capKey];
    }

    var supportLinks = document.querySelectorAll('a[href^="https://eunofield.com/support"]');
    for (var sIdx = 0; sIdx < supportLinks.length; sIdx++) {
      supportLinks[sIdx].setAttribute("href", lang === "zh" ? "https://eunofield.com/support?lang=zh" : "https://eunofield.com/support?lang=en");
    }

    var btns = document.querySelectorAll(".lang-option");
    for (var j = 0; j < btns.length; j++) {
      var active = btns[j].getAttribute("data-lang") === lang;
      btns[j].classList.toggle("is-active", active);
      btns[j].setAttribute("aria-pressed", active ? "true" : "false");
    }

    var navToggle = document.getElementById("nav-toggle");
    var siteHeader = document.getElementById("site-header");
    if (navToggle && siteHeader) {
      var isOpen = siteHeader.classList.contains("nav-open");
      navToggle.setAttribute("aria-label", isOpen ? dict.aria_menu_close : dict.aria_menu_open);
    }
    if (typeof renderTourBar === "function") renderTourBar();
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch (_) {}
  }

  function initMobileNav() {
    var header = document.getElementById("site-header");
    var toggle = document.getElementById("nav-toggle");
    var nav = document.getElementById("primary-nav");
    if (!header || !toggle || !nav) return;
    function setOpen(open) {
      header.classList.toggle("nav-open", open);
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
      var dict = COPY[currentLang] || COPY.zh;
      toggle.setAttribute("aria-label", open ? dict.aria_menu_close : dict.aria_menu_open);
    }
    toggle.addEventListener("click", function (e) {
      e.stopPropagation();
      setOpen(!header.classList.contains("nav-open"));
    });
    nav.addEventListener("click", function (e) {
      if (e.target && e.target.closest("a")) setOpen(false);
    });
    document.addEventListener("click", function (e) {
      if (header.classList.contains("nav-open") && !header.contains(e.target)) {
        setOpen(false);
      }
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && header.classList.contains("nav-open")) {
        setOpen(false);
        toggle.focus();
      }
    });
    window.addEventListener("resize", function () {
      if (window.innerWidth > 820 && header.classList.contains("nav-open")) {
        setOpen(false);
      }
    });
  }

  function initHeaderScroll() {
    var header = document.getElementById("site-header");
    if (!header) return;
    function sync() {
      header.classList.toggle("is-scrolled", window.scrollY > 12);
    }
    sync();
    window.addEventListener("scroll", sync, { passive: true });
  }

  function wireTablistKeyboard(tabs, onSelect) {
    for (var i = 0; i < tabs.length; i++) {
      (function (tab, idx) {
        tab.addEventListener("keydown", function (e) {
          var nextIdx = -1;
          if (e.key === "ArrowRight") nextIdx = (idx + 1) % tabs.length;
          else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + tabs.length) % tabs.length;
          else if (e.key === "Home") nextIdx = 0;
          else if (e.key === "End") nextIdx = tabs.length - 1;
          if (nextIdx >= 0) {
            e.preventDefault();
            onSelect(nextIdx);
            tabs[nextIdx].focus();
          }
        });
      })(tabs[i], i);
    }
  }

  function initStageTabs() {
    var tabs = document.querySelectorAll(".stage-tab");
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].addEventListener("click", function () {
        var idx = parseInt(this.getAttribute("data-demo-idx"), 10) || 0;
        applyDemo(idx);
      });
    }
    wireTablistKeyboard(tabs, applyDemo);
  }

  function applyScenario(idx) {
    var tabs = document.querySelectorAll(".scenario-tab");
    var out = document.getElementById("scenario-prompt-text");
    var panel = document.getElementById("scenario-panel");
    currentScenario = idx;
    for (var j = 0; j < tabs.length; j++) {
      var active = j === idx;
      tabs[j].classList.toggle("is-active", active);
      tabs[j].setAttribute("aria-selected", active ? "true" : "false");
      tabs[j].setAttribute("tabindex", active ? "0" : "-1");
    }
    if (panel && tabs[idx]) panel.setAttribute("aria-labelledby", tabs[idx].id);
    if (out) out.textContent = SCENARIOS[currentLang][idx] || SCENARIOS[currentLang][0];
  }

  function initScenarioTabs() {
    var tabs = document.querySelectorAll(".scenario-tab");
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].addEventListener("click", function () {
        var idx = parseInt(this.getAttribute("data-scenario"), 10) || 0;
        applyScenario(idx);
      });
    }
    wireTablistKeyboard(tabs, applyScenario);
  }

  function detectDefaultLang() {
    try {
      var langs = (navigator.languages && navigator.languages.length) ? navigator.languages : [navigator.language || ""];
      for (var i = 0; i < langs.length; i++) {
        var code = String(langs[i] || "").toLowerCase();
        if (code === "zh" || code.indexOf("zh-") === 0 || code.indexOf("zh_") === 0) return "zh";
        if (code) break;
      }
    } catch (_) {}
    try {
      var tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
      if (tz === "Asia/Shanghai" || tz === "Asia/Hong_Kong" || tz === "Asia/Taipei" || tz === "Asia/Macau" || tz === "Asia/Chongqing") {
        return "zh";
      }
    } catch (_) {}
    return "en";
  }

  function initLang() {
    var params = new URLSearchParams(window.location.search);
    var qLang = params.get("lang");
    var saved = null;
    try {
      saved = localStorage.getItem(STORAGE_KEY);
    } catch (_) {}
    var initial = (qLang === "en" || qLang === "zh") ? qLang : ((saved === "en" || saved === "zh") ? saved : detectDefaultLang());
    applyLang(initial);

    var btns = document.querySelectorAll(".lang-option");
    for (var i = 0; i < btns.length; i++) {
      btns[i].addEventListener("click", function () {
        applyLang(this.getAttribute("data-lang"));
      });
    }
  }

  function announceLive(msg) {
    var live = document.getElementById("a11y-live");
    if (!live) return;
    live.textContent = "";
    setTimeout(function () { live.textContent = msg; }, 10);
  }

  function copyText(text, onDone) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { onDone(true); }, function () {
        fallbackCopy(text, onDone);
      });
    } else {
      fallbackCopy(text, onDone);
    }
  }

  function fallbackCopy(text, onDone) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.className = "sr-only";
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try {
      ok = !!document.execCommand("copy");
    } catch (_) {}
    document.body.removeChild(ta);
    onDone(ok);
  }

  function initCopyButtons() {
    var buttons = document.querySelectorAll("[data-copy-target]");
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].addEventListener("click", function () {
        var btn = this;
        var target = document.getElementById(btn.getAttribute("data-copy-target"));
        if (!target) return;
        var key = btn.getAttribute("data-i18n") || "btn_copy";
        copyText(target.textContent, function (ok) {
          var label = ok ? COPY[currentLang].copied : COPY[currentLang].copy_failed;
          btn.textContent = label;
          announceLive(label);
          if (btn._copyTimer) clearTimeout(btn._copyTimer);
          btn._copyTimer = setTimeout(function () {
            btn.textContent = COPY[currentLang][key] || COPY[currentLang].btn_copy;
            btn._copyTimer = null;
          }, 1600);
        });
      });
    }
  }

  var TOUR_STEPS = [
    {
      demoIdx: 0,
      action: "layout",
      zh: "点闪烁光点标出的「对照」按钮，可在行内标改、左右分栏和上下对照三种版式间切换。现在已为你打开左右分栏。",
      en: "Click the pulsing \"Compare\" button to switch between inline, side-by-side, and stacked views. Side-by-side is open now."
    },
    {
      demoIdx: 0,
      action: "accept",
      zh: "点这条旁注里的「✓ 接受」，正文里对应的高亮和这张卡片会一起变浅灰，方便你只盯住还没审的改动。",
      en: "Click \"✓ Approve\" on this margin note. Both the text highlight and the card fade to light gray so unreviewed edits stand out."
    },
    {
      demoIdx: 2,
      action: "jump",
      zh: "这篇论文有段落被整段挪动。点旁注里的跳转按钮，可直接跳到新位置核对原文，看完还能一键回到原处。",
      en: "A passage in this paper was moved to another section. Click the jump button to check the new spot, then return in one click."
    },
    {
      demoIdx: 1,
      action: "table",
      zh: "Word 文档里的标题、列表和数据表格都会保留原样并在网页里直接对照，不用在 Word 和浏览器之间来回切换。",
      en: "Headings, lists, and data tables from Word stay intact for side-by-side comparison, so you do not have to switch back and forth."
    },
    {
      demoIdx: 0,
      action: "handoff",
      zh: "所有意见都会自动暂存。审完直接点顶栏「AI 交接指令」，复制已内置全部修改清单的指令发给 AI，就能让它保留已接受段落不动、只按意见续改。",
      en: "All notes save automatically as you work. Click \"AI Handoff\" in the top bar to copy a self-contained prompt with your full revise list and paste it back into your AI chat."
    }
  ];

  var tourStep = -1;
  var pendingTourAction = null;

  function sendTourAction(action, stepIdx) {
    var frame = document.getElementById("live-demo-frame");
    if (!frame || !frame.contentWindow) return;
    var payload = { type: "ai-doc-diff-tour", step: action, lang: currentLang };
    if (typeof stepIdx === "number" && TOUR_STEPS[stepIdx]) {
      var st = TOUR_STEPS[stepIdx];
      var dict = COPY[currentLang] || COPY.zh;
      payload.stepNum = stepIdx + 1;
      payload.total = TOUR_STEPS.length;
      payload.title = dict["tour_pill_" + stepIdx] || "";
      payload.body = currentLang === "en" ? st.en : st.zh;
      payload.prevLabel = dict.tour_prev;
      payload.nextLabel = stepIdx >= TOUR_STEPS.length - 1 ? dict.tour_done : dict.tour_next;
      payload.isFirst = stepIdx <= 0;
      payload.isLast = stepIdx >= TOUR_STEPS.length - 1;
    }
    try {
      // Demo iframe uses opaque-origin sandbox (no allow-same-origin), so "*" is required here; incoming replies verify ev.source === liveFrame.contentWindow.
      frame.contentWindow.postMessage(payload, "*");
    } catch (_) {}
  }

  function renderTourBar() {
    var pills = document.querySelectorAll(".tour-step-pill");
    for (var i = 0; i < pills.length; i++) {
      var pIdx = parseInt(pills[i].getAttribute("data-tour-step"), 10);
      pills[i].classList.toggle("is-active", pIdx === tourStep);
    }
    if (tourStep >= 0 && TOUR_STEPS[tourStep] && !pendingTourAction) {
      sendTourAction(TOUR_STEPS[tourStep].action, tourStep);
    }
  }

  function goTourStep(stepIdx) {
    if (stepIdx < 0 || stepIdx >= TOUR_STEPS.length) {
      resetTour();
      return;
    }
    tourStep = stepIdx;
    var item = TOUR_STEPS[tourStep];
    var frame = document.getElementById("live-demo-frame");
    var targetEmbedSrc = DEMOS[item.demoIdx].src + "?embed=1&v=20261227a";
    var needReload = frame && frame.getAttribute("src") !== targetEmbedSrc;
    if (needReload) {
      pendingTourAction = { action: item.action, idx: tourStep };
      applyDemo(item.demoIdx);
    } else {
      pendingTourAction = null;
      sendTourAction(item.action, tourStep);
    }
    var pills = document.querySelectorAll(".tour-step-pill");
    for (var i = 0; i < pills.length; i++) {
      var pIdx = parseInt(pills[i].getAttribute("data-tour-step"), 10);
      pills[i].classList.toggle("is-active", pIdx === tourStep);
    }
  }

  function resetTour() {
    tourStep = -1;
    pendingTourAction = null;
    sendTourAction("clear");
    var pills = document.querySelectorAll(".tour-step-pill");
    for (var i = 0; i < pills.length; i++) {
      pills[i].classList.remove("is-active");
    }
  }

  function initDemoJumpLinks() {
    function flushPendingTour() {
      if (!pendingTourAction) return;
      var p = pendingTourAction;
      pendingTourAction = null;
      setTimeout(function () { sendTourAction(p.action, p.idx); }, 180);
    }
    var frame = document.getElementById("live-demo-frame");
    if (frame) {
      frame.addEventListener("load", flushPendingTour);
    }
    window.addEventListener("message", function (ev) {
      var liveFrame = document.getElementById("live-demo-frame");
      if (!liveFrame || ev.source !== liveFrame.contentWindow) return;
      var d = ev && ev.data;
      if (!d) return;
      if (d.type === "ai-doc-diff-demo-ready") {
        flushPendingTour();
      } else if (d.type === "ai-doc-diff-tour-dismiss") {
        resetTour();
      } else if (d.type === "ai-doc-diff-tour-nav") {
        if (d.dir === "prev") goTourStep(tourStep - 1);
        else if (d.dir === "next") goTourStep(tourStep + 1);
        else resetTour();
      }
    });

    var pills = document.querySelectorAll(".tour-step-pill");
    for (var i = 0; i < pills.length; i++) {
      pills[i].addEventListener("click", function () {
        var stepIdx = parseInt(this.getAttribute("data-tour-step"), 10) || 0;
        goTourStep(stepIdx);
      });
    }
    renderTourBar();
  }

  initHeaderScroll();
  initMobileNav();
  initStageTabs();
  initScenarioTabs();
  initLang();
  function initShareButtons() {
    var shareBtns = document.querySelectorAll("[data-open-share]");
    var feedbackEl = document.getElementById("share-feedback");
    for (var i = 0; i < shareBtns.length; i++) {
      shareBtns[i].addEventListener("click", function () {
        var btn = this;
        var dict = COPY[currentLang] || COPY.zh;
        copyText(dict.share_text, function (ok) {
          var statusMsg = ok ? dict.share_copied : dict.share_failed;
          if (feedbackEl) feedbackEl.textContent = statusMsg;
          announceLive(statusMsg);
          if (ok) {
            var key = btn.getAttribute("data-i18n") || "nav_share";
            btn.textContent = dict.copied;
            if (btn._shareTimer) clearTimeout(btn._shareTimer);
            btn._shareTimer = setTimeout(function () {
              btn.textContent = (COPY[currentLang] && COPY[currentLang][key]) || dict.nav_share;
              btn._shareTimer = null;
            }, 1600);
          }
        });
      });
    }
  }

  initCopyButtons();
  initShareButtons();
  initDemoJumpLinks();
})();
