# trial-models

[中文](#中文) | [English](#english)

## 中文

给 DeepSeek Harness 加一个极简 provider：把 [Kilo AI 公共网关](https://kilo.ai) 的免费池注册成 `trial-models` 车道。不需要账号、Key、登录态，也没有浏览器界面。

<a href="./docs/screenshot.png"><img src="./docs/screenshot.png" width="900" alt="输入框底部的模型选择器中已选中 Upstage: Solar Mini 4.5 (free)，下方恢复 Harness 自带统计行，usage 插件自动隐藏"></a>

GitHub：<https://github.com/qqiwei/dsh-plugins/tree/main/trial-models> ｜ 支持：[爱发电](https://ifdian.net/order/create?plan_id=c6f22c14f15811f1b2d5525400c8052f)

### 安装

在桌面 app 里：**Plugins → Add plugin**，在 *Package name or address* 里填：

```text
github:qqiwei/dsh-plugins#path:/trial-models
```

要锁版本就把完整提交哈希挂在 `#` 后面：`github:qqiwei/dsh-plugins#<sha>&path:/trial-models`。地址和 `#path:` 的含义见[仓库说明](../README.md#2-安装插件的方式)。

安装后**完全退出并重开** Harness。之后只改插件源码时，刷新窗口（`Cmd+R`）即可。

### 使用

不需要在 Settings 里添加 provider。重开 Harness 后，在输入框上方的**模型选择器**里搜索 `free`，展开 **Trial models (Kilo free)**，选 `upstage/solar-mini-4-5-free` 即可。

**默认只放行白名单里的模型**。白名单在 `config.allowlist`，默认只有 `upstage/solar-mini-4-5-free`——2026-12-17 实测中少数能在小预算内稳定给出正文的免费模型（英文/中文短问答均正确，约 1 秒）。原先默认的 gemma 已从上游下架（请求返回 404）；其余免费模型多为 reasoning 模型：输出预算全烧在思考上、正文为空，或在多步 agent 任务里反复空转 / 触发 429。所以新模型一律**默认拒绝**，不会出现在模型选择器里，要放行必须显式加入白名单。

看不到分组时：确认插件已启用并完全重开过 Harness，再跑一次 `npm run check:upstream`；仍不行就把日志里 `trial-models:` 开头的告警贴给作者。

### 白名单 / 黑名单 / 新模型通知

- **白名单**：`config.allowlist`，唯一真相源。只有名单上的 id 会注册给 dsh。要给**当前 desktop profile** 放行新模型，编辑 `~/.dsh/profiles/desktop/cordis.patch.yml`，在 `- id: trial-models` 这一块的 `config.allowlist` 里加 id，然后完全重开 Harness；其他 profile 把路径里的 `desktop` 换成对应 profile 名。
  插件自带的默认白名单在 `trial-models/cordis.patch.yml`；源码里的兜底值是 `lib/roster.js` 的 `DEFAULT_ALLOWLIST`。二者会被 profile 的同名配置覆盖。
- **黑名单**：不是单独配置，而是**所有见过但不在白名单上的上游模型**。名单存于 `~/.dsh/storages/trial-models/roster.json`（可用 `config.stateFile` 改路径）。从白名单移除某个 id，它下次刷新即回到黑名单。
- **新模型通知**：每次刷新（启动、模型发现、每 30 分钟）把上游清单与见过的 id 对比。出现新模型时：
  - 日志里以 `trial-models: N new upstream model(s)` 开头列出 id 与名称，默认拒绝；
  - 只读接口 `GET /api/trial-models/status` 返回 `allowlist` / `denylist` / `newlySeen` / `noLongerListed` / 完整 `upstream`；
  - 终端跑 `npm run check:roster` 可直接查看白名单与黑名单。

评审新模型后：觉得可靠就把 id 加进白名单，否则什么都不做（它留在黑名单）。

### 说明

#### 怎么工作

启动时拉 `GET {base}/models`，只留 `isFree: true`，再按 `config.allowlist` 过滤后才注册到 `trial-models` 车道，每 30 分钟刷新，刷新失败保留上一份清单。调用走 `POST {base}/chat/completions`，OpenAI 兼容、SSE 流式。模型 id 与上游一致、不硬编码；放行 / 拒绝模型只改配置，不用发版。

默认 base 是 `https://ai-gateway.kilo.ai/api/v1`，失败回退 `https://api.kilo.ai/api/gateway`；可用环境变量 `DSH_TRIAL_MODELS_KILO_BASE` 覆盖。

#### 限制

- 只接 Kilo 免费池；不含 OpenCode 车道、EAC、账号渠道、自带 Key 聚合、看板或插件市场。
- 免费模型由上游决定，可能随时增减、限流、地区封锁或下线。
- Auto Free 可能路由到会记录 prompt 和输出的上游，**不要发敏感内容**（见 [Using Kilo for Free](https://kilo.ai/docs/getting-started/using-kilo-for-free)）。

#### 文件

```text
trial-models/
├── package.json          # bundle 声明、./icon、check:upstream
├── cordis.patch.yml      # Host 行 + config.allowlist 白名单
├── index.js              # 注册 adapter / provider / discovery / status 路由
├── lib/                  # 网关与 SSE、isFree 过滤、名单账本、模型与流式适配
├── icon.svg
├── docs/screenshot.png
└── scripts/check-upstream.mjs
```

#### 自检

在**插件目录**（含 `package.json` 的这一层）用终端跑，不是 Harness 里的命令：

```bash
npm run check:upstream
```

它只打一次上游 `GET /models`，打印应答的 base、清单行数与免费模型数；找不到免费模型时以非零码退出。用来区分插件故障和上游变更。

`npm run check:roster` 只读本地名单账本，打印白名单 / 黑名单 / 更新时间，不访问网络。

### 支持

如果它省了你一点时间，可以在爱发电请我喝杯咖啡：

<https://ifdian.net/order/create?plan_id=c6f22c14f15811f1b2d5525400c8052f>

### 致谢

实现按 Kilo 公开网关行为独立编写，未复制 `dsh-our-free-model` 的代码；上游事实参考其[网络与隐私边界](https://github.com/Ebony-Vinyl/dsh-our-free-model/blob/main/docs/privacy-and-network.md)。

---

## English

Adds a minimal provider to DeepSeek Harness: it registers the free pool of the [Kilo AI public gateway](https://kilo.ai) as the `trial-models` lane. No account, key, or login is required, and there is no browser UI.

<a href="./docs/screenshot.png"><img src="./docs/screenshot.png" width="900" alt="Model picker at the bottom of the composer with Upstage: Solar Mini 4.5 (free) selected; Harness default stats row restored and usage plugin hidden"></a>

GitHub: <https://github.com/qqiwei/dsh-plugins/tree/main/trial-models> ｜ Support: [Afdian](https://ifdian.net/order/create?plan_id=c6f22c14f15811f1b2d5525400c8052f)

### Installation

In the desktop app, open **Plugins → Add plugin** and enter the following in *Package name or address*:

```text
github:qqiwei/dsh-plugins#path:/trial-models
```

To pin a version, append the full commit hash after `#`: `github:qqiwei/dsh-plugins#<sha>&path:/trial-models`. For how addresses work and what `#path:` means, see the [repository guide](../README.md#2-how-to-install-plugins).

After installing, **fully quit and reopen** Harness. After that, when only plugin source code changes, refreshing the window (`Cmd+R`) is enough.

### Usage

No provider needs to be added in Settings. After reopening Harness, search `free` in the **model picker** above the composer, expand **Trial models (Kilo free)**, and select `upstage/solar-mini-4-5-free`.

**Only models on the allowlist are allowed by default.** The allowlist is `config.allowlist`, which by default contains only `upstage/solar-mini-4-5-free` — one of the few free models that reliably produced content within a small budget in testing on 2026-12-17 (both English and Chinese short Q&A worked in about 1 second). The previously default gemma has been removed upstream (requests return 404). Most other free models are reasoning models: the output budget is spent entirely on thinking and the body is empty, or they spin repeatedly / trigger 429 on multi-step agent tasks. Therefore new models are **denied by default**, do not appear in the model picker, and must be explicitly added to the allowlist to be enabled.

If the group is missing: confirm the plugin is enabled and Harness has been fully restarted, then run `npm run check:upstream` once. If it still fails, paste the `trial-models:` warning from the log to the author.

### Allowlist / Denylist / New-model notices

- **Allowlist**: `config.allowlist`, the single source of truth. Only ids on this list are registered with dsh. To allow a new model for the **current desktop profile**, edit `~/.dsh/profiles/desktop/cordis.patch.yml`, add the id under `config.allowlist` in the `- id: trial-models` block, and fully restart Harness. For other profiles, replace `desktop` in the path with the profile name.
  The plugin's default allowlist lives in `trial-models/cordis.patch.yml`; the fallback in source is `DEFAULT_ALLOWLIST` in `lib/roster.js`. Profile configuration with the same name overrides both.
- **Denylist**: not a separate setting, but **every upstream model seen that is not on the allowlist**. It is stored at `~/.dsh/storages/trial-models/roster.json` (changeable via `config.stateFile`). Removing an id from the allowlist moves it back to the denylist on the next refresh.
- **New-model notices**: every refresh (startup, model discovery, every 30 minutes) compares the upstream catalog with previously seen ids. When a new model appears:
  - The log lists its id and name under `trial-models: N new upstream model(s)` and denies it by default;
  - The read-only endpoint `GET /api/trial-models/status` returns `allowlist` / `denylist` / `newlySeen` / `noLongerListed` / the full `upstream`;
  - Run `npm run check:roster` in a terminal to view the allowlist and denylist directly.

After reviewing a new model: if you consider it reliable, add its id to the allowlist; otherwise do nothing (it stays on the denylist).

### Notes

#### How it works

At startup it requests `GET {base}/models`, keeps only `isFree: true`, filters by `config.allowlist`, and only then registers the models on the `trial-models` lane. It refreshes every 30 minutes; a failed refresh keeps the previous catalog. Calls use `POST {base}/chat/completions`, OpenAI-compatible with SSE streaming. Model ids match upstream and are not hardcoded; allowing/rejecting a model is a configuration change with no release needed.

The default base is `https://ai-gateway.kilo.ai/api/v1`, falling back to `https://api.kilo.ai/api/gateway` on failure; override it with the `DSH_TRIAL_MODELS_KILO_BASE` environment variable.

#### Limitations

- Only the Kilo free pool is connected; it does not include OpenCode lanes, EAC, account channels, bring-your-own-key aggregation, dashboards, or a plugin marketplace.
- Free models are determined by upstream and may be added, removed, rate-limited, region-blocked, or taken offline at any time.
- Auto Free may route to upstreams that log prompts and outputs; **do not send sensitive content** (see [Using Kilo for Free](https://kilo.ai/docs/getting-started/using-kilo-for-free)).

#### Files

```text
trial-models/
├── package.json          # bundle declaration, ./icon, check:upstream
├── cordis.patch.yml      # host row + config.allowlist allowlist
├── index.js              # registers adapter / provider / discovery / status routes
├── lib/                  # gateway and SSE, isFree filter, roster ledger, model and streaming adapters
├── icon.svg
├── docs/screenshot.png
└── scripts/check-upstream.mjs
```

#### Self-check

Run in a terminal from the **plugin directory** (the folder containing `package.json`), not as a command inside Harness:

```bash
npm run check:upstream
```

It sends one upstream `GET /models`, prints the responding base, catalog line count, and number of free models, and exits non-zero if no free models are found. Use it to distinguish a plugin failure from an upstream change.

`npm run check:roster` only reads the local roster ledger and prints the allowlist / denylist / update time without network access.

### Support

If this saves you some time, you can buy me a coffee on Afdian:

<https://ifdian.net/order/create?plan_id=c6f22c14f15811f1b2d5525400c8052f>

### Acknowledgements

The implementation was written independently based on the public Kilo gateway behavior and does not copy code from `dsh-our-free-model`; upstream facts reference its [network and privacy boundaries](https://github.com/Ebony-Vinyl/dsh-our-free-model/blob/main/docs/privacy-and-network.md).
