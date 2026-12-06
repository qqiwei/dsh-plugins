# trial-models

给 DeepSeek Harness 加一个极简 provider：把 [Kilo AI 公共网关](https://kilo.ai) 的免费池注册成 `trial-models` 车道。不需要账号、Key、登录态，也没有浏览器界面。

<a href="./docs/screenshot.png"><img src="./docs/screenshot.png" width="900" alt="模型选择器搜索 free，展开 Trial models (Kilo free) 分组，列出 Auto Free、OpenRouter Free Models Router 等模型"></a>

GitHub：<https://github.com/qqiwei/dsh-plugins/tree/main/trial-models> ｜ 支持：[爱发电](https://ifdian.net/order/create?plan_id=c6f22c14f15811f1b2d5525400c8052f)

## 安装

在桌面 app 里：**Plugins → Add plugin**，在 *Package name or address* 里填：

```text
github:qqiwei/dsh-plugins#path:/trial-models
```

要锁版本就把完整提交哈希挂在 `#` 后面：`github:qqiwei/dsh-plugins#<sha>&path:/trial-models`。地址和 `#path:` 的含义见[仓库说明](../README.md#安装)。

安装后**完全退出并重开** Harness。之后只改插件源码时，刷新窗口（`Cmd+R`）即可。

## 使用

不需要在 Settings 里添加 provider。重开 Harness 后，在输入框上方的**模型选择器**里搜索 `free`，展开 **Trial models (Kilo free)**，选 `kilo-auto/free` 等模型即可；列表随上游变化。

看不到分组时：确认插件已启用并完全重开过 Harness，再跑一次 `npm run check:upstream`；仍不行就把日志里 `trial-models:` 开头的告警贴给作者。

## 说明

### 怎么工作

启动时拉 `GET {base}/models`，只留 `isFree: true` 注册到 `trial-models` 车道，每 30 分钟刷新，刷新失败保留上一份清单。调用走 `POST {base}/chat/completions`，OpenAI 兼容、SSE 流式。模型 id 与上游一致、不硬编码，所以增减模型不用发版；要改代码的只有网关地址或协议变化。

默认 base 是 `https://ai-gateway.kilo.ai/api/v1`，失败回退 `https://api.kilo.ai/api/gateway`；可用环境变量 `DSH_TRIAL_MODELS_KILO_BASE` 覆盖。

### 限制

- 只接 Kilo 免费池；不含 OpenCode 车道、EAC、账号渠道、自带 Key 聚合、看板或插件市场。
- 免费模型由上游决定，可能随时增减、限流、地区封锁或下线。
- Auto Free 可能路由到会记录 prompt 和输出的上游，**不要发敏感内容**（见 [Using Kilo for Free](https://kilo.ai/docs/getting-started/using-kilo-for-free)）。

### 文件

```text
trial-models/
├── package.json          # bundle 声明、./icon、check:upstream
├── cordis.patch.yml      # Host 行
├── index.js              # 注册 adapter / provider / discovery
├── lib/                  # 网关与 SSE、isFree 过滤、模型与流式适配
├── icon.svg
├── docs/screenshot.png
└── scripts/check-upstream.mjs
```

### 自检

在**插件目录**（含 `package.json` 的这一层）用终端跑，不是 Harness 里的命令：

```bash
npm run check:upstream
```

它只打一次上游 `GET /models`，打印应答的 base、清单行数与免费模型数；找不到免费模型时以非零码退出。用来区分插件故障和上游变更。

## 支持

如果它省了你一点时间，可以在爱发电请我喝杯咖啡：

<https://ifdian.net/order/create?plan_id=c6f22c14f15811f1b2d5525400c8052f>

## 致谢

实现按 Kilo 公开网关行为独立编写，未复制 `dsh-our-free-model` 的代码；上游事实参考其[网络与隐私边界](https://github.com/Ebony-Vinyl/dsh-our-free-model/blob/main/docs/privacy-and-network.md)。
