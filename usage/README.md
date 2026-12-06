# usage

DeepSeek Harness 的输入框用量栏：一行读完缓存命中、花费与上下文占用；缓存与上下文按高低变色，花费单独一色。这一行本身是按钮，点开即可切换本会话的模型。

![状态栏与模型菜单](docs/screenshot.png)

GitHub：<https://github.com/qqiwei/dsh-plugins/tree/main/usage> ｜ 支持：[爱发电](https://ifdian.net/order/create?plan_id=c6f22c14f15811f1b2d5525400c8052f)

## 安装

在桌面 app 里：**Plugins → Add plugin**，在 *Package name or address* 里填 `github:qqiwei/dsh-plugins#path:/usage`。

地址的写法、`#path:` 的含义、一个仓库怎么放多个插件，见[仓库说明](../README.md#安装)。

安装后**完全退出并重开** Harness。之后只改 `client.js` 时，刷新窗口（`Cmd+R`）即可。

卸载：在 Plugins 列表里点该条目的 **Uninstall**。

## 使用

### 切换模型

- 整行就是按钮：点它弹出会话级模型菜单，宽度至少占输入框的一半、最多到整行；顶部固定 `All models in this session`，下面按 provider 分组列出模型（`DeepSeek Account` → `DeepSeek-V4.1-Flash` / `DeepSeek-V4-Pro`）。
- 选某个模型 = **真的切换这个会话的模型**，与输入框里的模型座位同源（`ctx.modelDirectories` / `selectModel`），下一次请求起按新单价计费。
- 选 `All models in this session` 只切视图，不动会话模型：行首出现 `all` 标记，数字回到整会话合计。

### 用量字段

```text
CACHE HIT: session 97.4% last ask 100%  COST: today ¥0 sess ¥0.22 sess today ¥0.22  CTX: 9.2% 1M
all  CACHE HIT: session 66.6% last ask 100%  COST: today ¥1.68 sess ¥12.16 sess today ¥1.68  CTX: 9.2% 1M
```

每行由三个子句组成，标题大写；`all` 只在整会话合计视图出现，平时没有：

| 类 | 别 | 数值 |
| --- | --- | --- |
| `CACHE HIT` | `session` | 当前会话（session）的累计缓存命中率 |
|  | `last ask` | 最近一次请求（last ask）的缓存命中率 |
| `COST` | `today` | 该模型今天在**所有会话**的花费 |
|  | `sess` | 该模型在**当前会话**（不限日期）的花费 |
|  | `sess today` | 该模型在当前会话**今天**的花费 |
| `CTX` | — | 最近一次请求的 prompt 占上下文窗口的比例；窗口容量 |

### 排版颜色

三套色板，各说一件事：

| 子句 | 颜色 | 规则 |
| --- | --- | --- |
| `CACHE HIT` | 绿 / 黄 / 红 | 会话命中率 ≥80% 绿，50–79.9% 黄，<50% 红 |
| `CTX` | 绿 / 黄 / 红 | 占用 ≤50% 绿，50–80% 黄，>80% 红 |
| `COST` | 橙（固定） | 金额是数量，不是好坏评分，所以不分级 |

- 阈值取自 [ds-usage](https://github.com/qqiwei/opencode-plugins/tree/main/ds-usage) 对 cache hit 的处理（80/50）；`CTX` 方向相反——窗口越满越接近危险。

## 说明

### 计价

来源：[DeepSeek pricing](https://api-docs.deepseek.com/zh-cn/quick_start/pricing/#:~:text=%E4%B8%8D%E6%94%AF%E6%8C%81-,%E4%BB%B7%E6%A0%BC,-(2))。大概如下所示（每百万 token 的人民币单价）：

| 项目 | Flash 空闲 | Flash 高峰 | Pro 空闲 | Pro 高峰 |
| --- | --- | --- | --- | --- |
| 缓存命中输入 | ¥0.02 | ¥0.04 | ¥0.15 | ¥0.30 |
| 未缓存输入 / 缓存写入 | ¥1.00 | ¥2.00 | ¥4.50 | ¥9.00 |
| 输出（含 reasoning） | ¥4.00 | ¥8.00 | ¥13.50 | ¥27.00 |

高峰为北京时间工作日 09:00–12:00、14:00–18:00，周末按空闲；法定节假日未单独识别。每条消息用它所属请求的模型单价计费，所以会话中途切换模型时，前后两段各按各的价。表里没有的模型（含第三方 provider）按 Flash 单价估算。

### 数据来源

Host 侧注册 `GET /api/usage/summary?session=<id>`，读取 `$DSH_HOME/sessions/*/*/session.v*.jsonl[.zstd]`：

- `assistant/message` 的 `data.usage` 累加 token，同时记入会话总和与 `request/header.config.model` 对应的模型切片；
- `request/context` 提供上下文窗口，`model/selection` 提供已选但尚未发请求的模型，`event.time` 决定自然日与峰谷；
- 只扫描今天写过的会话；当前会话每次轮询重读，其余按 mtime + 60 秒缓存。

不调用模型，不消耗 token。

### 限制

- 金额为估算，以 DeepSeek 账单为准。
- `CTX` 取最近一次请求的 prompt 数除以窗口，流式生成时最多滞后一个轮询周期。
- 状态栏只出现在已有会话的输入框下方；欢迎页没有这一行。
- 隐藏内置胶囊依赖 dock 的 DOM 结构（`display: contents` 的 slot 容器），Harness 大改布局时可能需要跟着调整。
- 条目标识为 `usage-bar`；`activity` 与 `usage` 已被内置胶囊占用，同一个 list slot 里 id 重复会导致界面无法启动。

### 文件

```text
usage/
├── package.json        # bundle + client 声明
├── cordis.patch.yml    # 插入 Host 插件行
├── index.js            # Host：/api/usage/summary 路由
├── lib/summary.js      # 会话扫描、日志折叠、峰谷计价
├── client.js           # 浏览器端：composer dock 状态栏
├── locale/             # en.json / zh.json
├── icon.svg
└── docs/screenshot.png
```

### 自定义

排版只在一处：`client.js` 里标着 `usage: the line` 的一段和 `BAR_STYLE`，其余代码不读排版。

- 一行 = 若干子句，按数组顺序画。子句 `{ key, label, tone, items }`：`tone` 取 `good` / `warn` / `bad` / `cost`，只染这一子句的数字；`items` 每项 `[词, 数值, 单位?]`，词与单位可省，`null` 项自动不显示。
- 子句内一个空格、子句间两个空格、标题后 `: `，对应同一段顶部的 `SEP_ITEM` / `SEP_GROUP` / `COLON`；想换成 `|` 或逗号改这里。
- 文字（`cache hit` / `session` / `sess` / `last ask` / `today` / `ctx` / `all`）在 `client.js` 顶部的 `en`、`zh` 两张表里，写小写，大写是 CSS 做的。
- 字号与配色在 `BAR_STYLE`：`.u-group` 标题、`.u-label` 词、`.u-value` 数值、`.u-unit` 单位、`.u-punct` 冒号、`.u-scope` 的 `all` 标记；三套色板是 `--usage-good/warn/bad/cost`。

改完刷新窗口（`Cmd+R`）；整行消失基本是这段 JS 语法错了，Console 里会有报错。

## 支持

如果它省了你一点时间，可以在爱发电请我喝杯咖啡：

<https://ifdian.net/order/create?plan_id=c6f22c14f15811f1b2d5525400c8052f>

## 致谢

形态参考 [opencode-plugins/ds-usage](https://github.com/qqiwei/opencode-plugins/tree/main/ds-usage)。
