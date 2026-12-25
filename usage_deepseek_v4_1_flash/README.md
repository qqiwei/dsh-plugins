# usage_deepseek_v4_1_flash

[中文](#中文) | [English](#english)

## 中文

DeepSeek Harness 的 DeepSeek V4.1 Flash 专用用量栏：**仅当会话当前选择的模型是 DeepSeek V4.1 Flash 时**才接管输入框下方的统计行，显示缓存命中、DeepSeek API key 花费与上下文占用，行首带峰谷时段标签。选择其他模型时本插件完全隐藏，Harness 原有的统计行原样恢复。花费只统计 DeepSeek 自家 API key（日志里的 `deepseek-account`）产生的用量，试用/免费池与标题生成模型一律不计。

![输入框下方的用量状态栏：OFFPEAK 绿底标签、CACHE HIT / COST / CONTEXT](docs/screenshot.png)

GitHub：<https://github.com/qqiwei/dsh-plugins/tree/main/usage_deepseek_v4_1_flash> ｜ 支持：[爱发电](https://ifdian.net/order/create?plan_id=c6f22c14f15811f1b2d5525400c8052f)

### 安装

在桌面 app 里：**Plugins → Add plugin**，在 *Package name or address* 里填 `github:qqiwei/dsh-plugins#path:/usage_deepseek_v4_1_flash`。

地址的写法、`#path:` 的含义、一个仓库怎么放多个插件，见[仓库说明](../README.md#2-安装插件的方式)。

安装后**完全退出并重开** Harness。之后只改 `client.js` 时，刷新窗口（`Cmd+R`）即可。

卸载：在 Plugins 列表里点该条目的 **Uninstall**。

### 使用

#### 什么时候显示

- 会话当前选择的模型是 DeepSeek V4.1 Flash（`deepseek-flash` / `deepseek-v4.1-flash` / 带日期后缀的版本都算），并且走 DeepSeek 自家 API key provider（`deepseek-account`）时，才显示本插件这一行。
- 选到别的模型（如 `DeepSeek-V4-Pro`、Kilo free 池里的模型），本插件不渲染任何内容，隐藏内置胶囊的 CSS 也同时失效，Harness 原有的 activity / context / usage 胶囊照常出现。
- 判断依据是会话级模型选择（`modelDirectories` 的实时选择，回退到 Host 日志里的 `model/selection`），切换后下一次刷新就会生效，不需要重开窗口。

#### 切换模型

- 整行就是按钮：点它弹出会话级模型菜单，宽度至少占输入框的一半、最多到整行；顶部固定 `All models in this session`，下面按 provider 分组列出模型（`DeepSeek Account` → `DeepSeek-V4.1-Flash` / `DeepSeek-V4-Pro`）。
- 选某个模型 = **真的切换这个会话的模型**，与输入框里的模型座位同源（`ctx.modelDirectories` / `selectModel`），下一次请求起按新单价计费。
- 选 `All models in this session` 只切视图，不动会话模型：行首出现 `all` 标记，数字回到整会话合计。

#### 用量字段

```text
OFFPEAK  CACHE HIT: session 97.4% last ask 100%    COST: today 0 session ¥0.22 session today ¥0.22    CONTEXT: 9.2% 1M
OFFPEAK  CACHE HIT: session 5.3% last ask 10%    TOKENS: today 24.3K session 24.3K session today 24.3K    CONTEXT: 4.7% 256K
OFFPEAK  all  CACHE HIT: session 66.6% last ask 100%    COST: today ¥1.68 session ¥12.16 session today ¥1.68    CONTEXT: 9.2% 1M
PEAK  CACHE HIT: session 0% last ask 0%    COST: today 0 session 0 session today 0    CONTEXT: 0% 1M
```

每行以时段标签开头：`OFFPEAK` 绿底、`PEAK` 红底，标的是**当前** DeepSeek 计费时段（北京时间工作日 09–12 / 14–18 为高峰，其余含周末为平峰），不是历史花费的分级。后面是三个子句，顺序固定为 `CACHE HIT` → `COST` / `TOKENS` → `CONTEXT`，标题大写；`all` 只在整会话合计视图出现，平时没有。最后一行是新会话：还没有任何请求时三个子句照样显示，缓存命中与上下文占用都是 `0%`，窗口容量照常显示。

| 类 | 别 | 数值 |
| --- | --- | --- |
| `COST` / `TOKENS` | `today` | 该模型今天在**所有会话**的花费 / token 总量 |
|  | `session` | 该模型在**当前会话**（不限日期）的花费 / token 总量 |
|  | `session today` | 该模型在当前会话**今天**的花费 / token 总量 |
| `CACHE HIT` | `session` | 当前会话（session）的累计缓存命中率 |
|  | `last ask` | 最近一次请求（last ask）的缓存命中率 |
| `CONTEXT` | — | 最近一次请求的 prompt 占上下文窗口的比例；窗口容量 |

首个子句在 `auto` 模式下按模型是否有单价选 `COST` / `TOKENS`；本插件只统计 API key 用量，非 API key 的 token 根本不会进入快照。token 按大小自动选 K / M 单位。两个读数共用同样的三个时间范围，切换模型时子句位置不变。模型 id 先归一化再匹配：`deepseek-flash`、`deepseek-v4.1-flash`、`deepseek-v4.1-flash-1214`、`DeepSeek V4.1 Flash 1214` 都算同一个 Flash；加新的日期版本不需要改配置。

#### 排版颜色

三套色板，各说一件事：

| 子句 | 颜色 | 规则 |
| --- | --- | --- |
| `OFFPEAK` / `PEAK` | 绿底 / 红底 | 当前计费时段，高峰用扎眼的红色；读到的是当前时刻，不累计算过的窗口 |
| `COST` / `TOKENS` | 橙（固定） | 都是数量，不是好坏评分，所以不分级 |
| `CACHE HIT` | 绿 / 黄 / 红 | 会话命中率 ≥80% 绿，50–79.9% 黄，<50% 红 |
| `CONTEXT` | 绿 / 黄 / 红 | 占用 ≤50% 绿，50–80% 黄，>80% 红 |

- 阈值取自 [usage_deepseek_v4_1_flash](https://github.com/qqiwei/opencode-plugins/tree/main/usage_deepseek_v4_1_flash) 对 cache hit 的处理（80/50）；`CONTEXT` 方向相反——窗口越满越接近危险。
- 新会话没有命中率样本时，`CACHE HIT` 的两个 `0%` 用中性色，不判成「差」；等第一次请求给出真实比例再分级。`CONTEXT` 的 `0%` 按占用为 0 判绿。

### 说明

#### 计价

来源：[DeepSeek pricing](https://api-docs.deepseek.com/zh-cn/quick_start/pricing/#:~:text=%E4%B8%8D%E6%94%AF%E6%8C%81-,%E4%BB%B7%E6%A0%BC,-(2))。大概如下所示（每百万 token 的人民币单价）：

| 项目 | Flash 空闲 | Flash 高峰 | Pro 空闲 | Pro 高峰 |
| --- | --- | --- | --- | --- |
| 缓存命中输入 | ¥0.02 | ¥0.04 | ¥0.15 | ¥0.30 |
| 未缓存输入 / 缓存写入 | ¥1.00 | ¥2.00 | ¥4.50 | ¥9.00 |
| 输出（含 reasoning） | ¥4.00 | ¥8.00 | ¥13.50 | ¥27.00 |

高峰为北京时间工作日 09:00–12:00、14:00–18:00，周末按空闲；法定节假日未单独识别。这张表是插件自带的**默认价格配置**，可以按下面的方法覆盖。每条消息用它所属请求的模型单价计费，所以会话中途切换模型时，前后两段各按各的价。V4.1 Flash 的 1017 与 1214 日期版本归一化成同一个模型，共用这份单价。

**只有 DeepSeek 自家 API key（日志 provider `deepseek-account`，也接受 `deepseek` / `deepseek-api*` / `deepseek-key`）的请求会进入统计**：花费、token、缓存与上下文都只算这一部分。试用/免费池（如 `trial-models`）和标题生成用的模型完全排除，即使它们和 Flash 在同一个会话里交替出现。价目表里没有的 API-key 模型不计金额，`auto` 模式下显示为 token 消耗量。

#### 配置

插件配置用 Cordis 的条目 `config`，在 profile 的 `cordis.patch.yml` 里改 `usage` 那一条即可（本机是 `~/.dsh/profiles/desktop/cordis.patch.yml`；插件自己的 `usage_deepseek_v4_1_flash/cordis.patch.yml` 只是安装时的默认值）：

```yaml
- id: usage
  name: "@local/usage-deepseek-v4-1-flash"
  config:
    metric: auto   # auto | cost | tokens
    prices:        # 单价表：每百万 token 的人民币单价
      deepseek-v4.1-flash:
        off:  { hit: 0.02, miss: 1, out: 4 }
        peak: { hit: 0.04, miss: 2, out: 8 }
      my-model: { hit: 0, miss: 0.5, out: 1 }  # 不区分峰谷的简写
      deepseek-v4-pro: null                    # 移除内置默认单价
```

- `prices` 就是价格配置：键是模型 id，值给出 `hit`（缓存命中输入）、`miss`（未缓存输入与缓存写入）、`out`（输出）的单价。示例里的 `deepseek-v4.1-flash` 和内置的 `deepseek-flash`、`deepseek-v4.1-flash-1214` 会归一化成同一个键，共用一份价格；写新日期版本不需要另加一行。
- 内置的 Flash / Pro 单价只是**默认配置值**，`prices` 按归一化后的 id 覆盖；`null` / `false` 移除某个默认项。`hit` / `miss` / `out` 可以省略，缺项按 `0` 计；也可以只写 `off` 或只写 `peak`，另一时段按 `0` 计。单价写成 `0` 仍然算「有单价配置」，显示金额（新会话是 `0`），不会回退到 token。
- **有单价按金额展示，没有单价配置就按 token 量展示**：没有单价的模型（例如 Kilo free 池）不估算金额，`auto` 模式显示 `TOKENS`，代码不会借用 Flash 单价。
- `metric`：`auto`（默认）按是否有单价选择 `COST` 或 `TOKENS`；`cost` 所有模型都显示金额，没有单价的模型记 `0`；`tokens` 所有模型都显示 token 消耗量，完全不显示金额。

改 Host 侧配置需要**完全退出并重开 Harness**；只改 `client.js` 的话 `Cmd+R` 即可。

#### 数据来源

Host 侧注册 `GET /api/usage/summary?session=<id>`，读取 `$DSH_HOME/sessions/*/*/session.v*.jsonl[.zstd]`：

- `assistant/message` 的 `data.usage` 累加 token，同时记入会话总和与 `request/header.config.model` 对应的模型切片；只计入 `request/header.config.provider` 为 DeepSeek API key 的请求，回退到 `model/selection.data.provider`；
- `request/context` 提供上下文窗口，`model/selection` 提供已选但尚未发请求的模型，`event.time` 决定自然日与峰谷；
- 只扫描今天写过的会话；目录列表缓存 15 秒，但每次请求都会重新 stat 各会话日志的 mtime，日志一变下一次轮询就重算，静止会话不重读。当前会话每次请求强制重算。
- `CONTEXT` 的窗口容量来自日志里的 `request/context.contextWindow`（实测值，如 DeepSeek 的 1048576），按模型惯用写法显示（`128K` / `1M` / `200K`：能被 1024 整除时用二进制基准，否则用十进制）。全新会话还没有请求事件，浏览器端用 `DEFAULT_CONTEXT_WINDOW` 这个常量占位，保证容量始终有显示；它代表 DeepSeek 官方 1M 窗口，不代表 Kilo free 等第三方模型的真实宽度。

不调用模型，不消耗 token。

#### 刷新

浏览器端只有一条轮询链，间隔随数据变化自适应：

| 状态 | 间隔 |
| --- | --- |
| 快照正在变化（请求流式生成、切换模型） | 5 秒 |
| 平静 30 秒以上 | 15 秒 |
| 平静 2 分钟以上 | 60 秒 |
| 窗口隐藏 | 暂停，回到前台立即刷新 |
| Host 连续失败 | 15 秒起指数退避，上限 120 秒 |

会话 store 里当前会话的记录一旦变化（消息、token、模型选择），下一次读取就会被提前，节流 1 秒；若宿主使用可变 store、始终返回同一对象引用，则自动退回上面的轮询节奏，功能不受影响。多条触发合并成一次请求，不会出现并行的轮询链。周期按墙钟计算，请求耗时不会让间隔越滚越长。Host 侧按会话日志 mtime 判断新鲜度，因此 `today` 汇总不再被目录列表缓存卡住。

#### 限制

- 金额为估算，以 DeepSeek 账单为准；没有单价的模型只给 token 数，不给金额。
- `CONTEXT` 取最近一次请求的 prompt 数除以窗口；流式生成期间按活跃期最短 5 秒的节奏更新，请求落盘后由会话 store 变化提前触发一次读取。没有请求时占用显示 `0%`，窗口显示 `DEFAULT_CONTEXT_WINDOW`（见上）。
- 三个子句常驻：`CACHE HIT` / `COST` / `TOKENS` / `CONTEXT` 不因空数据消失，缺数据时统一显示 `0`（金额零值不带 `¥`，即 `0` / `0` / `0%`）。宿主未返回当前会话（`session: null`）时同样按 0 渲染，不会漏掉子句。
- 状态栏只出现在已有会话、且当前模型为 DeepSeek V4.1 Flash（API key）时；欢迎页与其他模型的会话没有这一行，走 Harness 原有胶囊。
- 隐藏/恢复内置胶囊依赖 dock 的 DOM 结构和 CSS `:has()`（`:has([data-usage-bar])` 有我们的行才隐藏，没有就恢复）；Harness 大改布局时可能需要跟着调整。
- 条目标识为 `usage-bar`；`activity` 与 `usage` 已被内置胶囊占用，同一个 list slot 里 id 重复会导致界面无法启动。包内 locale 命名空间与 Host 路由沿用 `usage`，不参与改名，避免打断这些内部约定。

#### 文件

```text
usage_deepseek_v4_1_flash/
├── package.json        # bundle + client 声明
├── cordis.patch.yml    # 插入 Host 插件行与默认配置
├── index.js            # Host：/api/usage/summary 路由
├── lib/summary.js      # 会话扫描、日志折叠、峰谷计价
├── client.js           # 浏览器端：composer dock 状态栏
├── locale/             # en.json / zh.json
├── icon.svg
└── docs/screenshot.png
```

#### 自定义

排版只在一处：`client.js` 里标着 `usage: the line` 的一段和 `BAR_STYLE`，其余代码不读排版。

- 显示条件在 `client.js` 的 `isFlashOnApiKey()`：当前模型归一化成 `deepseek-flash` 且 provider 是 DeepSeek API key 才渲染，否则 `StatusBar` 返回 `null`。Host 侧 `lib/summary.js` 的 `isDeepSeekApiProvider()` 决定哪些请求计入统计。
- 行首标签在 `StatusBar` 的 `nodes` 里，调 `isPeakNow()` 决定 `OFFPEAK`（绿）还是 `PEAK`（红）。一行 = 若干子句，按 `groups.push(…)` 的数组顺序画，当前是 `CACHE HIT` → `COST` → `CONTEXT`；想换回去移动对应的 push 块即可。子句 `{ key, label, tone, items }`：`tone` 取 `good` / `warn` / `bad` / `cost`，只染这一子句的数字；`items` 每项 `[词, 数值, 单位?]`，词与单位可省，`null` 项自动不显示。三个子句都无条件 push，空值由 `0` 兜底，不再靠 `null` 隐藏整段。
- 子句内一个空格、子句间四个空格（两个词间宽度，让中间的 `COST` 与左右两部分明显分开）、标题后 `: `，对应同一段顶部的 `SEP_ITEM` / `SEP_GROUP` / `COLON`；想换成 `|` 或逗号改这里。
- 文字（`cache hit` / `session` / `session today` / `last ask` / `today` / `context` / `all` / `offpeak` / `peak`）在 `client.js` 顶部的 `en`、`zh` 两张表里，写小写，大写是 CSS 做的。
- 字号与配色在 `BAR_STYLE`：`.u-group` 标题、`.u-label` 词、`.u-value` 数值、`.u-unit` 单位、`.u-punct` 冒号、`.u-scope` 的 `all` 标记；三套色板是 `--usage-good/warn/bad/cost`。
- 轮询节奏在 `client.js` 顶部的 `POLL_ACTIVE_MS` / `POLL_IDLE_MS` / `POLL_QUIET_MS` / `SETTLE_MS` / `EVENT_MIN_GAP_MS`；空会话的窗口占位常量是 `DEFAULT_CONTEXT_WINDOW`；Host 侧缓存在 `lib/summary.js` 的 `LISTING_TTL_MS` / `FOLD_TTL_MS`。

改完刷新窗口（`Cmd+R`）；整行消失基本是这段 JS 语法错了，Console 里会有报错。

### 支持

如果它省了你一点时间，可以在爱发电请我喝杯咖啡：

<https://ifdian.net/order/create?plan_id=c6f22c14f15811f1b2d5525400c8052f>

### 致谢

形态参考 [opencode-plugins/usage_deepseek_v4_1_flash](https://github.com/qqiwei/opencode-plugins/tree/main/usage_deepseek_v4_1_flash)。

---

## English

A dedicated usage bar for DeepSeek V4.1 Flash in DeepSeek Harness: **only when the session's current model is DeepSeek V4.1 Flash** does it take over the statistics row below the composer, showing cache hit, DeepSeek API-key cost, and context occupancy, led by a peak/off-peak badge. When another model is selected, this plugin hides completely and the harness's original statistics row is restored. Cost counts only usage generated by the DeepSeek API key (provider `deepseek-account` in logs); trial/free pools and title-generation models are excluded.

![Usage status bar below the composer: green OFFPEAK badge and CACHE HIT / COST / CONTEXT figures](docs/screenshot.png)

GitHub: <https://github.com/qqiwei/dsh-plugins/tree/main/usage_deepseek_v4_1_flash> ｜ Support: [Afdian](https://ifdian.net/order/create?plan_id=c6f22c14f15811f1b2d5525400c8052f)

### Installation

In the desktop app, open **Plugins → Add plugin** and enter `github:qqiwei/dsh-plugins#path:/usage_deepseek_v4_1_flash` in *Package name or address*.

For how addresses work, what `#path:` means, and how to host multiple plugins in one repository, see the [repository guide](../README.md#2-how-to-install-plugins).

After installing, **fully quit and reopen** Harness. After that, when only `client.js` changes, refreshing the window (`Cmd+R`) is enough.

Uninstall: click **Uninstall** on the plugin's entry in the Plugins list.

### Usage

#### When it appears

- The bar appears only when the session's current model is DeepSeek V4.1 Flash (`deepseek-flash` / `deepseek-v4.1-flash` / dated variants all match) and uses the DeepSeek API-key provider (`deepseek-account`).
- When another model is selected (such as `DeepSeek-V4-Pro` or a model from the Kilo free pool), this plugin renders nothing. The CSS that hides the built-in pills is also disabled, so the harness's activity / context / usage pills appear as usual.
- Detection uses the session-level model selection (the live selection from `modelDirectories`, falling back to `model/selection` in the host log). A model switch takes effect on the next refresh without reopening the window.

#### Switching models

- The entire row is a button: clicking it opens a session-level model menu, at least half the composer width and up to the full row. `All models in this session` is fixed at the top, followed by models grouped by provider (`DeepSeek Account` → `DeepSeek-V4.1-Flash` / `DeepSeek-V4-Pro`).
- Selecting a model **actually switches the session's model**. It shares the same source as the model seat in the composer (`ctx.modelDirectories` / `selectModel`), and the next request is billed at the new model's price.
- Selecting `All models in this session` only changes the view and does not change the session model: an `all` marker appears at the start of the row and the figures show totals for the whole session.

#### Usage fields

```text
OFFPEAK  CACHE HIT: session 97.4% last ask 100%    COST: today 0 session ¥0.22 session today ¥0.22    CONTEXT: 9.2% 1M
OFFPEAK  CACHE HIT: session 5.3% last ask 10%    TOKENS: today 24.3K session 24.3K session today 24.3K    CONTEXT: 4.7% 256K
OFFPEAK  all  CACHE HIT: session 66.6% last ask 100%    COST: today ¥1.68 session ¥12.16 session today ¥1.68    CONTEXT: 9.2% 1M
PEAK  CACHE HIT: session 0% last ask 0%    COST: today 0 session 0 session today 0    CONTEXT: 0% 1M
```

Each line starts with a tariff badge: `OFFPEAK` on green or `PEAK` on red, showing the **current** DeepSeek billing window (weekdays in Beijing time 09–12 / 14–18 are peak; all other times, including weekends, are off-peak). It is not a grade of historical spending. Three clauses follow in a fixed order: `CACHE HIT` → `COST` / `TOKENS` → `CONTEXT`, with uppercase headings. `all` appears only in the whole-session view. The last example is a new session: before any request, all three clauses still show, cache hit and context occupancy both read `0%`, and the window capacity still shows.

| Group | Label | Value |
| --- | --- | --- |
| `COST` / `TOKENS` | `today` | Cost / total tokens for this model today across **all sessions** |
|  | `session` | Cost / total tokens for this model in the **current session** (any date) |
|  | `session today` | Cost / total tokens for this model in the current session **today** |
| `CACHE HIT` | `session` | Cumulative cache hit rate of the current session |
|  | `last ask` | Cache hit rate of the most recent request (last ask) |
| `CONTEXT` | — | Share of the context window used by the most recent request's prompt; window capacity |

In `auto` mode the first clause picks `COST` or `TOKENS` depending on whether the model has configured prices. This plugin counts only API-key usage; non-API-key tokens never enter the snapshot. Token counts choose K / M units automatically. Both readings share the same three time scopes, and the clause position stays fixed when switching models. Model ids are normalized before matching: `deepseek-flash`, `deepseek-v4.1-flash`, `deepseek-v4.1-flash-1214`, and `DeepSeek V4.1 Flash 1214` all count as the same Flash model; adding a new dated version requires no configuration change.

#### Colors and layout

Three color schemes, each expressing one thing:

| Clause | Color | Rule |
| --- | --- | --- |
| `OFFPEAK` / `PEAK` | Green / red background | Current billing window; peak uses an eye-catching red. Read at the current moment, not accumulated over past windows |
| `COST` / `TOKENS` | Orange (fixed) | Quantities, not quality scores, so they are never graded |
| `CACHE HIT` | Green / yellow / red | Session hit rate ≥80% green, 50–79.9% yellow, <50% red |
| `CONTEXT` | Green / yellow / red | Occupancy ≤50% green, 50–80% yellow, >80% red |

- Thresholds follow the cache-hit handling in [usage_deepseek_v4_1_flash](https://github.com/qqiwei/opencode-plugins/tree/main/usage_deepseek_v4_1_flash) (80/50); `CONTEXT` goes the opposite way — the fuller the window, the closer to danger.
- When a new session has no hit-rate sample yet, the two `0%` values in `CACHE HIT` stay neutral instead of being graded "bad"; grading starts once the first request provides a real ratio. `CONTEXT` grades `0%` green as zero occupancy.

### Notes

#### Pricing

Source: [DeepSeek pricing](https://api-docs.deepseek.com/zh-cn/quick_start/pricing/#:~:text=%E4%B8%8D%E6%94%AF%E6%8C%81-,%E4%BB%B7%E6%A0%BC,-(2)). Approximate prices in CNY per million tokens:

| Item | Flash off-peak | Flash peak | Pro off-peak | Pro peak |
| --- | --- | --- | --- | --- |
| Cache-hit input | ¥0.02 | ¥0.04 | ¥0.15 | ¥0.30 |
| Uncached input / cache write | ¥1.00 | ¥2.00 | ¥4.50 | ¥9.00 |
| Output (including reasoning) | ¥4.00 | ¥8.00 | ¥13.50 | ¥27.00 |

Peak windows are weekdays in Beijing time 09:00–12:00 and 14:00–18:00; weekends count as off-peak. Statutory holidays are not detected separately. This table is the plugin's **default price configuration** and can be overridden as described below. Each message is billed using the unit price of the model on its request, so if the model changes mid-session, earlier and later messages use their own prices. V4.1 Flash date versions 1017 and 1214 normalize to the same model and share this price table.

**Only requests using the DeepSeek API key (log provider `deepseek-account`; `deepseek` / `deepseek-api*` / `deepseek-key` are also accepted) enter the statistics**: cost, tokens, cache, and context all cover only this portion. Trial/free pools (such as `trial-models`) and title-generation models are excluded completely, even when they alternate with Flash in the same session. API-key models without a price entry contribute no money; in `auto` mode they are shown as token consumption.

#### Configuration

Plugin configuration lives in the Cordis `config` entry for `usage` in the profile's `cordis.patch.yml` (usually `~/.dsh/profiles/desktop/cordis.patch.yml`; the plugin's own `usage_deepseek_v4_1_flash/cordis.patch.yml` contains only the default values used at install time):

```yaml
- id: usage
  name: "@local/usage-deepseek-v4-1-flash"
  config:
    metric: auto   # auto | cost | tokens
    prices:        # price table: CNY per million tokens
      deepseek-v4.1-flash:
        off:  { hit: 0.02, miss: 1, out: 4 }
        peak: { hit: 0.04, miss: 2, out: 8 }
      my-model: { hit: 0, miss: 0.5, out: 1 }  # shorthand without peak/off-peak split
      deepseek-v4-pro: null                    # remove a built-in default price
```

- `prices` is the price configuration: keys are model ids, values provide unit prices for `hit` (cache-hit input), `miss` (uncached input and cache writes), and `out` (output). `deepseek-v4.1-flash` in the example and the built-in `deepseek-flash` / `deepseek-v4.1-flash-1214` normalize to the same key and share one price; a new dated version does not need an extra row.
- The built-in Flash / Pro prices are only **defaults**; `prices` overrides by normalized id, and `null` / `false` removes a default entry. `hit` / `miss` / `out` may be omitted and default to `0`; you may also provide only `off` or only `peak`, with the other window counting as `0`. A price of `0` still counts as a configured price and shows money (a new session shows `0`) instead of falling back to tokens.
- **With a price, show money; without a price, show token volume**: models without a configured price (for example Kilo free pool models) are never estimated in money; `auto` mode shows `TOKENS` and the code never borrows Flash prices.
- `metric`: `auto` (default) chooses `COST` or `TOKENS` based on whether a price exists; `cost` shows money for every model and records `0` for models without a price; `tokens` shows token consumption for every model and never shows money.

Host-side configuration changes require **fully quitting and reopening** Harness; changes to `client.js` alone only need `Cmd+R`.

#### Data sources

The host side registers `GET /api/usage/summary?session=<id>` and reads `$DSH_HOME/sessions/*/*/session.v*.jsonl[.zstd]`:

- `data.usage` in `assistant/message` accumulates tokens into both the session total and the model slice keyed by `request/header.config.model`; only requests whose `request/header.config.provider` is a DeepSeek API key are counted, falling back to `model/selection.data.provider`;
- `request/context` provides the context window, `model/selection` provides a selected model that has not sent a request yet, and `event.time` determines the calendar day and peak/off-peak window;
- Only sessions written today are scanned. The directory listing is cached for 15 seconds, but every request re-stats each session log's mtime; when a log changes, the next poll recomputes it, and quiet sessions are not reread. The current session is always recomputed on every request.
- The `CONTEXT` window capacity comes from `request/context.contextWindow` in logs (the measured value, such as 1048576 for DeepSeek) and is displayed in the usual model notation (`128K` / `1M` / `200K`: binary base when divisible by 1024, otherwise decimal). A brand-new session has no request events yet, so the browser uses the `DEFAULT_CONTEXT_WINDOW` constant as a placeholder to keep capacity visible; it represents DeepSeek's official 1M window, not the actual width of third-party models such as Kilo free.

The plugin does not call models or consume tokens.

#### Refresh

The browser has a single polling chain whose interval adapts to the data:

| State | Interval |
| --- | --- |
| Snapshot is changing (streaming request, model switch) | 5 seconds |
| Quiet for 30+ seconds | 15 seconds |
| Quiet for 2+ minutes | 60 seconds |
| Window hidden | Paused; refreshes immediately when returning to foreground |
| Consecutive host failures | Exponential backoff from 15 seconds, capped at 120 seconds |

When the current session's record in the session store changes (message, token, model selection), the next read is advanced, throttled to 1 second. If the host uses a mutable store that always returns the same object reference, the plugin falls back to the polling cadence above with no functional impact. Multiple triggers coalesce into one request, so there are never parallel polling chains. Periods are measured by wall clock, so request latency does not stretch intervals. The host uses session log mtime to judge freshness, so the `today` summary is no longer stuck behind the directory listing cache.

#### Limitations

- Amounts are estimates; refer to the DeepSeek bill. Models without a price only show token counts, not money.
- `CONTEXT` divides the most recent request's prompt token count by the window. During streaming it updates at an active interval of 5 seconds minimum; once the request is persisted, a session-store change triggers a read early. With no requests, occupancy shows `0%` and the window shows `DEFAULT_CONTEXT_WINDOW` (see above).
- All three clauses are always present: `CACHE HIT` / `COST` / `TOKENS` / `CONTEXT` never disappear for lack of data; missing data renders as `0` (zero money has no `¥`, i.e. `0` / `0` / `0%`). When the host does not return the current session (`session: null`), it likewise renders as zero and never drops a clause.
- The status bar appears only in an existing session whose current model is DeepSeek V4.1 Flash (API key); the welcome page and sessions with other models have no such row and use the harness's original pills.
- Hiding/restoring the built-in pills relies on the dock's DOM structure and CSS `:has()` (`:has([data-usage-bar])` hides them only when our row exists; otherwise they are restored). Major layout changes in Harness may require adjustments.
- The entry id is `usage-bar`; `activity` and `usage` are taken by the built-in pills, and duplicate ids in the same list slot prevent the UI from starting. The bundle's locale namespace and host route keep the name `usage` and are not renamed, to avoid breaking these internal conventions.

#### Files

```text
usage_deepseek_v4_1_flash/
├── package.json        # bundle + client declaration
├── cordis.patch.yml    # inserts the host plugin row and default config
├── index.js            # host: /api/usage/summary route
├── lib/summary.js      # session scan, log folding, peak/off-peak pricing
├── client.js           # browser side: composer dock status bar
├── locale/             # en.json / zh.json
├── icon.svg
└── docs/screenshot.png
```

#### Customization

Layout lives in one place: the block marked `usage: the line` and `BAR_STYLE` in `client.js`; no other code reads layout.

- The render condition is `isFlashOnApiKey()` in `client.js`: render only when the current model normalizes to `deepseek-flash` and the provider is a DeepSeek API key; otherwise `StatusBar` returns `null`. On the host side, `isDeepSeekApiProvider()` in `lib/summary.js` decides which requests count.
- The leading badge is built in `StatusBar`'s `nodes`, where `isPeakNow()` picks `OFFPEAK` (green) or `PEAK` (red). One line = a list of clauses drawn in the order of `groups.push(…)`, currently `CACHE HIT` → `COST` → `CONTEXT`; to reorder, move the corresponding push block. A clause is `{ key, label, tone, items }`: `tone` is `good` / `warn` / `bad` / `cost` and colors only that clause's numbers; each `items` entry is `[word, value, unit?]`, with word and unit optional and `null` items hidden automatically. All three clauses are always pushed, with `0` as the fallback, instead of hiding a whole clause with `null`.
- One space inside a clause, four spaces between clauses (two word-space widths, so the middle `COST` is clearly separated from its neighbors), and `: ` after a heading correspond to `SEP_ITEM` / `SEP_GROUP` / `COLON` at the top of that section; change them there to use `|` or commas.
- Text (`cache hit` / `session` / `session today` / `last ask` / `today` / `context` / `all` / `offpeak` / `peak`) lives in the `en` and `zh` tables at the top of `client.js` in lowercase; uppercasing is done by CSS.
- Font sizes and colors live in `BAR_STYLE`: `.u-group` heading, `.u-label` word, `.u-value` value, `.u-unit` unit, `.u-punct` colon, `.u-scope` `all` marker; the three color sets are `--usage-good/warn/bad/cost`.
- Polling cadence lives in `POLL_ACTIVE_MS` / `POLL_IDLE_MS` / `POLL_QUIET_MS` / `SETTLE_MS` / `EVENT_MIN_GAP_MS` at the top of `client.js`; the empty-session window placeholder is `DEFAULT_CONTEXT_WINDOW`; host caching lives in `LISTING_TTL_MS` / `FOLD_TTL_MS` in `lib/summary.js`.

After editing, refresh the window (`Cmd+R`). If the whole row disappears, it is almost always a JS syntax error in this block; check the Console for the error.

### Support

If this saves you some time, you can buy me a coffee on Afdian:

<https://ifdian.net/order/create?plan_id=c6f22c14f15811f1b2d5525400c8052f>

### Acknowledgements

Inspired by the layout of [opencode-plugins/usage_deepseek_v4_1_flash](https://github.com/qqiwei/opencode-plugins/tree/main/usage_deepseek_v4_1_flash).
