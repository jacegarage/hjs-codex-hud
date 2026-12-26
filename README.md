# HJS Agent HUD

**在终端里查看 Claude Code、Codex CLI 和 Antigravity CLI 的任务状态、上下文和用量。**

三个安装包共用布局、主题和进度条。自动分屏入口优先使用支持完整 Kitty 键盘协议的 tmux，不可用时直接使用 Agent 内嵌状态栏。默认主题 **E4b** 用青色显示上下文、橙色显示额度和内存。每个安装包自带所需的代码，可以单独安装。

[Antigravity CLI](#antigravity-cli) · [Codex 插件](#codex-插件) · [终端安装](#homebrew) · [启动方式对照](#启动方式对照) · [主题预览](#主题预览) · [致谢](#致谢) · [版本下载](https://github.com/jacegarage/hjs-agent-hud/releases)

![E4e 开发中，两项修改和一项新增尚未提交，集成另有一笔待交付](docs/e4e.png)

*E4e · 开发中。三张图均来自离线交互页，使用虚构数据。*

## 主题预览

| B2e · 橙柚薄荷 · 已交回 | D3e · Nord 橙 · 已交付 |
| --- | --- |
| ![任务已回收，集成有两笔待交付](docs/b2e.png) | ![任务已回收，集成和主线指向同一提交](docs/d3e.png) |

[打开交互预览](https://jacegarage.github.io/hjs-agent-hud/) · [单文件 HTML](https://raw.githubusercontent.com/jacegarage/hjs-agent-hud/jace/main/docs/index.html)

预览页默认使用方点（e），可切换刚创建、开发中、提交后继续修改、已交回、已交回后集成有新提交、已交付、冲突与分叉、集成有新提交、未绑定任务，以及单分支视图的日常目录和独立目录，共 11 种场景。可以切换 20 套配色、5 种进度条、深浅底色和会话状态，再下载或复制 `theme.json` 应用到终端。也可以下载 HTML，用浏览器离线打开。

## 单分支视图与三分支视图

首次使用默认显示**单分支视图**。例如 `git:(fix/search !2)` 表示当前分支有两项一般变更。检测到会话在关联 worktree 工作时，旁边会出现 **独立目录 (worktree)**。你可以在这里修改文件，日常目录有自己的工作文件和暂存区。会话绑定、宿主提供的工作目录线索或当前路径必须能对应 Git 登记的目录。仅发现其他 worktree 不会切换显示。没有分支时，关联目录可显示 `@短提交号`。

视图按显示的分支位置计数。worktree 是工作目录，不单独计作分支。单分支只看当前分支。双分支通常指当前分支与一个目标的比较，HUD 暂无独立双分支视图。三分支保留开发、集成、主线三个位置，开发行可以暂时未绑定。

日常开发建议用 `@` 跟随会话，只需指定集成和主线。固定三个名称适合长期观察三条已知分支。即使当前工作目录切换到别处，固定的第一行也不会跟随切换。两种模式都按填写顺序解释提交差距。

若团队按开发、集成、主线的顺序合入，启用**三分支视图**。下表每行是独立的配置示例，在目标仓库选一条执行即可。同仓库的各个 worktree 共享配置。配置只影响显示，不会建分支、切换目录或执行合并。

| 目的 | 命令 |
| --- | --- |
| 只显示当前分支 | `git config --local hjs.hudView single` |
| 自动寻找唯一的集成与主线组合 | `git config --local hjs.hudView auto` |
| 跟随当前会话的独立 worktree，自定后两行 | `git config --local hjs.hudView "@ team/integration team/master"` |
| 固定观察三个本地分支 | `git config --local hjs.hudView "team/feat team/integration team/version"` |

自动匹配只看本地分支。集成取 dev 或 develop，主线取 main 或 master，两者须共享相同前缀，也可都不带前缀。有多组或没有匹配时保留单分支视图并提示原因。固定三行按填写顺序比较，分支名填完整短名，不写通配符。第一行固定时，仅凭分支存在无法证明会话在该目录工作。

`hjs.hudView` 优先于 `hjs.hudPrefix`。清除前者可运行 `git config --local --unset hjs.hudView`。采用个人前缀及主线镜像的仓库可设置 `git config --local hjs.hudPrefix jace`，对应 jace/dev 和 jace/main。两个配置都没设置时恢复单分支。Git 状态约缓存 3 秒，分屏高度在启动时分配。网页切换场景只演示效果，下载主题不会改变 Git 配置。

### 如何读三分支

先看第一行还有哪些文件没提交，再看底行有多少提交尚未交回或交付。图中的 `M2 A1` 表示两项修改、一项新增。它们都还在工作目录里。底行的 `↑1 待交付` 指集成分支已有一笔提交尚未进入主线，和前三项文件变化分开算。

先体验可用 `cxhud preview --plain` 或 `aghud preview --plain`，示例不会读取你的仓库。

**先确认改动写在哪里。** 底行出现“独立 worktree”，说明 HUD 找到了本仓库登记的独立工作目录。它和日常目录分别保存工作文件与暂存区，共享提交和分支引用。在日常目录切换分支不会得到这个标记。回收后，底行首位改为“worktree 已回收”。这条提示来自本会话的回执，说明曾经使用过独立目录。右边的“✓ 已交回”另行检查集成分支是否包含该提交。没有有效回执时不推断开发位置。

### 每行随进度变化

| 阶段 | 第一行示例 | 怎样读 |
| --- | --- | --- |
| 刚从集成分支创建 | 开发 · 已就绪 · 基于 jace/dev · 643d5c28 | 两行指向同一提交，标题只在集成行展示。 |
| 开始修改 | 开发 · 开发中 · M2 A1 · search.mjs、layout.mjs 等 3 项 | 有文件变化，底行“无新提交”表示还没有独立提交。 |
| 提交后继续修改 | 开发 · 开发中 M2 · 12:18 a31bcf92 fix(search): 修复搜索框焦点丢失 | 两项修改尚未提交，右侧仍可核对最近提交。 |
| 发生文件冲突 | 开发 · ! 冲突 1 · search.mjs | 优先看冲突路径，解决后再检查其他变化。 |
| 交回并回收 | 开发 · 已回收 · 12:18 a31bcf92 … | 本会话最近回收的工作树。底行单独核验集成分支是否包含该提交。 |
| 没有会话记录 | 开发 · — · 未绑定 | 不猜测其他会话正在使用的工作树，省略交回关系。 |

**开发**隔离本次修改，**集成**汇合已验收的任务并提供下次开工基线，**主线**保留验收后的结果。状态栏里的 `—` 表示没有目录检出该分支，仍然可以有待交付提交。`无改动` 表示已检查对应目录。看到“本地无此分支”请核对分支名，看到“目录不可访问”请核对路径和访问权限。时间为本地提交时间，八位短号用于核对。提交标题保留类型、范围和标点，省略号表示宽度不足，不展开多行正文。

### 分清文件和提交

| 位置 | 标记 | 含义 |
| --- | --- | --- |
| 工作目录 | `M` 修改、`A` 新增、`D` 删除、`R` 重命名、`C` 复制、`T` 类型变化、`??` 未跟踪 | 数字按 Git 返回的路径条目汇总。重命名只计一次，同一路径暂存后再修改也只计一次。 |
| 开发 → 集成 | `↑2 待交回`、`↓1 落后` | 从左边看右边。↑ 计左侧独有提交，↓ 计右侧独有提交。 |
| 集成 → 主线 | `↑1 待交付`、`↑2 ↓1 分叉` | 分叉表示双方都有独立提交，不等于文件冲突。 |
| 交回后集成继续推进 | `✓ 已交回 · 集成新增 1` | 集成已包含任务提交，还多一笔。数字是集成独有的提交数，包含自动快照或其他任务，和待交付数分开计算。 |
| 交回与同步 | `✓ 已交回`、`= 同步` | 前者表示集成包含回收记录中的提交，后者表示两端指向同一提交。 |
| 远端缓存 | 与主线一致、与主线不同、两条远端记录不同 | 比较本机 origin 下的同名主线记录。个人前缀模式还检查 origin/main 镜像。HUD 不联网，缓存相同不能证明远端当前状态。 |

箭头遵循 [VS Code 的状态栏习惯](https://code.visualstudio.com/docs/sourcecontrol/repos-remotes)，这里比较箭头两端明确写出的分支。[Git 文件状态](https://git-scm.com/docs/git-status)中的 `AA`、`DD` 也属于未合并状态，统一标为“! 冲突”。符号和文字在无彩色终端也能读懂。

## Codex 能看到什么

- **当前会话**：模型和推理强度、项目、Git 分支与改动数量、标题、审批、沙箱及套餐。
- **用量**：上下文、5 小时和周额度、刷新时间、缓存命中、内存、输入和输出 Token。
- **时间**：开始和额度重置时刻采用北京时间，如 `2026-01-07 12:01:00 CST (UTC+8)`。经过时长仍以相对时间显示。
- **活动**：工具调用、待办、指令文件与配置计数、开始时间和上次回复。只在会话提供相应数据时显示。

标题可以随窗格宽度折行。文字模式保留状态、百分比和字符进度条。

## 数据与渲染

三个宿主共用三层接口。以切换工作树为例，Git 数据源负责找目录和查询状态，ViewModel 负责决定何时重查，布局读取工作区状态、提交摘要和分支关系。

1. **适配与取数**。Codex 读取会话日志或 MCP 状态快照，Antigravity 读取 statusLine 输入。适配器只输出选定的字段。公共 Git 和内存数据源在 `src/host.mjs`。
2. **统一数据**。`src/view-model.mjs` 用 JSDoc 定义 `AdapterSnapshot` 和 `HudViewModel`。`createHudReader` 合并数据，`toViewModel` 计算总量、缓存命中率和任务进度。六组字段分别为 agent、session、workspace、usage、system、activity。缺失指标不显示，真实的零值保留。
3. **显示**。`src/layout.mjs` 从同一个 ViewModel 生成普通布局和三行紧凑布局。终端使用 `render.mjs`，Codex 内嵌将共享布局转换为官方组件。

刷新由宿主驱动。常驻读取器对 Git、内存、会话标题、项目配置分别缓存 3 秒、1.5 秒、5 秒和 60 秒。会话或目录变化会使旧缓存失效。单次执行的状态行命令在本次调用中读取数据，不写磁盘缓存。某个数据源失败时隐藏对应字段，其余指标继续显示。没有新增运行依赖。

## Git 工作树

启用方式见[单分支视图与三分支视图](#单分支视图与三分支视图)。未固定开发分支时，第一行按本会话的工作树绑定。回收后读取 `hjs-hud-last-<会话摘要>` 中的 branch 和 head，并核验提交是否已进入集成分支。回执不包含回收时间。


分屏和内嵌都从同一份 Git 状态读取分支与文件计数。直接在工作树内启动，或宿主把当前目录切换到同仓库的工作树时，HUD 自动跟随。Codex 分屏还会读取结构化工具工作目录。仅在子进程里执行一次 cd，宿主可能仍报告启动目录。

安装 HUD 即可根据路径识别独立目录，并可使用绑定命令。安装本身不会给 Git 添加自动绑定钩子。只有建树工具主动传递会话标识并写入绑定记录，或在对应会话中运行绑定命令，才有显式绑定。回收后显示“worktree 已回收”还需要建树工具提供可核验的回收记录，单独执行 Git 的移除命令不会生成这份记录。

当宿主固定在原目录时，在当前会话的独立 worktree 内执行一次 `cxhud bind` 或 `aghud bind`。自动建树工具也可在建树后调用。Codex 使用 CODEX_THREAD_ID，Antigravity 使用 HJS_HUD_SESSION 或终端提供的 CMUX_SURFACE_ID、GHOSTTY_SURFACE_ID、TERM_SESSION_ID。内嵌模式没有终端标识时，可在启动前设置独有的 HJS_HUD_SESSION，确保子命令继承。每个会话在同一仓库只绑定一棵活动工作树。

绑定仅在工作树专属 Git 目录创建以标识摘要命名的空文件。HUD 只接受同仓库仍登记的工作树。匹配不唯一时依据宿主目录，无法确定时沿用启动目录。回收工作树会一并移除标记，下次刷新恢复原目录当时检出的分支和改动数。

## 安装

在 cmux 与 Warp 中使用 Codex 或 Antigravity 专用 tmux 分屏时，标签和侧栏会跟随会话改名。切换到 HUD 窗格时仍显示会话标题。升级后重新打开分屏生效，无需重装 tmux。

下方 0.9.0 的安装命令适用于对应标签发布后。已发布的版本见 [GitHub Releases](https://github.com/jacegarage/hjs-agent-hud/releases)。项目未申请 npm 注册表发布权限。请使用完整下载地址或本地 tgz 路径，不能直接按包名安装。macOS 需要 Node.js 22 或以上，以及对应的 CLI。

| 从同一 Release 选择 | 安装后默认使用 | 选择独立窗格 |
|---|---|---|
| `hjs-claude-hud-0.9.0.tgz` | `cchud install` 后启动 Claude Code | `ccx` 或 `cchud pane` |
| `hjs-codex-hud-0.9.0.tgz` | `cxhud inline` | `cxhud` 或 `cxhud pane` |
| `hjs-antigravity-hud-0.9.0.tgz` | `aghud inline` 或运行一次 `aghud install` 后启动 `agy` | `aghud` 或 `aghud pane` |

以下两份可选附件专用于缺少完整 Kitty 键盘协议的 tmux，选择与你的 Mac 架构一致的一个即可。它们不是 HUD 安装包，由 `cchud tmux install --binary`、`cxhud tmux install --binary` 或 `aghud tmux install --binary` 自动选择并验证 SHA-256。

| 可选分屏组件 | 适用场景 |
|---|---|
| `hjs-tmux-kitty-macos-arm64-f97f6524.tar.gz` | Apple 芯片 Mac，建议 macOS 15+。 |
| `hjs-tmux-kitty-macos-x86_64-f97f6524.tar.gz` | Intel Mac，建议 macOS 15+。 |
| `SHA256SUMS.txt` | 校验三个 HUD 包和两个 tmux 候选附件。 |

任选一个入口安装，三个包也可同时使用。

```sh
# Claude Code
npm install -g https://github.com/jacegarage/hjs-agent-hud/releases/download/v0.9.0-jace/hjs-claude-hud-0.9.0.tgz
cchud preview --plain

# Codex
npm install -g https://github.com/jacegarage/hjs-agent-hud/releases/download/v0.9.0-jace/hjs-codex-hud-0.9.0.tgz
cxhud inline

# Antigravity
npm install -g https://github.com/jacegarage/hjs-agent-hud/releases/download/v0.9.0-jace/hjs-antigravity-hud-0.9.0.tgz
aghud install
agy
```

也可以先下载所需文件，用同一 Release 的 [SHA256SUMS.txt](https://github.com/jacegarage/hjs-agent-hud/releases/download/v0.9.0-jace/SHA256SUMS.txt) 核对摘要，再执行 `npm install -g ./包文件名.tgz`。三包可并存、分别升级或卸载。安装包不自动改写宿主配置。内嵌使用共享主题，独立窗格默认继承。运行 `aghud theme --pane set B4b dark` 或 `cxhud theme --pane set B4b dark` 可单独设置两端共用的窗格主题，保存在主题目录的 pane.json。显式指定 HJS_AGENT_HUD_THEME 时该路径优先。

### Antigravity CLI

`aghud preview` 预览示例。`aghud install` 只为当前用户设置 `~/.gemini/antigravity-cli/settings.json` 的 statusLine。已有其他配置时保留并提示。先用 `aghud uninstall` 撤销本工具写入的状态栏，再执行 `npm uninstall -g hjs-antigravity-hud`。更换 Node 安装位置前也先撤销再安装。

[statusLine](https://antigravity.google/docs/cli/statusline/) 以标准输入传 JSON。在 Ghostty 上使用实测可用的内嵌像素条，其他终端默认彩色字符。像素传输超出官方明确描述的 ANSI 能力，如遇错位或残影，使用 `HJS_AGENT_HUD_GRAPHICS=0 agy` 切换为字符点阵。独立窗格模式使用单次 --settings 及私有 Unix socket 传递筛选后的显示数据，退出后移除。两种模式均不读取 Antigravity 会话库。指标随宿主返回而变化。仅支持 CLI。

### Codex CLI

### Claude Code

直接运行 `ccx` 打开下方独立窗格，`ccx --resume` 可恢复会话。它和 `cchud pane` 使用同一入口。普通 `claude` 保留原配置。分屏通过[本次启动的设置](https://code.claude.com/docs/en/cli-reference)转发状态，无需全局安装状态栏。已开启 HJS 扩展时继续使用专属统计。自带 `--settings` 或非交互 `-p` 时请直接运行 `claude`。

独立窗格为活动信息留出固定区域，工具增减时上方对话区高度保持不变。宽屏常规 8 行，三分支 12 行，窄屏分别为 12 和 17 行，tmux 下最多约占一半。超出高度会提示隐藏行数。分屏失败回到内嵌。若手动关闭下窗格，下一次上报时在上方显示内嵌，退出 Claude 后自动回收本次面板。运行 `cchud doctor` 检查分屏条件。

内嵌也支持 [refreshInterval](https://code.claude.com/docs/en/statusline)。独立窗格复用最近一次上报，在本机分别约每 3 秒检查 Git、每 1.5 秒更新内存。面板刷新不会反复启动统计插件，也不会自行查询服务端费用和额度。

运行 `cchud preview --plain` 预览。安装本地包后运行 `cchud install`。已有状态栏时，只有显式传入 `--replace` 才会把旧设置保存为 Claude 配置目录下的 `cchud.previous.json` 并切换。卸载安装包前先运行 `cchud uninstall` 恢复。独立版读取宿主状态和当前会话日志末尾最多 512 KiB，工具统计只代表这段日志。

保留 [Claude HUD](https://github.com/jarrodwatts/claude-hud) 的用户可运行 `cchud install --replace --extras`。仅在你信任已安装的 `plugins/claude-hud/statusline.mjs` 时启用。它会接收原生状态数据，沿用该插件的费用、缓存、活动、模型额度与配置统计。HJS 提供共同布局和 Git 信息。安装会创建专用覆盖文件 `claude-hud.json`，已有同名文件时停止，卸载时只移除未改动的覆盖文件。扩展超时或缺失会提示并显示基础状态。字段见 [Claude Code 状态栏协议](https://code.claude.com/docs/en/statusline)。

### Codex 内嵌行数

在 0.180.0 的终端中输入八行，实际显示三行。启动时按终端宽度安排分支关系、模型状态和额度，有余量时补上提交短号。需要逐行比较时间、短号和说明时使用 `cxhud pane`。开发和集成相同时显示“基于 短号（集成分支）”，窄屏优先保留短号。

在 Codex CLI 0.177.3 验证了实验性 [自定义状态栏协议](https://github.com/openai/codex/tree/rust-v0.177.3/codex-rs/skills/src/assets/samples/create-statusline)。`cxhud inline` 仅为本次启动启用 tui_extensions_statusline 和本地 stdio MCP 提供方，按当前线程的状态快照渲染三行彩色字符。视终端宽度和可用字段省略次要信息。无需修改全局 config.toml。若当前版本不支持该特性，使用 `cxhud pane`。独立窗格通过本机日志显示更多指标和图形。Codex 插件继续使用窗格模式。

### Codex 插件

如果已安装 Node.js 22 或更新版本，可以用 Codex 安装本项目的插件，程序随插件一起安装，入口在插件目录的 `bin/cxhud.mjs`。

```sh
codex plugin marketplace add jacegarage/hjs-agent-hud
codex plugin add hjs-agent-hud@jacegarage
```

安装完成后，按下面的 [Codex 插件入口](#codex-插件入口) 启动。插件内置 Skill，可以直接说「检查 HJS HUD」「列出 HUD 主题」或「把 HJS HUD 改成浅色橙柚薄荷」。

[Codex 插件](https://developers.openai.com/plugins/build/plugins) · [会话钩子](https://learn.chatgpt.com/docs/hooks)

### Homebrew

```sh
brew install jacegarage/tap/hjs-codex-hud
```

Homebrew 会自动添加该配方源，并安装 Node.js。更新时运行 `brew update && brew upgrade jacegarage/tap/hjs-codex-hud`。从 0.3.0 开始，使用 `cxhud` 启动和配置。

如果已有同名命令，用 `type -a cxhud` 查看它来自哪里。遇到 Homebrew 链接冲突，可以跳过公共链接，再用安装目录里的程序。

```sh
brew install --skip-link jacegarage/tap/hjs-codex-hud
"$(brew --prefix jacegarage/tap/hjs-codex-hud)/bin/cxhud" theme list
```

如果 Homebrew 已经装好了包并报告链接冲突，可以直接执行第二条。把 `theme list` 换成想运行的子命令即可。

## 启动方式对照

下表仅比较 Codex 独立窗格的启动方式。

| 项目 | Homebrew 终端入口 | Codex 插件入口 |
| --- | --- | --- |
| 装完后得到什么 | Shell 中可运行的 `cxhud` 命令，Homebrew 会安装 Node.js | Codex 中的 HJS HUD Skill、会话钩子和随包程序，需要已有 Node.js 22+ |
| 启用方式 | 旧版 0.3.2 用 `cxhud`，新版独立模式用 `cxhud pane` | 打开 `codex --no-daemon`，在 `/hooks` 审查并信任两个 HUD 钩子，然后开始或恢复会话 |
| 何时连接 HUD | 启动器打开窗口或登记会话。Codex 会话日志就绪后开始显示实时数据 | 由 `SessionStart` 绑定当前会话。新会话通常在首次交互时连接 |
| 自动分屏 | 使用已有 tmux 或创建专用 tmux，失败时内嵌 | 已信任的会话钩子在 cmux 或现有 tmux 内分屏 |
| 普通终端如何显示 | 另开一个 shell，在同一目录运行 `cxhud watch` | 让 Codex 给出插件内的 `watch` 命令，在第二个 shell 的同一目录运行 |
| 怎么换主题 | 用 `cxhud theme list` 查编号，再运行 `cxhud theme set B2b light` | 对 Codex 说「把 HJS HUD 改成浅色橙柚薄荷」，Skill 调用插件自带的主题命令 |
| 退出后 | 启动器收回本次 HUD 窗格，独立 `watch` 随会话结束 | `SessionEnd` 回收对应 HUD，独立 `watch` 随会话结束 |

两条路径共用 [HUD 主题配置](#主题)。两种都安装时，每个会话选一个启动入口即可。`cxhud` 启动 Codex 时由启动器接管 HUD，插件会话钩子会跳过该会话，避免重复分屏。直接安装 GitHub 的发行包也走 Homebrew 一栏的终端启动方式。

### Homebrew 终端入口

1. 运行 `cxhud doctor` 检查环境。可用 `cxhud preview --plain` 看示例。
2. 在项目目录运行 `cxhud pane`，恢复上次会话可用 `cxhud pane resume --last`。旧版 0.3.2 请省略 pane。在会话日志产生前先显示本机信息和配置预览，当前会话用量待日志就绪后显示。
3. 自动分屏优先使用具备完整 Kitty 键盘协议支持的私有 tmux，自动设置下方 HUD 高度（Codex 和 Antigravity 常规宽屏 12 行、窄屏 16 行，Claude 高度见上文），退出后回收。已在 tmux 中时，使用对应已有会话连接，避免嵌套。专用 tmux 不可用时直接使用内嵌状态栏。Warp 的原生自动布局仍只支持等分，故不可自动缩成小 HUD；用户可手动创建原生分屏并调整高度。内嵌模式显式入口为 `cxhud inline` 或 `aghud inline`。
   HUD 自动创建的专用 tmux 禁用所有 tmux 键盘快捷键，保留鼠标选择和复制。Agent 窗格可以滚动，HUD 窗格不响应滚轮。单按 Control+B 即可向左移动一格。已有的个人 tmux 保留原来的前缀和快捷键。升级后重新打开 HUD 分屏即可生效。
4. 新电脑若安装的 tmux 不支持完整 Kitty 键盘协议，会自动回退，避免按键丢失。需要 tmux 分屏时，可使用下面的安装入口。只修改 HUD 自身的二进制选择，不覆盖系统 tmux：

```sh
cxhud tmux status
cxhud tmux install --binary  # 自动选择架构、下载和校验
cxhud tmux install --source  # 可选，按固定上游源码构建
```

`tmux install` / `tmux install --source` 优先采用支持协议的系统 tmux，否则从 [tmux 上游正在评审的 PR #5615](https://github.com/tmux/tmux/pull/5615) 固定提交构建私有版本。需要 Xcode Command Line Tools 和 Homebrew；若缺少依赖，先执行 `brew install autoconf automake pkgconf libevent ncurses utf8proc jemalloc`。源码构建需要网络与编译工具；不在普通启动或安装 HUD 包的过程中执行下载。`aghud tmux` 使用同样入口和配置。待 tmux 官方版本提供相同协议支持后，可执行 `cxhud tmux reset` 恢复系统二进制，再用 `cxhud tmux status` 核验。若现有会话仍在未修复的外部 tmux 内，HUD 无法改变该父服务器的键盘协议。

运行 `cxhud doctor` 或 `aghud doctor` 查看分屏策略。默认 `tmux`，如需在 tmux 失败后尝试 cmux 原生分屏，请设置 `HJS_HUD_PANE_BACKEND=auto`。也可设置 `HJS_HUD_PANE_BACKEND=native`（原生分屏优先）或 `HJS_HUD_PANE_BACKEND=inline`（内嵌状态栏）。需要手动使用 Warp 原生分屏时，上方运行 `HJS_AGENT_HUD_NO_SPLIT=1 cxhud pane`，在下方同目录运行 `cxhud watch`，再拖动 Warp 分隔线调整高度。

### Codex 插件入口

1. 在项目目录运行 `codex --no-daemon`。用 `/hooks` 审查并信任 HJS Agent HUD 的 `SessionStart` 和 `SessionEnd`。
2. 开始或恢复会话。新会话可先发一句「检查 HJS HUD」。恢复上次会话时可用 `codex --no-daemon resume --last`。
3. cmux 或现有 tmux 会自动打开 HUD。普通终端可在 Codex 里说「给我这个项目的 HJS HUD 手动连接命令」，把 Codex 给出的 `node "<插件目录>/bin/cxhud.mjs" watch` 命令放到同一项目目录下的第二个 shell 执行。安装时也可以加 `--json`，用输出中的 `installedPath` 找到插件目录。

插件自动显示需要 `codex --no-daemon`，这样会话钩子可以关联启动它的终端。两条路径在同一目录有多个会话时，`watch` 会提示可选进程号，在命令末尾加对应 PID 即可。macOS 自带 Terminal 建议用新标签页或新窗口来获得独立 shell。

| 终端 | HUD 启动方式 | 显示方式 |
|---|---|---|
| cmux | 默认使用 tmux，原生分屏可选 | E4b 渐变与绘制进度条 |
| 已有 tmux | 自动打开下方窗格 | 文字与字符进度条 |
| Warp、iTerm2、Ghostty、macOS Terminal 等 | 完整 Kitty tmux 优先；不可用时内嵌，插件可手动连接 | 文字与字符进度条 |

独立窗格能力依赖终端或 tmux 的控制接口。临时 tmux 不使用个人配置。若需测试支持新协议的独立 tmux，可在 `~/.config/hjs-agent-hud/tmux.json`（尊重 `XDG_CONFIG_HOME`）中写入 `{"binary":"/absolute/path/to/tmux"}`。仅 HUD 自动创建的私有服务器使用该可执行文件；既有 tmux 服务器和 cmux 原生分屏保持各自的入口。`cxhud doctor` 会列出 HUD 私有服务器采用的二进制。删除该配置即可恢复从 PATH 查找 tmux。无效路径明确报错，避免静默回退到不支持所需协议的版本。`aghud pane` 使用相同分屏机制。各终端的图形支持随版本而异，渐变在 Ghostty 图形模式开启。用终端入口运行 `cxhud preview --visual` 可以预览效果，按 Ctrl+C 返回。

## 主题

自定义颜色放在 `~/.config/hjs-agent-hud/theme.json`，也可以用 `HJS_AGENT_HUD_THEME` 指定文件。省略的字段沿用 [E4b 默认配置](src/theme.mjs)。主题变更会随 HUD 刷新生效。可从预览页导出配置，也可以使用 CLI。

```sh
cxhud theme list
cxhud theme set B2b light
cxhud theme show
```

已有 `theme.json` 可通过 `cxhud theme import <文件>` 导入。

```json
{
  "model": "#FF9A50",
  "context": "#40E0E8",
  "barStyle": "b",
  "gradient": null
}
```

`HJS_AGENT_HUD_GRAPHICS=0` 切换为字符进度条。`NO_COLOR=1` 切换为纯文字。

## 数据与排查

独立窗格启动器按进程绑定会话。插件会话钩子按会话 ID 绑定，HUD 通过本机文件读取 Codex 状态。配置计数由本地 Codex 进程提供。HUD 数据留在本机。

- 安装检查：终端入口运行 `cxhud doctor`。插件入口可对 Codex 说「检查 HJS HUD」。
- 查看单条会话：`cxhud render <日志路径> --plain`
- 自定义 Codex 路径：设置 `HJS_AGENT_HUD_CODEX_BIN`
- 卸载：终端入口运行 `brew uninstall hjs-codex-hud` 或 `npm uninstall -g hjs-codex-hud`。插件入口运行 `codex plugin remove hjs-agent-hud@jacegarage`。

## 致谢

感谢 **[Codex HUD](https://github.com/anhannin/codex-hud)** 对 Codex 会话日志和额度展示的探索，也感谢 **[Claude HUD](https://github.com/jarrodwatts/claude-hud)** 带来的状态栏布局、进度条和工具活动展示思路。

## 从源码构建

项目使用 Node.js 原生模块。构建会运行测试并打包，无须编译或下载安装依赖。

```sh
git clone https://github.com/jacegarage/hjs-agent-hud.git
cd hjs-agent-hud
npm test
npm run pack:hud
npm run verify:packages
# 只构建一种时用 npm run pack:hud -- codex 或 npm run pack:hud -- antigravity
```

三个单独的包和 SHA-256 校验文件位于 dist。脚本将共享模块与选定的适配器一起打包。CI 在三个隔离前缀分别离线安装，检查入口、主题和启用与撤销。发布使用 GitHub Release，具体约定见 [AGENTS.md](AGENTS.md)。

推送 `vX.Y.Z-jace` 标签会触发 [GitHub Actions 发布流水线](.github/workflows/release.yml)。流水线先在 Ubuntu 上查找已发布且 SHA-256 校验通过的同提交 tmux 候选包并复用，只对其余架构编译 tmux；然后用 Node.js 测试、打包并试跑包内命令，再上传适用于 macOS 的安装包和 SHA-256 校验文件。如果版本标签到达后未触发，可以从 Actions 手动指定该标签补跑。

[Homebrew 配方](https://github.com/jacegarage/homebrew-tap) · [更新记录](CHANGELOG.md) · [MIT 许可](LICENSE)
