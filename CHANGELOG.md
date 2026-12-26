# 更新记录

## 0.9.0

- 增加 `ccx` 与 `cchud pane`，共享会话通道，独立刷新本机指标，关闭面板后下一次上报回到内嵌。

- Claude Code 按身份、资源、会话与本轮词元、费用与时间、环境与活动分组，按显示宽度换行。

- 新增 Claude Code 内嵌入口、显式替换与恢复，可选择原 Claude HUD 的专属统计。
- 三分支按显示列对齐提交短号。Codex 原生三行保留模型和分支摘要，按可用宽度补短号。

### 选择安装包

三个 HUD 包均支持 Apple 芯片和 Intel Mac，需要 Node.js 22 或更高版本和相应的 CLI。按需下载，可并存。在下载目录执行对应命令。

| 附件 | 安装与使用 |
|---|---|
| `hjs-claude-hud-0.9.0.tgz` | `npm install -g ./hjs-claude-hud-0.9.0.tgz`，用 `ccx` 分屏。需要内嵌时运行 `cchud install`。 |
| `hjs-codex-hud-0.9.0.tgz` | `npm install -g ./hjs-codex-hud-0.9.0.tgz`，用 `cxhud inline` 内嵌或 `cxhud pane` 分屏。 |
| `hjs-antigravity-hud-0.9.0.tgz` | `npm install -g ./hjs-antigravity-hud-0.9.0.tgz`，用 `aghud inline` 内嵌或 `aghud pane` 分屏。 |
| `hjs-tmux-kitty-macos-arm64-f97f6524.tar.gz` | Apple 芯片 Mac 可选分屏组件，建议 macOS 15 以上。用下方命令按架构自动安装。 |
| `hjs-tmux-kitty-macos-x86_64-f97f6524.tar.gz` | Intel Mac 可选分屏组件，建议 macOS 15 以上。用下方命令按架构自动安装。 |
| `SHA256SUMS.txt` | 两种架构通用的校验清单，无需安装。下载全部五个包后运行 `shasum -a 256 -c SHA256SUMS.txt`。 |

仅在分屏需要补充 Kitty 键盘协议支持时，任选已安装的入口运行 `cchud tmux install --binary`、`cxhud tmux install --binary` 或 `aghud tmux install --binary`。组件来自 tmux 固定提交 `f97f65247cce4dd380d29273e223effdd41e474a`，包含所需运行库和许可证，内嵌模式无需安装。

## 0.8.0

- 回收后若集成已包含任务且有更多提交，显示“✓ 已交回 · 集成新增 N”，交互预览提供对应场景。

- 说明视图行数、动态与固定分支的用途，以及路径识别、会话绑定和回收记录的区别。

- 单分支视图标明独立目录。三分支视图支持按仓库自动匹配或配置三个分支，分别提示分支、目录和远端记录缺失。

- 主题预览默认使用方点，按可用宽度排列一列或两列。底行使用 Git 术语 worktree，回收后以洋红色加粗显示。

- 独立工作树回收后，底行首位保留回收提示，交回结果按提交包含关系独立判断。

- 固定开发、集成、主线三个角色。任务与集成同一提交时显示工作目录摘要。交回与交付用方向箭头区分提交差距。新增三分支阅读表。

- 三分支按实际工作区显示文件变化，分开说明交回、交付和远端缓存。分叉标明双方各自的提交数。提交标题保留原有前缀。
- README 图片、离线交互页和两个终端预览共用三分支示例。交互页可切换 11 种场景。

- `hjs-codex-hud-0.8.0.tgz` 提供 macOS 的 cxhud，`hjs-antigravity-hud-0.8.0.tgz` 提供 aghud。按所用宿主选择，用 `npm install -g ./文件名.tgz` 安装。
- `hjs-tmux-kitty-macos-arm64-*.tar.gz` 供 Apple 芯片使用，`hjs-tmux-kitty-macos-x86_64-*.tar.gz` 供 Intel 使用。都是可选的独立终端复用程序，详见 README 的 tmux 安装说明。
- `SHA256SUMS.txt` 用于校验上述四个文件。在同一目录运行 `shasum -a 256 -c SHA256SUMS.txt`。

## 0.7.0

- 三分支按主题和背景亮度调色，短提交号对齐时间与标题。窄屏优先保留标题，启用面板时预留显示高度。

- 通过仓库本地 Git 配置启用三分支面板，按会话展示工作树、提交时间和标题、交回与交付差异。新版本发布标签采用 -jace，历史下载地址保持有效。

在目标仓库运行 `git config --local hjs.hudPrefix <个人分支前缀>` 启用面板。默认沿用普通仓库显示方式。

- `hjs-codex-hud-0.7.0.tgz` 提供 macOS 的 cxhud，`hjs-antigravity-hud-0.7.0.tgz` 提供 aghud。按所用宿主选择，用 `npm install -g ./文件名.tgz` 安装。
- `hjs-tmux-kitty-macos-arm64-*.tar.gz` 供 Apple 芯片使用，`hjs-tmux-kitty-macos-x86_64-*.tar.gz` 供 Intel 使用。都是可选的独立终端复用程序，详见 README 的 tmux 安装说明。
- `SHA256SUMS.txt` 用于校验上述四个文件。在同一目录运行 `shasum -a 256 -c SHA256SUMS.txt`。

## 0.6.0

- 将项目仓库、本机配置/数据/临时目录、环境变量前缀与 Codex 插件标识统一更名为 `hjs-agent-hud`：
  - 仓库与下载源：`jacegarage/hjs-agent-hud`
  - 本机目录：`~/.config/hjs-agent-hud`、`~/.local/share/hjs-agent-hud`、`/tmp/hjs-agent-hud-<uid>`
  - 环境变量：`HJS_AGENT_HUD_THEME`、`HJS_AGENT_HUD_GRAPHICS`、`HJS_AGENT_HUD_CODEX_BIN`、`HJS_AGENT_HUD_DEBUG`、`HJS_AGENT_HUD_LAUNCHER`、`HJS_AGENT_HUD_NO_SPLIT`
  - Codex 插件标识：`hjs-agent-hud@jacegarage`
- 发布产物继续保留按宿主拆分的两个独立安装包 `hjs-codex-hud-0.6.0.tgz`（`cxhud`）与 `hjs-antigravity-hud-0.6.0.tgz`（`aghud`）。

### 选择安装包

| 附件 | 用途与安装方式 |
|---|---|
| `hjs-codex-hud-0.6.0.tgz` | 两种 Mac 架构通用。使用 Codex 时执行 `npm install -g ./hjs-codex-hud-0.6.0.tgz`。 |
| `hjs-antigravity-hud-0.6.0.tgz` | 两种 Mac 架构通用。使用 Antigravity 时执行 `npm install -g ./hjs-antigravity-hud-0.6.0.tgz`。 |
| `hjs-tmux-kitty-macos-arm64-f97f6524.tar.gz` | Apple 芯片 Mac 可选分屏组件。运行 `cxhud tmux install --binary` 或 `aghud tmux install --binary` 自动选择。 |
| `hjs-tmux-kitty-macos-x86_64-f97f6524.tar.gz` | Intel Mac 可选分屏组件。运行同一安装命令自动选择，两个 HUD 共用。 |
| `SHA256SUMS.txt` | 两种架构共用的校验清单，无需安装。下载全部四个包后运行 `shasum -a 256 -c SHA256SUMS.txt`。 |

## 0.5.10

- 修复在 Warp 终端中通过 `aghud` / `cxhud` 专用 tmux 分屏运行时，`Command+左/右`、`Command+Backspace`、`Command+Delete` 编辑快捷键失效的问题：在 Warp 环境下将私有 tmux 收到的 Kitty `s-Left`、`s-Right`、`s-BSpace`、`s-DC` 转译为标准终端编辑键 `Ctrl+A`、`Ctrl+E`、`Ctrl+U`、`Ctrl+K`，保留 `Shift+Enter` 与 cmux 原有行为。
- 升级后重新打开分屏即可生效，无需重装 tmux。

### 选择安装包

| 附件 | 用途与安装方式 |
|---|---|
| `hjs-codex-hud-0.5.10.tgz` | 两种 Mac 架构通用。使用 Codex 时执行 `npm install -g ./hjs-codex-hud-0.5.10.tgz`。 |
| `hjs-antigravity-hud-0.5.10.tgz` | 两种 Mac 架构通用。使用 Antigravity 时执行 `npm install -g ./hjs-antigravity-hud-0.5.10.tgz`。 |
| `hjs-tmux-kitty-macos-arm64-f97f6524.tar.gz` | Apple 芯片 Mac 可选分屏组件。运行 `cxhud tmux install --binary` 或 `aghud tmux install --binary` 自动选择。 |
| `hjs-tmux-kitty-macos-x86_64-f97f6524.tar.gz` | Intel Mac 可选分屏组件。运行同一安装命令自动选择，两个 HUD 共用。 |
| `SHA256SUMS.txt` | 两种架构共用的校验清单，无需安装。下载全部四个包后运行 `shasum -a 256 -c SHA256SUMS.txt`。 |

## 0.5.9

- 修复在 Warp 终端中通过 `aghud` / `cxhud` 专用 tmux 分屏运行时，Warp 顶部标签页未同步显示会话标题的问题：将私有 tmux 标题转发扩展到 Warp（兼容 cmux），并在 HUD 刷新会话标题时自动写入私有 tmux 的 `@hjs_hud_title` 选项并刷新客户端显示（无会话标题时回退到 Agent 窗格标题）。
- 升级后重新打开分屏即可生效，无需重装 tmux。

### 选择安装包

| 附件 | 用途与安装方式 |
|---|---|
| `hjs-codex-hud-0.5.9.tgz` | 两种 Mac 架构通用。使用 Codex 时执行 `npm install -g ./hjs-codex-hud-0.5.9.tgz`。 |
| `hjs-antigravity-hud-0.5.9.tgz` | 两种 Mac 架构通用。使用 Antigravity 时执行 `npm install -g ./hjs-antigravity-hud-0.5.9.tgz`。 |
| `hjs-tmux-kitty-macos-arm64-f97f6524.tar.gz` | Apple 芯片 Mac 可选分屏组件。运行 `cxhud tmux install --binary` 或 `aghud tmux install --binary` 自动选择。 |
| `hjs-tmux-kitty-macos-x86_64-f97f6524.tar.gz` | Intel Mac 可选分屏组件。运行同一安装命令自动选择，两个 HUD 共用。 |
| `SHA256SUMS.txt` | 两种架构共用的校验清单，无需安装。下载全部四个包后运行 `shasum -a 256 -c SHA256SUMS.txt`。 |

## 0.5.8

- 修复在 cmux 中通过 `aghud pane`（如 `agx`）启动 Antigravity 专用 tmux 分屏时，会话重命名未透传到外层 cmux 标签的问题：为 Antigravity 窗格开启 `forwardTitle`，并补全 cmux 环境变量识别（同时兼容 `CMUX_PANEL_ID`、`CMUX_BUNDLE_ID`、`CMUX_BUNDLED_CLI_PATH`、`CMUX_WORKSPACE_ID`、`CMUX_SURFACE_ID`）。
- 升级后重新打开分屏即可生效，无需重装 tmux。

### 选择安装包

| 附件 | 用途与安装方式 |
|---|---|
| `hjs-codex-hud-0.5.8.tgz` | 两种 Mac 架构通用。使用 Codex 时执行 `npm install -g ./hjs-codex-hud-0.5.8.tgz`。 |
| `hjs-antigravity-hud-0.5.8.tgz` | 两种 Mac 架构通用。使用 Antigravity 时执行 `npm install -g ./hjs-antigravity-hud-0.5.8.tgz`。 |
| `hjs-tmux-kitty-macos-arm64-f97f6524.tar.gz` | Apple 芯片 Mac 可选分屏组件。运行 `cxhud tmux install --binary` 或 `aghud tmux install --binary` 自动选择。 |
| `hjs-tmux-kitty-macos-x86_64-f97f6524.tar.gz` | Intel Mac 可选分屏组件。运行同一安装命令自动选择，两个 HUD 共用。 |
| `SHA256SUMS.txt` | 两种架构共用的校验清单，无需安装。下载全部四个包后运行 `shasum -a 256 -c SHA256SUMS.txt`。 |

## 0.5.7

- 两端启动器默认复用现有 tmux，或创建专用 tmux。不可用时直接切换到内嵌状态栏。可显式指定 auto 保留原生分屏回退。
- cxhud doctor 与 aghud doctor 均显示分屏策略。开始和额度重置时刻统一按北京时间显示到秒，包含时区。
- 重新打开分屏即可生效，不需要额外的日历组件。

### 选择安装包

| 附件 | 用途与安装方式 |
|---|---|
| `hjs-codex-hud-0.5.7.tgz` | 两种 Mac 架构通用。使用 Codex 时执行 `npm install -g ./hjs-codex-hud-0.5.7.tgz`。 |
| `hjs-antigravity-hud-0.5.7.tgz` | 两种 Mac 架构通用。使用 Antigravity 时执行 `npm install -g ./hjs-antigravity-hud-0.5.7.tgz`。 |
| `hjs-tmux-kitty-macos-arm64-f97f6524.tar.gz` | Apple 芯片 Mac 可选分屏组件。运行 `cxhud tmux install --binary` 或 `aghud tmux install --binary` 自动选择。 |
| `hjs-tmux-kitty-macos-x86_64-f97f6524.tar.gz` | Intel Mac 可选分屏组件。运行同一安装命令自动选择，两个 HUD 共用。 |
| `SHA256SUMS.txt` | 两种架构共用的校验清单，无需安装。下载全部四个包后运行 `shasum -a 256 -c SHA256SUMS.txt`。 |

## 0.5.6

- 在 cmux 中使用 Codex 专用 tmux 分屏时，标签和侧栏会跟随 Codex 会话改名。切换到 HUD 窗格时仍显示 Codex 标题。升级后重新打开分屏生效，无需重装 tmux。

### 选择安装包

| 附件 | 用途与安装方式 |
|---|---|
| `hjs-codex-hud-0.5.6.tgz` | 两种 Mac 架构通用。使用 Codex 时执行 `npm install -g ./hjs-codex-hud-0.5.6.tgz`。 |
| `hjs-antigravity-hud-0.5.6.tgz` | 两种 Mac 架构通用。使用 Antigravity 时执行 `npm install -g ./hjs-antigravity-hud-0.5.6.tgz`。 |
| `hjs-tmux-kitty-macos-arm64-f97f6524.tar.gz` | Apple 芯片 Mac 可选分屏组件。运行 `cxhud tmux install --binary` 或 `aghud tmux install --binary` 自动选择。 |
| `hjs-tmux-kitty-macos-x86_64-f97f6524.tar.gz` | Intel Mac 可选分屏组件。运行同一安装命令自动选择，两个 HUD 共用。 |
| `SHA256SUMS.txt` | 两种架构共用的校验清单，无需安装。下载全部四个包后运行 `shasum -a 256 -c SHA256SUMS.txt`。 |

## 0.5.5

- 修复 HUD 专用分屏里按住鼠标拖动时，HUD 窗格画面错乱、多份旧状态栏叠在一起的问题。原因是 HUD 每次刷新都会清屏，tmux 默认把每一帧旧画面推进该窗格的历史，拖动进入复制模式后就把这些旧画面显示出来。HUD 窗格现在不再把清屏的内容存入历史，拖动选择和复制保持可用。
- HUD 窗格不响应滚轮，避免滚出旧画面。Agent 窗格的滚动、选择和复制不变。
- 只有 HUD 自己创建的专用 tmux 会设置窗格选项，已有的个人 tmux 会话及配置保持原样。
- 0.5.4 没有发布安装包，请直接使用 0.5.5。
- 升级 HUD 后重新打开分屏即可生效。已安装兼容 tmux 的用户无需重新安装 tmux。

### 选择安装包

| 附件 | 用途与安装方式 |
|---|---|
| `hjs-codex-hud-0.5.5.tgz` | 两种 Mac 架构通用。使用 Codex 时执行 `npm install -g ./hjs-codex-hud-0.5.5.tgz`。 |
| `hjs-antigravity-hud-0.5.5.tgz` | 两种 Mac 架构通用。使用 Antigravity 时执行 `npm install -g ./hjs-antigravity-hud-0.5.5.tgz`。 |
| `hjs-tmux-kitty-macos-arm64-f97f6524.tar.gz` | Apple 芯片 Mac 可选分屏组件。运行 `cxhud tmux install --binary` 或 `aghud tmux install --binary` 自动选择。 |
| `hjs-tmux-kitty-macos-x86_64-f97f6524.tar.gz` | Intel Mac 可选分屏组件。运行同一安装命令自动选择，两个 HUD 共用。 |
| `SHA256SUMS.txt` | 两种架构共用的校验清单，无需安装。下载全部四个包后运行 `shasum -a 256 -c SHA256SUMS.txt`。 |

## 0.5.3

- 修复 Codex 和 Antigravity 的 HUD 专用分屏拦截 Control+B 的问题。专用分屏禁用全部 tmux 键盘快捷键，保留鼠标选择和滚动。单按一次 Control+B 即可向左移动一格。已有的个人 tmux 会话及全局配置保持原样。
- 升级 HUD 后重新打开分屏即可生效。已安装兼容 tmux 的用户无需重新安装 tmux。

### 选择安装包

| 附件 | 用途与安装方式 |
|---|---|
| `hjs-codex-hud-0.5.3.tgz` | 两种 Mac 架构通用。使用 Codex 时执行 `npm install -g ./hjs-codex-hud-0.5.3.tgz`。 |
| `hjs-antigravity-hud-0.5.3.tgz` | 两种 Mac 架构通用。使用 Antigravity 时执行 `npm install -g ./hjs-antigravity-hud-0.5.3.tgz`。 |
| `hjs-tmux-kitty-macos-arm64-f97f6524.tar.gz` | Apple 芯片 Mac 可选分屏组件。运行 `cxhud tmux install --binary` 或 `aghud tmux install --binary` 自动选择。 |
| `hjs-tmux-kitty-macos-x86_64-f97f6524.tar.gz` | Intel Mac 可选分屏组件。运行同一安装命令自动选择，两个 HUD 共用。 |
| `SHA256SUMS.txt` | 两种架构共用的校验清单，无需安装。下载全部四个包后运行 `shasum -a 256 -c SHA256SUMS.txt`。 |

## 0.5.2

- 自动分屏入口统一优先使用支持完整 Kitty 键盘协议的 tmux；已有 tmux 会话继续使用原服务，不嵌套。无可用私有 tmux 时回退至终端原生分屏，再回退至 Agent 内嵌状态栏。
- 新增 `cxhud tmux` 与 `aghud tmux` 的安装、状态、选择和恢复命令。可从 tmux 上游固定源码提交构建 HUD 专用版本，解决 macOS Command 与 Option 编辑键转发问题；无需替换系统 tmux。普通启动和安装包不自动联网编译。

- 支持为 HUD 自动创建的私有 tmux 指定独立可执行文件，保留系统 tmux 及 cmux 原生分屏行为，并可通过 doctor 核对实际选择。

- Codex 独立 HUD 在首次会话日志可用前显示项目、Git、机器、内存、配置预览和可用的 OpenAI 账号额度。缺失的上下文、额度和 Token 保留为待获取状态，日志就绪后切换到当前会话数据。
- 普通终端自动创建的专用 tmux 开启鼠标、历史缓存与扩展按键协商。Codex 全屏会话可以接收滚轮事件，避免滚轮被解释为上下方向键。

### 下载哪个文件？

**先按你使用的 Agent 选择 HUD 安装包。** 两个 HUD 可以单独安装，也可以同时安装。GitHub 自动附带的 Source code (zip) 和 Source code (tar.gz) 适合阅读或自行构建 HUD 源码，正常安装无需下载。tmux 附件用于解决旧 tmux 在 macOS 全屏终端中的 Command、Option 快捷键转发问题，属于可选的共享分屏组件。

| Release 附件 | 作用和使用场景 |
|---|---|
| `hjs-codex-hud-0.5.2.tgz` | Codex CLI 用户安装，提供 `cxhud` 命令、独立分屏和内嵌 HUD。 |
| `hjs-antigravity-hud-0.5.2.tgz` | Antigravity CLI 用户安装，提供 `aghud` 命令、独立分屏和原生 statusline HUD。 |
| `hjs-tmux-kitty-macos-arm64-f97f6524.tar.gz` | Apple 芯片 Mac（M1/M2/M3/M4 等）可选。用于现有 tmux 缺少完整 Kitty 键盘协议时。 |
| `hjs-tmux-kitty-macos-x86_64-f97f6524.tar.gz` | Intel Mac 可选。作用相同，仅架构不同。 |
| `SHA256SUMS.txt` | 校验清单，包含上面四个安装/运行包的 SHA-256 摘要。 |

HUD 包使用 `npm install -g ./hjs-codex-hud-0.5.2.tgz` 或 `npm install -g ./hjs-antigravity-hud-0.5.2.tgz` 安装。tmux 候选包无需作为 npm 包安装；系统 tmux 已支持完整协议时无需下载候选包。旧系统 tmux 不支持时，HUD 自动退回终端原生分屏或内嵌状态栏，因此不会强制进入快捷键异常的分屏模式。

```sh
cxhud tmux status            # 查看实际采用的 tmux 和协议能力
cxhud tmux install --binary  # 按 Mac 架构自动下载对应候选附件并校验、安装
cxhud tmux install --source  # 从锁定上游源码提交编译（需要开发工具）
cxhud tmux reset             # 恢复系统 PATH 中的 tmux
```

Antigravity 用户将上面命令的 `cxhud` 换成 `aghud` 即可。两端共用一个 HUD 专用 tmux。二进制附件由 [tmux 上游 PR #5615](https://github.com/tmux/tmux/pull/5615) 的固定提交 `f97f65247cce4dd380d29273e223effdd41e474a` 构建，包含可迁移运行库、终端数据库、许可证与源码信息。macOS 15 及更新版本分别使用 Apple 芯片或 Intel 附件；较旧系统可选择源码构建。该候选尚未成为 tmux 正式发行版，HUD 的专用安装不会替换系统 tmux。现有 tmux 会话继续使用其原服务器；新启动 HUD 自动选择已验收的专用版本。

## 0.5.1

- Codex 和 Antigravity 共用终端分屏能力：cmux、已有 tmux 及普通终端的临时独立 tmux 会话。缺少分屏能力时明确提示恢复入口。Codex 插件也支持已有 tmux 会话。

## 0.5.0

- Codex 和 Antigravity 的内嵌及分屏入口共用 ViewModel，集中获取 Git 和内存、管理刷新与缓存、处理可选数据源故障。
- 三行紧凑模式与终端模式共用布局。保留命令、主题、工作树绑定、安装方式和独立安装包。
- 增加跨宿主一致性、会话隔离、缓存失效、并发请求、未知值和窄屏布局测试。

## 0.4.2

- Codex 与 Antigravity 的内嵌状态栏和独立窗格共用 Git 工作树选择逻辑。分支与改动数来自同一次查询，工作树移除后恢复启动目录。
- 新增可选的 cxhud bind 和 aghud bind，供工作目录固定的会话在独立工作树里登记。多个并行会话不会按工作树的新旧顺序互相抢占。

## 0.4.1

- HJS Agent HUD 首次同时提供 Codex 和 Antigravity 两个独立安装包，共用主题和渲染。默认内嵌，按需切换 cmux 窗格。
- 只使用 GitHub Release 的完整 tgz 地址或已下载的本地路径安装，详见 [安装指南](https://github.com/jacegarage/hjs-codex-hud/blob/v0.4.1-hubery/README.md)。Antigravity 安装后执行 `aghud install`。
- 修复 Linux 构建机无法安装 macOS 包的问题。Linux 解包后直接验收两个入口，macOS 验证从本地文件离线安装。

## 0.4.0（构建未发布）

- 仅通过 GitHub Release 发布安装包。用 README 的完整 tgz 地址或本地文件路径安装。删除未使用的注册表发布工作流。
- Codex 的三行内嵌状态栏优先展示模型、运行状态和用量，空间允许时补充服务商、费用及 Token 信息。

- 同仓分别生成 Codex 和 Antigravity 安装包。支持 Codex 实验性内嵌状态栏、Ghostty 的 Antigravity 内嵌图形、可选独立窗格及独立窗格主题。

- HJS Agent HUD 增加 Antigravity CLI 多行状态栏。Codex 会话日志和 Antigravity 状态栏输入分开解析，共用主题、布局和终端渲染。包名和命令保持不变。

- 2026-12-04 GitHub Actions 使用 Linux 托管运行器打包纯 JavaScript，并试跑安装包内的程序。安装包继续限定 macOS，版本标签仍自动触发构建和发布。

## 0.3.2

- 2026-12-04 对齐 Ghostty 和 cmux 方块进度条与 HTML 主题预览。上下文、额度和内存使用居中的实心块与六行错位点阵，保留原有配色及纯文本输出。
- 2026-12-04 将终端图形模式的方块进度条微调为占行高四分之三，保留上下留白与六行错位点阵。

## 0.3.1

- 修复 Ghostty 和 cmux 中方块进度条的显示。图形模式直接绘制实心段和点阵空段，并保留主题背景。

## 0.3.0

- CLI 统一为 `cxhud`，Homebrew 和 GitHub 安装包使用同名命令。
- 更新插件的程序入口和说明，文档补充 Homebrew 命令冲突时的运行方式。

## 0.2.0

- README 逐项说明 Homebrew 与 Codex 插件的安装位置、生效、启动、退出、换主题和排查方式。
- 提供 Codex 内置插件安装与自然语言配置 Skill。
- `codex --no-daemon` 支持自动连接和退出清理，有 cmux 时自动分屏。
- 增加主题查看、应用和导入命令，HUD 自动读取主题变化。

## 0.1.1

- 增加 Homebrew 安装渠道，说明可用全名一条命令安装。
- 曾增加 npm 元数据及工作流，未启用注册表发布。该工作流已在 0.4.0 移除。

## 0.1.0

- 用一个包提供 Codex 会话解析、状态布局、E4b 渐变和分段进度条。
- cmux 中自动打开 HUD，其他终端可手动在独立窗口或窗格启动 HUD。
- 提供 20 套可导出的主题、5 种进度条、离线预览、安装检查和单条会话日志查看。
- 通过 GitHub Actions 验证和发布 macOS 安装包及校验文件。
