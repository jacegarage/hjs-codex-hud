# HJS Codex HUD

给 macOS 上的 Codex CLI 加一个实时状态窗。可以看模型、项目与 Git、会话标题、审批和沙箱状态、上下文、额度、缓存、内存、工具活动与 Token。

默认 E4b 主题在支持的终端里显示三色渐变和分段进度条。文字模式同样显示实时数值。

## 安装

需要 macOS、Node.js 22 或更新版本，以及已安装的 Codex CLI。Git 用于项目状态。cmux 可选，用来自动创建并收起 HUD 窗格。这个包没有 npm 运行时依赖。

```sh
npm install -g 'git+https://github.com/jacegarage/hjs-codex-hud.git#hubery/main'
hjs-codex-hud doctor
hjs-codex-hud preview
```

支持 Ghostty 图形模式的终端可运行 `hjs-codex-hud preview --visual`，用合成数据预览渐变和斜块。按 Ctrl+C 返回。

## 使用

**cmux 自动分屏**。在终端窗格运行：

```sh
hjs-codex-hud
```

上方是 Codex，下方是 HUD。Codex 退出后会收起本次创建的 HUD 窗格。可以传入 Codex 参数，例如 `hjs-codex-hud -- resume --last`。

**其他 macOS 终端**。用同一个命令启动 Codex。另开独立窗格、标签页或窗口，进入同一目录后运行：

```sh
hjs-codex-hud watch
```

同一目录有多个会话时，提示会列出可选进程号。用 `hjs-codex-hud watch <PID>` 指定。只打开同一个终端进程的分屏视图时，请改用独立窗口或标签页。

| 终端 | 启动方式 | 画面 |
|---|---|---|
| cmux | 自动分屏 | Ghostty 图形模式 |
| 独立 Ghostty | 手动打开第二个终端会话 | Ghostty 图形模式 |
| macOS Terminal、iTerm2、Warp 等 | 手动打开第二个终端会话 | 文字和字符进度条 |

图形模式可以通过 `HJS_CODEX_HUD_GRAPHICS=0` 关闭。`NO_COLOR=1` 同时关闭颜色和图像。

## 主题及数据

自定义颜色放在 `~/.config/hjs-codex-hud/theme.json`。也可以用 `HJS_CODEX_HUD_THEME` 指定文件。未填写的色值沿用 [E4b](src/theme.mjs)。

```json
{
  "model": "#FF9A50",
  "context": "#40E0E8",
  "gradient": null
}
```

HUD 按进程绑定由它启动的会话，在本机只读解析 Codex 日志。额度、会话标题和其他动态项目随 Codex 提供的数据出现。配置计数通过本地 Codex 进程读取。状态数据留在本机。

想检查一条日志时，可执行 `hjs-codex-hud render <日志路径> --plain`。安装包无法找到 Codex 时，可用 `HJS_CODEX_HUD_CODEX_BIN` 指定其可执行文件。

卸载用 `npm uninstall -g hjs-codex-hud`。主题文件可保留供以后使用。

## 致谢

感谢 [Codex HUD](https://github.com/anhannin/codex-hud) 对 Codex 会话状态与额度显示的探索，也感谢 [Claude HUD](https://github.com/jarrodwatts/claude-hud) 带来的状态布局和工具活动展示思路。本项目使用自己的日志解析、终端渲染和启动代码，安装包自带这些能力。

## 开发

```sh
npm test
node bin/hjs-codex-hud.mjs preview --plain --columns 120
```
