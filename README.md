# dsh-plugins

DeepSeek Harness 的插件集合，一个插件一个目录。

<table>
  <tr>
    <th align="left">插件</th>
    <th align="left">说明</th>
  </tr>
  <tr>
    <td valign="top"><a href="./usage"><code>usage</code></a></td>
    <td>输入框下方的一行用量栏：缓存命中、按模型计价的费用（今日 / 本会话）、上下文占用；缓存与上下文按高低变色，花费固定橙色。整行即按钮，点开可切换会话模型。<br>
      <a href="./usage/docs/screenshot.png"><img src="./usage/docs/screenshot.png" width="640" alt="usage 状态栏：CACHE HIT、COST、CTX 三组数值"></a>
    </td>
  </tr>
  <tr>
    <td valign="top"><a href="./trial-models"><code>trial-models</code></a></td>
    <td>Kilo AI 公共免费池的最小 provider：无需账号、Key 或登录态，动态拉取 <code>isFree</code> 模型并注册到 <code>trial-models</code> 车道；无浏览器界面，模型增减不需要改代码。<br>
      模型选择器里搜 <code>free</code> 即可看到 <code>Trial models (Kilo free)</code> 分组。<br>
      <a href="./trial-models/docs/screenshot.png"><img src="./trial-models/docs/screenshot.png" width="640" alt="模型选择器搜索 free，展开 Trial models (Kilo free) 分组，列出 Auto Free、OpenRouter Free Models Router 等模型"></a><br>
      <a href="./trial-models#安装"><code>github:qqiwei/dsh-plugins#path:/trial-models</code></a>
    </td>
  </tr>
</table>

## 安装

插件都在桌面 app 里装：**Plugins → Add plugin**，在 *Package name or address* 里填地址。下面以 [`usage`](./usage) 为例：

```text
github:qqiwei/dsh-plugins#path:/usage
```

或者下面这个锁版本（将`<sha>`替换为一个合法的40位commit哈希号）的命令：

```text
github:qqiwei/dsh-plugins#<sha>&path:/usage
```

<a href="./docs/install.png"><img src="./docs/install.png" width="900" alt="Plugins 页面点 Add plugin，对话框里填入 github:qqiwei/dsh-plugins#path:/usage"></a>

图中红框：左侧 **Plugins** 入口、右上 **Add plugin**，对话框里粘的是上面第一串（不带哈希，跟随 `main`）；要锁版本就换成带哈希的那串。

- 地址指向**仓库根**，插件所在子目录用 `#path:` 指定——这里的 `/usage` 就是 `usage` 插件所在的目录，换别的插件只换这一段。`https://github.com/qqiwei/dsh-plugins/tree/main/usage` 这种网页地址不是包地址，会被拒。
- **一个仓库可以装多个插件**：每个子目录各自 `#path:` 加一条即可，装进来的是各自独立的包，互不覆盖。仓库只会拉一次，第二个插件起直接用同一份缓存，不会重复下载。
- 想锁版本就把**完整提交哈希**挂在 `#` 后面：`github:qqiwei/dsh-plugins#<sha>&path:/usage`。插件版本以 tag 标记，形如 `usage-v1.0.0`（`<插件目录>-v<package.json 里的版本>`），取哈希：`git rev-parse 'usage-v1.0.0^{commit}'`。**别把 tag 或分支名直接填进去**——装是能装上，但 app 只认「40 位哈希 + `path:`」为固定版本，之后在 Plugins 里更新会报 `updates only to a Git spec pinned to a full commit`。
- 也可以填本地的绝对路径（如 `/path/to/dsh-plugins/usage`），改代码时更方便。它装成 `link:` 软链，改完刷新窗口即生效；git 地址则是某个 commit 的快照，改了代码得重新装。

`desktop` 这个 profile 由 Electron 应用独占，插件只能从这里装。装完**完全退出并重开** Harness；之后只改插件源码时，刷新窗口（`Cmd+R`）即可。

卸载：在 Plugins 列表里点对应条目的 **Uninstall**。
