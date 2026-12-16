# HJS Agent HUD 维护约定

## 发布渠道

只用 GitHub Releases 分发安装包。此项目没有申请 npm 注册表发布权限。不要尝试登录、查询包名或权限、申请凭据、配置可信发布或向注册表发布。不要建议用户按包名在线安装。根工程和两个产物均保持 private，仓库和发行附件仍公开可读。

npm 用于本地测试、打包以及通过 GitHub Release 的完整 .tgz 地址或本地文件路径安装。执行构建和验收时使用离线模式。安装示例见 README。

## 发布检查

1. 核对公开改动、发布授权、包版本、Codex 插件版本、CHANGELOG 和 README 里两条下载地址。不要带入个人配置、登录信息和会话记录。
2. 执行 `npm test`、`npm run pack:hud`、`npm run verify:packages`。验证两个独立安装目录的入口、主题和卸载行为。
3. 用 `v<版本>-hubery` 标签触发 GitHub Release。回读两个 tgz 和 SHA256SUMS.txt，验证摘要，再从下载文件独立安装。不要覆盖已发布标签。
