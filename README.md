# dsh-plugins

[中文](#中文) | [English](#english)

## 中文

[toc]

### 1. 插件列表

DeepSeek Harness 的插件集合，一个插件一个目录。

<table>
  <tr>
    <th align="left">插件</th>
    <th align="left">说明</th>
  </tr>
  <tr>
    <td valign="top"><a href="./usage_deepseek_v4_1_flash"><code>usage_deepseek_v4_1_flash</code></a></td>
    <td>仅当会话模型为 DeepSeek V4.1 Flash（API key）时接管输入框下方的统计行：峰谷标签 + 缓存命中、DeepSeek API key 花费（今日 / 本会话 / 本会话今日）、上下文占用；其他模型保留 Harness 原有统计行。<br>
      <a href="./usage_deepseek_v4_1_flash/docs/screenshot.png"><img src="./usage_deepseek_v4_1_flash/docs/screenshot.png" width="640" alt="DeepSeek V4.1 Flash 状态栏：OFFPEAK / CACHE HIT、COST、CONTEXT"></a><br>
      <a href="./usage_deepseek_v4_1_flash#安装"><code>github:qqiwei/dsh-plugins#path:/usage_deepseek_v4_1_flash</code></a>
    </td>
  </tr>
  <tr>
    <td valign="top"><a href="./trial-models"><code>trial-models</code></a></td>
    <td>Kilo AI 公共免费池的最小 provider：无需账号、Key 或登录态，动态拉取 <code>isFree</code> 模型并注册到 <code>trial-models</code> 车道；无浏览器界面，模型增减不需要改代码。<br>
      模型选择器里搜 <code>free</code> 即可看到 <code>Trial models (Kilo free)</code> 分组。<br>
      <a href="./trial-models/docs/screenshot.png"><img src="./trial-models/docs/screenshot.png" width="640" alt="模型选择器中已选中 Upstage: Solar Mini 4.5 (free)，usage 插件自动隐藏，下方恢复 Harness 自带统计行"></a><br>
      <a href="./trial-models#安装"><code>github:qqiwei/dsh-plugins#path:/trial-models</code></a>
    </td>
  </tr>
</table>

### 2. 安装插件的方式

插件都在桌面 app 里装：**Plugins → Add plugin**，在 *Package name or address* 里填地址。

<a href="./docs/install.png"><img src="./docs/install.png" width="900" alt="Plugins 页面点 Add plugin，对话框里填入 github:qqiwei/dsh-plugins#path:/usage_deepseek_v4_1_flash"></a>

地址：

1.   见上面的插件列表中的“说明”列。以 [`usage_deepseek_v4_1_flash`](./usage_deepseek_v4_1_flash) 为例：

     地址指向**仓库根**，插件所在子目录用 `#path:` 指定——这里的 `/usage_deepseek_v4_1_flash` 就是该插件所在的目录，换别的插件只换这一段。**一个仓库可以装多个插件**：每个子目录各自 `#path:` 加一条即可，装进来的是各自独立的包，互不覆盖。仓库只会拉一次，第二个插件起直接用同一份缓存，不会重复下载。

     ```text
     github:qqiwei/dsh-plugins#path:/usage_deepseek_v4_1_flash
     ```

2.   或者下面这个锁版本（将`<<sha>>`替换为一个合法的40位commit哈希号）的命令：

     ```text
     github:qqiwei/dsh-plugins#<<sha>>&path:/usage_deepseek_v4_1_flash
     ```

3.  也可以将仓库clone到本地后再填本地绝对路径（如 `/path/to/dsh-plugins/usage_deepseek_v4_1_flash`）。这种方式便于开发过程中修改代码。

卸载：在 Plugins 列表里点对应条目的 **Uninstall**。

---

## English

[toc]

### 1. Plugin list

A collection of plugins for DeepSeek Harness, one plugin per directory.

<table>
  <tr>
    <th align="left">Plugin</th>
    <th align="left">Description</th>
  </tr>
  <tr>
    <td valign="top"><a href="./usage_deepseek_v4_1_flash"><code>usage_deepseek_v4_1_flash</code></a></td>
    <td>Takes over the composer statistics row only when the session model is DeepSeek V4.1 Flash (API key): peak/off-peak badge, cache hit, DeepSeek API-key cost (today / this session / this session today), and context occupancy. Other models keep the harness's original row.<br>
      <a href="./usage_deepseek_v4_1_flash/docs/screenshot.png"><img src="./usage_deepseek_v4_1_flash/docs/screenshot.png" width="640" alt="DeepSeek V4.1 Flash status bar with OFFPEAK badge and CACHE HIT, COST, CONTEXT figures"></a><br>
      <a href="./usage_deepseek_v4_1_flash#installation"><code>github:qqiwei/dsh-plugins#path:/usage_deepseek_v4_1_flash</code></a>
    </td>
  </tr>
  <tr>
    <td valign="top"><a href="./trial-models"><code>trial-models</code></a></td>
    <td>A minimal provider for Kilo AI's public free pool: no account, key, or login required. It dynamically fetches <code>isFree</code> models and registers them on the <code>trial-models</code> lane; there is no browser UI, and models can be added or removed without code changes.<br>
      Search <code>free</code> in the model picker to see the <code>Trial models (Kilo free)</code> group.<br>
      <a href="./trial-models/docs/screenshot.png"><img src="./trial-models/docs/screenshot.png" width="640" alt="Model picker with Upstage: Solar Mini 4.5 (free) selected; usage bar hidden and Harness default stats row restored"></a><br>
      <a href="./trial-models#installation"><code>github:qqiwei/dsh-plugins#path:/trial-models</code></a>
    </td>
  </tr>
</table>

### 2. How to install plugins

Plugins are installed in the desktop app: **Plugins → Add plugin**, then enter the address in *Package name or address*.

<a href="./docs/install.png"><img src="./docs/install.png" width="900" alt="On the Plugins page, click Add plugin and enter github:qqiwei/dsh-plugins#path:/usage_deepseek_v4_1_flash in the dialog"></a>

Addresses:

1.   See the “Description” column in the plugin list above. Taking [`usage_deepseek_v4_1_flash`](./usage_deepseek_v4_1_flash) as an example:

     The address points to the **repository root**; use `#path:` to select the plugin's subdirectory — here `/usage_deepseek_v4_1_flash` is the directory containing the plugin, so change only that segment for another plugin. **One repository can host multiple plugins**: add one `#path:` entry for each subdirectory. Each is installed as an independent package and does not overwrite the others. The repository is fetched only once; from the second plugin on, the same cache is reused and nothing is downloaded again.

     ```text
     github:qqiwei/dsh-plugins#path:/usage_deepseek_v4_1_flash
     ```

2.   Or use the version-pinned command below (replace `<<sha>>` with a valid 40-character commit hash):

     ```text
     github:qqiwei/dsh-plugins#<<sha>>&path:/usage_deepseek_v4_1_flash
     ```

3.   You can also clone the repository locally and enter an absolute local path (for example `/path/to/dsh-plugins/usage_deepseek_v4_1_flash`). This is convenient when changing code during development.

Uninstall: click **Uninstall** on the corresponding entry in the Plugins list.
