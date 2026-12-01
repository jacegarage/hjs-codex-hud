# HJS Codex HUD

**在终端里看清 Codex 正在做什么，还剩多少上下文和额度。**

这是一个适用于 macOS 的独立实时状态窗。默认主题 **E4b** 用青色显示上下文、橙色显示额度和内存。安装只需要这一个 HUD 包。它自带会话日志解析、布局、主题和绘制代码。

[Codex 插件](#codex-插件) · [终端安装](#homebrew) · [使用](#使用) · [主题预览](#主题预览) · [致谢](#致谢) · [版本下载](https://github.com/jacegarage/hjs-codex-hud/releases)

![HJS Codex HUD 在 cmux 中显示 E4b 三色渐变、分段进度条和会话统计](docs/e4b.png)

*E4b 实机预览。图中的会话、项目和数值均为示例数据。*

## 主题预览

| B2b · 橙柚薄荷 · 浅色 | D3b · Nord 橙 · 深色 |
| --- | --- |
| ![米白背景、青绿上下文和橙色额度](docs/b2b.png) | ![石墨背景、淡蓝上下文和柔橙额度](docs/d3b.png) |

[打开交互预览](https://jacegarage.github.io/hjs-codex-hud/) · [单文件 HTML](https://raw.githubusercontent.com/jacegarage/hjs-codex-hud/hubery/main/docs/index.html)

预览页展示完整 HUD。可以切换 20 套配色、5 种进度条、深浅底色和会话状态，再下载或复制 `theme.json` 应用到终端。也可以下载 HTML，用浏览器离线打开。

## 能看到什么

- **当前会话**：模型和推理强度、项目、Git 分支与改动数量、标题、审批、沙箱及套餐。
- **用量**：上下文、5 小时和周额度、刷新时间、缓存命中、内存、输入和输出 Token。
- **活动**：工具调用、待办、指令文件与配置计数、开始时间和上次回复。只在会话提供相应数据时显示。

标题可以随窗格宽度折行。文字模式保留状态、百分比和字符进度条。

## 安装

需要 **macOS 和 Codex CLI**。Git 用于读取项目状态。cmux 可用于自动打开和收起 HUD 窗格。

### Codex 插件

如果已安装 Node.js 22 或更新版本，可以用 Codex 安装本项目的插件，程序随插件一起安装。

```sh
codex plugin marketplace add jacegarage/hjs-codex-hud
codex plugin add hjs-codex-hud@jacegarage
```

然后运行 `codex --no-daemon`，可以直接说「检查一下我的 HUD」「列出 HUD 主题」或「把 HUD 改成浅色橙柚薄荷」。插件内置的 Skill 会调用随包程序，读取配置、预览或应用主题。

在 `/hooks` 里审查并信任 HJS Codex HUD 的 `SessionStart` 和 `SessionEnd`，再开始或恢复会话。新会话会在首次交互时建立 HUD 连接。cmux 会打开独立 HUD 窗格。普通终端可让 Codex 给出 HUD 的 `watch` 命令，然后在同一目录的另一个 shell 运行。用相同目录同时打开多个会话时，按提示加上对应 PID。

自动显示需要使用 `codex --no-daemon`。这个模式让会话钩子和当前终端关联起来。使用下方的终端启动命令时，启动器会负责显示 HUD。

[Codex 插件](https://developers.openai.com/plugins/build/plugins) · [会话钩子](https://learn.chatgpt.com/docs/hooks)

### Homebrew

```sh
brew install jacegarage/tap/hjs-codex-hud
```

Homebrew 会自动添加该配方源，并安装 Node.js。更新时运行 `brew update && brew upgrade jacegarage/tap/hjs-codex-hud`。

### GitHub 安装包

如果已经有 Node.js 22 或更新版本，可以直接安装发行包。解压、校验文件和版本说明见 [GitHub Releases](https://github.com/jacegarage/hjs-codex-hud/releases)。

```sh
npm install -g https://github.com/jacegarage/hjs-codex-hud/releases/download/v0.2.0-hubery/hjs-codex-hud-0.2.0.tgz
```

### 检查安装

```sh
hjs-codex-hud doctor
hjs-codex-hud preview
```

在 Ghostty 图形模式下运行 `hjs-codex-hud preview --visual`，可以用示例数据体验渐变和斜块。按 Ctrl+C 返回。

## 使用

### cmux 自动分屏

在 cmux 的终端窗格运行：

```sh
hjs-codex-hud
```

上方是 Codex，下方是 HUD。Codex 退出后会收起这次创建的 HUD 窗格。Codex 参数可以照常传入，例如 `hjs-codex-hud -- resume --last`。

### 其他终端手动连接

先运行 `hjs-codex-hud` 启动 Codex。再打开一个独立终端窗格、标签页或窗口，进入相同目录，运行：

```sh
hjs-codex-hud watch
```

同一目录有多个会话时，提示会给出可选进程号。用 `hjs-codex-hud watch <PID>` 指定。macOS 自带 Terminal 建议开新标签页或新窗口来获得独立 shell。

| 终端 | HUD 启动方式 | 显示方式 |
|---|---|---|
| cmux | 自动分屏 | E4b 渐变与绘制进度条 |
| 独立 Ghostty | 手动打开第二个终端会话 | E4b 渐变与绘制进度条 |
| macOS Terminal、iTerm2、Warp 等 | 手动打开第二个终端会话 | 文字与字符进度条 |

已验证 cmux 实机和无 cmux 的独立终端会话。各终端的图形支持随版本而异，首版在 Ghostty 图形模式开启渐变。

## 主题

自定义颜色放在 `~/.config/hjs-codex-hud/theme.json`，也可以用 `HJS_CODEX_HUD_THEME` 指定文件。省略的字段沿用 [E4b 默认配置](src/theme.mjs)。主题变更会随 HUD 刷新生效。可从预览页导出配置，也可以使用 CLI。

```sh
hjs-codex-hud theme list
hjs-codex-hud theme set B2b light
hjs-codex-hud theme show
```

已有 `theme.json` 可通过 `hjs-codex-hud theme import <文件>` 导入。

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

HUD 按进程绑定由它启动的会话，通过本机文件读取 Codex 状态。配置计数由本地 Codex 进程提供。HUD 数据留在本机。

- 安装检查：`hjs-codex-hud doctor`
- 查看单条会话：`hjs-codex-hud render <日志路径> --plain`
- 自定义 Codex 路径：设置 `HJS_CODEX_HUD_CODEX_BIN`
- 卸载：按原安装方式运行 `brew uninstall hjs-codex-hud` 或 `npm uninstall -g hjs-codex-hud`

## 致谢

感谢 **[Codex HUD](https://github.com/anhannin/codex-hud)** 对 Codex 会话日志和额度展示的探索，也感谢 **[Claude HUD](https://github.com/jarrodwatts/claude-hud)** 带来的状态栏布局、进度条和工具活动展示思路。

## 从源码构建

项目使用 Node.js 原生模块。构建会运行测试并打包，无须编译或下载安装依赖。

```sh
git clone https://github.com/jacegarage/hjs-codex-hud.git
cd hjs-codex-hud
npm test
npm pack
npm install -g ./hjs-codex-hud-0.2.0.tgz
```

运行 `hjs-codex-hud preview --plain` 检查安装。

推送 `vX.Y.Z-hubery` 标签会触发 [GitHub Actions 发布流水线](.github/workflows/release.yml)。流水线在 macOS 上测试并试装，再上传安装包和 SHA-256 校验文件。如果版本标签到达后未触发，可以从 Actions 手动指定该标签补跑。

[Homebrew 配方](https://github.com/jacegarage/homebrew-tap) · [更新记录](CHANGELOG.md) · [MIT 许可](LICENSE)
