# HJS Agent HUD

**在终端里查看 Codex CLI 和 Antigravity CLI 的任务状态、上下文和用量。**

Codex 使用独立窗格，Antigravity 使用输入区下方的多行状态栏。两端共用布局、主题和文字进度条。默认主题 **E4b** 用青色显示上下文、橙色显示额度和内存。安装只需要这一个 HUD 包。它自带会话日志解析、布局、主题和绘制代码。

[Antigravity CLI](#antigravity-cli) · [Codex 插件](#codex-插件) · [终端安装](#homebrew) · [启动方式对照](#启动方式对照) · [主题预览](#主题预览) · [致谢](#致谢) · [版本下载](https://github.com/jacegarage/hjs-codex-hud/releases)

![HJS Agent HUD 在 cmux 中显示 E4b 三色渐变、分段进度条和会话统计](docs/e4b.png)

*E4b 实机预览。图中的会话、项目和数值均为示例数据。*

## 主题预览

| B2b · 橙柚薄荷 · 浅色 | D3b · Nord 橙 · 深色 |
| --- | --- |
| ![米白背景、青绿上下文和橙色额度](docs/b2b.png) | ![石墨背景、淡蓝上下文和柔橙额度](docs/d3b.png) |

[打开交互预览](https://jacegarage.github.io/hjs-codex-hud/) · [单文件 HTML](https://raw.githubusercontent.com/jacegarage/hjs-codex-hud/hubery/main/docs/index.html)

预览页展示完整 HUD。可以切换 20 套配色、5 种进度条、深浅底色和会话状态，再下载或复制 `theme.json` 应用到终端。也可以下载 HTML，用浏览器离线打开。

## Codex 能看到什么

- **当前会话**：模型和推理强度、项目、Git 分支与改动数量、标题、审批、沙箱及套餐。
- **用量**：上下文、5 小时和周额度、刷新时间、缓存命中、内存、输入和输出 Token。
- **活动**：工具调用、待办、指令文件与配置计数、开始时间和上次回复。只在会话提供相应数据时显示。

标题可以随窗格宽度折行。文字模式保留状态、百分比和字符进度条。

## 安装

开发版沿用包名 `hjs-codex-hud`、命令 `cxhud` 和现有主题路径。公开版 0.3.2 仅支持 Codex。

### Antigravity CLI

macOS 上需要 agy 和 Node.js 22 或更高版本。从源码目录试用，先运行 `node bin/cxhud.mjs antigravity --demo --plain --columns 120`。将下面的字段合并到 `~/.gemini/antigravity-cli/settings.json`，替换两个绝对路径。若已有自定义命令，先保存原值。重启 agy 生效。恢复时还原原值或删除新增的 statusLine。

```json
{
  "statusLine": {
    "type": "command",
    "command": "/absolute/path/to/node /absolute/path/to/bin/cxhud.mjs antigravity",
    "enabled": true,
    "stack_with_default": false
  }
}
```

入口从 [statusLine](https://antigravity.google/docs/cli/statusline/) 的标准输入读取一份 JSON，输出多行 ANSI 文字。可加 `--plain` 关闭颜色。会话标题可能显示在终端中。按字段显示模型、模式、沙箱、待确认操作、任务、子代理、产物、估算费用、上下文和累计输入输出。明确的 5 小时和周窗口展示已用比例，缺失时隐藏。另取本机内存，仅在当前 Git 工作目录与输入一致时查 Git 状态。无需 cmux，不读取会话库、凭据或聊天记录，不主动请求网络。该接口面向 CLI，未适配桌面 App。

### Codex CLI

需要 **macOS 和 Codex CLI**。Git 用于读取项目状态。cmux 可用于自动打开和收起 HUD 窗格。

### Codex 插件

如果已安装 Node.js 22 或更新版本，可以用 Codex 安装本项目的插件，程序随插件一起安装，入口在插件目录的 `bin/cxhud.mjs`。

```sh
codex plugin marketplace add jacegarage/hjs-codex-hud
codex plugin add hjs-codex-hud@jacegarage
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

### GitHub 安装包

如果已经有 Node.js 22 或更新版本，可以直接安装发行包。解压、校验文件和版本说明见 [GitHub Releases](https://github.com/jacegarage/hjs-codex-hud/releases)。

```sh
npm install -g https://github.com/jacegarage/hjs-codex-hud/releases/download/v0.3.2-hubery/hjs-codex-hud-0.3.2.tgz
```

## 使用

### 启动方式对照

| 项目 | Homebrew 终端入口 | Codex 插件入口 |
| --- | --- | --- |
| 装完后得到什么 | Shell 中可运行的 `cxhud` 命令，Homebrew 会安装 Node.js | Codex 中的 HJS HUD Skill、会话钩子和随包程序，需要已有 Node.js 22+ |
| 启用方式 | 用 `cxhud` 启动新的 Codex 会话 | 打开 `codex --no-daemon`，在 `/hooks` 审查并信任两个 HUD 钩子，然后开始或恢复会话 |
| 何时连接 HUD | 启动器打开窗口或登记会话。Codex 会话日志就绪后开始显示实时数据 | 由 `SessionStart` 绑定当前会话。新会话通常在首次交互时连接 |
| cmux 中如何显示 | 启动器自动分屏 | 已信任的会话钩子自动分屏 |
| 普通终端如何显示 | 另开一个 shell，在同一目录运行 `cxhud watch` | 让 Codex 给出插件内的 `watch` 命令，在第二个 shell 的同一目录运行 |
| 怎么换主题 | 用 `cxhud theme list` 查编号，再运行 `cxhud theme set B2b light` | 对 Codex 说「把 HJS HUD 改成浅色橙柚薄荷」，Skill 调用插件自带的主题命令 |
| 退出后 | 启动器收回本次 HUD 窗格，独立 `watch` 随会话结束 | `SessionEnd` 回收对应 HUD，独立 `watch` 随会话结束 |

两条路径共用 [HUD 主题配置](#主题)。两种都安装时，每个会话选一个启动入口即可。`cxhud` 启动 Codex 时由启动器接管 HUD，插件会话钩子会跳过该会话，避免重复分屏。直接安装 GitHub 的发行包也走 Homebrew 一栏的终端启动方式。

### Homebrew 终端入口

1. 运行 `cxhud doctor` 检查环境。可用 `cxhud preview --plain` 看示例。
2. 在项目目录运行 `cxhud`。恢复上次会话可以用 `cxhud -- resume --last`。
3. cmux 会自动打开下方 HUD。其他终端请另开窗格、标签页或窗口，进入同一项目目录，再运行 `cxhud watch`。

### Codex 插件入口

1. 在项目目录运行 `codex --no-daemon`。用 `/hooks` 审查并信任 HJS Agent HUD 的 `SessionStart` 和 `SessionEnd`。
2. 开始或恢复会话。新会话可先发一句「检查 HJS HUD」。恢复上次会话时可用 `codex --no-daemon resume --last`。
3. cmux 会自动打开 HUD。普通终端可在 Codex 里说「给我这个项目的 HJS HUD 手动连接命令」，把 Codex 给出的 `node "<插件目录>/bin/cxhud.mjs" watch` 命令放到同一项目目录下的第二个 shell 执行。安装时也可以加 `--json`，用输出中的 `installedPath` 找到插件目录。

插件自动显示需要 `codex --no-daemon`，这样会话钩子可以关联启动它的终端。两条路径在同一目录有多个会话时，`watch` 会提示可选进程号，在命令末尾加对应 PID 即可。macOS 自带 Terminal 建议用新标签页或新窗口来获得独立 shell。

| 终端 | HUD 启动方式 | 显示方式 |
|---|---|---|
| cmux | 自动分屏 | E4b 渐变与绘制进度条 |
| 独立 Ghostty | 手动打开第二个终端会话 | E4b 渐变与绘制进度条 |
| macOS Terminal、iTerm2、Warp 等 | 手动打开第二个终端会话 | 文字与字符进度条 |

已验证 cmux 实机和无 cmux 的独立终端会话。各终端的图形支持随版本而异，渐变在 Ghostty 图形模式开启。用终端入口运行 `cxhud preview --visual` 可以预览效果，按 Ctrl+C 返回。

## 主题

自定义颜色放在 `~/.config/hjs-codex-hud/theme.json`，也可以用 `HJS_CODEX_HUD_THEME` 指定文件。省略的字段沿用 [E4b 默认配置](src/theme.mjs)。主题变更会随 HUD 刷新生效。可从预览页导出配置，也可以使用 CLI。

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

`HJS_CODEX_HUD_GRAPHICS=0` 切换为字符进度条。`NO_COLOR=1` 切换为纯文字。

## 数据与排查

终端启动器按进程绑定会话。插件会话钩子按会话 ID 绑定，HUD 通过本机文件读取 Codex 状态。配置计数由本地 Codex 进程提供。HUD 数据留在本机。

- 安装检查：终端入口运行 `cxhud doctor`。插件入口可对 Codex 说「检查 HJS HUD」。
- 查看单条会话：`cxhud render <日志路径> --plain`
- 自定义 Codex 路径：设置 `HJS_CODEX_HUD_CODEX_BIN`
- 卸载：终端入口运行 `brew uninstall hjs-codex-hud` 或 `npm uninstall -g hjs-codex-hud`。插件入口运行 `codex plugin remove hjs-codex-hud@jacegarage`。

## 致谢

感谢 **[Codex HUD](https://github.com/anhannin/codex-hud)** 对 Codex 会话日志和额度展示的探索，也感谢 **[Claude HUD](https://github.com/jarrodwatts/claude-hud)** 带来的状态栏布局、进度条和工具活动展示思路。

## 从源码构建

项目使用 Node.js 原生模块。构建会运行测试并打包，无须编译或下载安装依赖。

```sh
git clone https://github.com/jacegarage/hjs-codex-hud.git
cd hjs-codex-hud
npm test
npm install -g "$(npm pack --silent)"
```

运行 `cxhud preview --plain` 检查安装。

推送 `vX.Y.Z-hubery` 标签会触发 [GitHub Actions 发布流水线](.github/workflows/release.yml)。流水线用 Node.js 测试、打包并试跑包内命令，再上传适用于 macOS 的安装包和 SHA-256 校验文件。如果版本标签到达后未触发，可以从 Actions 手动指定该标签补跑。

[Homebrew 配方](https://github.com/jacegarage/homebrew-tap) · [更新记录](CHANGELOG.md) · [MIT 许可](LICENSE)
