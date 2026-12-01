# 灵感罐头 · 闪念胶囊（brainstorm）

随手记录灵光一现的点子 —— 像锤子手机「闪念胶囊」一样的灵感容器。
可分类、可打标签、可标记状态，有可视化看板，并可由 botler 定期推送。

> 这不是 todo，只是拿来装「灵光乍现」的地方。

## 功能

- 💡 **快速记录**：在 Telegram / 飞书 / 微信里跟 botler 说「记个灵感：…」即可。
- 🏷️ **分类 + 标签**：预设分类（产品 / 技术 / 生活 / 写作 / 其他）+ 任意自由标签。
- 🟡 **状态标记**：待实现 / 挂起 / 已实现 / 已放弃。
- 📊 **可视化看板**：状态分布、分类分布、近 12 月趋势，以及可筛选的灵感流。
- 🔔 **定期推送**：由 botler 按你约定的方式，定期把灵感推回给你。

## 目录结构

```
brainstorm/
├── AGENTS.md            # 给 botler-agent 的工作约定（记录/标记/推送规则）
├── Makefile
├── data/
│   └── brainstorm.json  # 灵感数据（botler 读写这里）
├── scripts/
│   ├── now.py           # 取当前时间（带 +08:00）
│   ├── build.py         # 规整数据 + 刷新 web + 部署
│   ├── deploy-home.py   # 部署到私有 botler-home
│   └── build-web.sh     # 仅重刷前端
└── web/                 # 可视化前端（Vite + TS + ECharts，单文件构建）
    └── src/
```

## 数据模型

见 `data/brainstorm.json` 与 `AGENTS.md`。每条灵感：

| 字段        | 说明 |
|-------------|------|
| `id`        | `bs-YYYYMMDD-NNN`，稳定唯一（build.py 自动补） |
| `createdAt` | 灵光乍现时刻，ISO 8601 +08:00 |
| `text`      | 灵感内容（必填） |
| `category`  | `product` / `tech` / `life` / `writing` / `other` |
| `tags`      | 自由标签数组 |
| `status`    | `pending` / `hold` / `done` / `abandoned` |
| `note`      | 后续补充想法 |
| `updatedAt` | 状态变更时间 |

## 与 botler 协作

- 记录：「记个灵感：给博客加个随机灵感浮窗 #博客 #UI」
- 改状态：「把 #bs-20260904-001 标为已实现」
- 查询：「我有哪些待实现的灵感？」
- 推送：你与 botler 约定触发方式，botler 从 `pending` 里挑一条推回给你。

写入后 botler 会自动跑 `python3 scripts/build.py` 刷新看板。

## 本地构建

```bash
python3 scripts/build.py           # 规整数据 + 刷新 web + 部署到 botler-home
cd web && npm run dev              # 本地开发预览 http://localhost:5173/
cd web && npm run build            # 产物 web/dist/index.html（单文件）
```

## 隐私

灵感是私密思考，**只部署到私有 `botler-home`**，不会进公开 index 站。
