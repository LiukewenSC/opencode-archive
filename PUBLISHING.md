# 发布清单：@liukewen/opencode-archive

目标：把 Psychoscript GUI-only 插件发布到 npm，让用户可以用 `opencode plugin add @liukewen/opencode-archive` 安装。

## 1. 这是什么类型

GUI-only OpenCode Desktop 插件：

- 没有 server part，也没有 TUI part，只导出 `./gui-experimental`（指向 `./gui/plugin.toml`）；
- `gui/init.js` 用 `plugin.defineWindow` 注册命令（`/archive`、`/unarchive`、命令面板）和 `session.row` 右键菜单项；
- 通过宿主 `Server.RequestAsync` 调用 `PATCH /api/session/:id`，因此 `plugin.toml` 声明 `capabilities = ["server-write"]`；
- `gui/locales/{en,zh,zht}.json` 提供界面文案；
- 没有运行时依赖：`@opencode/plugin` 由 OpenCode Desktop 宿主提供。

要求 OpenCode Desktop 支持 Psychoscript GUI 插件且契约版本 `1.22+`（如 `2.7.0`）。

## 2. 包名与插件 id

npm 包名：

```text
@liukewen/opencode-archive
```

`gui/plugin.toml` 的插件 id 为 `opencode-archive`（需匹配 `^[a-z][a-z0-9-]{0,63}$`，不能使用 scoped 包名）：

```toml
id = "opencode-archive"
version = "0.1.0"
contract = "1.22"
capabilities = ["server-write"]
```

## 3. npm 登录（发布前必做）

> **Registry**：这台机器 npm 默认指向淘宝镜像（`https://registry.npmmirror.com`），镜像只读，不能发布。登录和发布都要指定官方源。

确认登录态：

```sh
npm whoami --registry https://registry.npmjs.org/
```

用户级 `.npmrc` 中已配置 `//registry.npmjs.org/:_authToken=...` 与 `@liukewen:registry=https://registry.npmjs.org/`。

## 4. GitHub 仓库

`package.json` 中已写好：

```json
"repository": { "type": "git", "url": "git+https://github.com/LiukewenSC/opencode-archive.git" },
"homepage": "https://github.com/LiukewenSC/opencode-archive#readme",
"bugs": { "url": "https://github.com/LiukewenSC/opencode-archive/issues" }
```

GitHub 仓库 `LiukewenSC/opencode-archive` 为空仓库（默认分支 `main`），本地仓库已关联 `origin` 并推送。注意本地与远端的 Git 对象格式（SHA-1 / SHA-256）必须一致：本仓库的远端是 SHA-1，因此本地也以 SHA-1 初始化；如果以后 GitHub 新仓库是 SHA-256 对象格式，需用 `git init --object-format=sha256` 初始化本地仓库。

## 5. 发布前自检

```sh
npm test
npm run pack:check
```

`npm run pack:check` 应只包含 8 个文件：

```text
package.json
README.md
LICENSE
gui/plugin.toml
gui/init.js
gui/locales/en.json
gui/locales/zh.json
gui/locales/zht.json
```

（`test/` 与 `PUBLISHING.md` 不会进包。）

确认包名没被占用（404 = 未发布）：

```sh
npm view @liukewen/opencode-archive version --registry https://registry.npmjs.org/
```

## 6. 发布

```sh
npm publish --registry https://registry.npmjs.org/ --access public
```

`package.json` 里 `publishConfig.access` 已是 `public`，首次发布 scoped 包仍需带 `--access public`。

## 7. 用发布版替换本地插件

本地开发版位于 `~/.config/opencode/plugins/archive-desktop`（插件 id 为 `archive-desktop`），**不要与 npm 版同时加载**，否则命令面板和右键菜单会出现两套归档入口。

```powershell
# 先移除本地版（可改名备份）
Rename-Item "$env:USERPROFILE\.config\opencode\plugins\archive-desktop" "archive-desktop.local-bak"
opencode plugin add @liukewen/opencode-archive
```

然后在 **Settings → Extensions → Plugins** 中确认 `OpenCode Archive` 处于启用状态并批准 `server-write` 权限；因为插件 id 从 `archive-desktop` 改成了 `opencode-archive`，需要重新确认一次。若菜单或命令未出现，完全退出并重启 OpenCode Desktop。

## 8. 发布后自检

1. 重启 OpenCode Desktop，确认插件出现且无报错。
2. 输入 `/archive` 或命令面板“归档当前会话”，确认 toast 成功。
3. 在侧栏会话右键菜单点击“归档”，确认 toast 成功。
4. 测试 `/unarchive` 和“取消归档当前会话”。
5. 对子会话点“归档”，应提示“子会话不能单独归档，请归档它的主会话”。

## 9. 后续版本

```sh
npm version patch   # 或 minor
npm publish --registry https://registry.npmjs.org/ --access public
git push --follow-tags
```

`package.json` 的 `keywords` 已包含 `opencode-plugin`，需要时也可到 https://www.opendock.net/zh/submit 提交包名加速收录。
