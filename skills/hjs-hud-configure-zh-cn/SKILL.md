---
name: hjs-hud-configure-zh-cn
description: 配置、预览或诊断 HJS Codex HUD。用户提到给 HUD 换主题、调整进度条、查看 HUD 设置、HUD 不显示或想在普通终端连接 HUD 时使用。Use for previewing, configuring, or diagnosing HJS Codex HUD.
---

# 配置 HJS Codex HUD

从本文件目录向上两级找到插件根目录，再用 `node "<插件根目录>/bin/cxhud.mjs"` 执行下面的子命令。使用本插件携带的程序。macOS 需要 [Node.js](https://nodejs.org/) 22 或更新版本，可通过 Node.js 官网安装。用 `node --version` 和 HUD 的 `doctor` 自检。用带绝对路径的实参，保留引号。

- **看效果**：运行 `preview --plain`。结果使用合成数据。要看渐变，给用户同一程序的 `preview --visual` 命令，由用户在支持图形的终端执行。
- **查看配置**：运行 `theme show`。询问可用配色时运行 `theme list`。主题编号可跟进度条样式 a–e，省略时使用 b。a 是方块，b 是斜块，c 是线条，d 是圆点，e 是方点。
- **换主题**：先将用户给出的名字或编号和 `theme list` 匹配。唯一匹配且用户明确要求应用时，运行 `theme set <编号> [dark|light]`，再用 `theme show` 和 `preview --plain` 验证。例如“换成浅色橙柚薄荷”对应 `theme set B2b light`。有多个候选时给少量选项。导入用户指定的文件用 `theme import <路径>`。仅调整一个颜色或进度条时，先读取当前配置，再用输出中的 `theme` 对象生成临时 JSON，用 `theme import` 验证并应用，保留其余字段。配置落在 HUD 自有配置文件，尊重用户设置的环境变量路径，不修改 Codex 全局配置。
- **排查连接**：运行 `doctor`。其中的终端状态只代表命令执行的环境。插件的 HUD 显示用 `codex --no-daemon` 启动。请让用户在 `/hooks` 审查并信任插件的两个会话钩子，再开始或恢复会话。cmux 或已有 tmux 会自动分屏。普通终端可用上述绝对路径运行 `pane`（需要 tmux），或在第二个独立 shell 进入同一目录后运行 `watch`，重名会话按提示指定 PID。

结尾说明实际验证结果和配置文件路径。不要把真实会话内容放进示例，不代替用户信任钩子，不默认安装系统依赖。
