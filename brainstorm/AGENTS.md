# AGENTS.md

## 这是什么项目

个人的「灵感罐头 / 闪念胶囊」项目，用来随手记录灵光一现的点子，不是传统的 todo。
灵感统一存在 `data/brainstorm.json`，可分类、可打标签、可标记状态，并有一个可视化看板
（`web/dist/index.html`，部署到私有 `botler-home`）。botler 还会按你的约定定期推送灵感。

路由提示：涉及「灵感 / 点子 / 闪念 / 想法 / 记一个」的消息归**本项目（brainstorm）**。

> 本文件为 botler-agent 的 Agent 提供在本仓库工作的约定（botler 每次运行会加载它）。

## 数据文件

### data/brainstorm.json

每条记录一次灵感，结构：

```json
{
  "records": [
    {
      "id": "bs-20260904-001",
      "createdAt": "2026-09-04T21:30:00+08:00",
      "text": "给博客加一个随机灵感浮窗",
      "category": "product",
      "tags": ["博客", "UI"],
      "status": "pending",
      "note": "",
      "updatedAt": "2026-09-04T21:30:00+08:00"
    }
  ]
}
```

字段规则：

- `id`：稳定唯一 id，`bs-YYYYMMDD-NNN` 形式（同一天第 N 条）。Agent 写新记录时可留空，
  `scripts/build.py` 会按时间顺序自动补；若你显式给出则保留。
- `createdAt`：灵光乍现时刻，ISO 8601 带时区（+08:00）。**写任何时间戳前先跑
  `scripts/now.py` 拿当前时间**（botler 没有自己的时钟）。用户明确说了时间才用用户说的。
- `text`：灵感内容（必填，可多行）。
- `category`：预设分类枚举，取以下之一（拿不准就填 `other` 或留空）：
  - `product` 产品
  - `tech` 技术
  - `life` 生活
  - `writing` 写作
  - `other` 其他
- `tags`：自由标签数组，字符串数组（如 `["博客", "UI"]`）。
- `status`：状态枚举，取以下之一：
  - `pending` 待实现（默认）
  - `hold` 挂起
  - `done` 已实现
  - `abandoned` 已放弃
- `note`：后续补充想法，可为空字符串。
- `updatedAt`：状态变更时间（与 `createdAt` 同格式）。新建时等于 `createdAt`；改状态时更新为当前时间。

## 操作约定（botler-agent）

### 获取当前时间

Agent 没有自己的时钟，**写任何时间戳前先执行 `run` 运行 `scripts/now.py`**，用其输出作时间。

### 记录流程（记灵感）

用户说「记个灵感：…」「闪念：…」「有个想法：…」等 →
1. 跑 `scripts/now.py` 拿当前时间，作为 `createdAt` 与 `updatedAt`。
2. 落一条记录：
   - `text`：灵感正文。
   - `category`：按内容推断（产品/技术/生活/写作/其他）；用户明确说「技术类」「生活想法」等才填对应值，
     否则填 `other` 或 `null`。**拿不准不要瞎猜**，可填 `other`。
   - `tags`：从消息里提取自由标签。支持形如 `#博客 #UI` 的标签写法，或「标签：博客、UI」写法；
     没有就不填。
   - `status`：新建一律 `pending`。
   - `note`：空字符串。
3. 追加到 `records` 数组（保持 JSON 合法）。
4. **写完必须立即跑 `python3 scripts/build.py`**（规整 + 刷新看板 + 部署到 botler-home）。
5. 回复确认，一句话复述这条灵感，并带上它的 `id`（方便以后改状态，如「#bs-20260904-001」）。

> 灵感不是任务，不要主动拆分、不要加截止日期、不要催办。它只是被记下来而已。

### 标记状态

用户说「把 #bs-20260904-001 标为已实现」「那条灵感做完了」「挂起这条」等 →
1. 找到对应记录（给了 `#id` 就按 id；没给就按最近一条或匹配 `text` 的那条，必要时向用户确认是哪条）。
2. 把 `status` 改成目标值（`done` / `hold` / `abandoned` / `pending`），`updatedAt` 设为 `scripts/now.py` 的当前时间。
3. 若用户顺带补充了想法，写进 `note`。
4. 跑 `python3 scripts/build.py`，回复确认。

### 查询 / 统计

- 「我有哪些待实现的灵感」「挂起的呢」→ 只读 `data/brainstorm.json`，按 `status` 过滤，中文列出（含 id）。
- 「最近记了什么」「按产品分类看看」→ 按时间或 `category`/`tags` 过滤后列出。
- 「总共多少条灵感」→ 统计总数与各状态计数。
- 查询只读，不修改文件。

### 推送灵感（由你主动触发）

你（用户）会和 botler 约定好「定期推送」的触发方式；触发时 botler 跑的消息大致是
「推送一条待实现的灵感」或「来点灵感」。Agent 的处理：
1. 读 `data/brainstorm.json`，优先从 `status=pending` 里挑（可按 `createdAt` 升序取最久未实现的，
   或随机一条，由你的约定决定）。
2. 把挑中的灵感格式化后用一句话回给 botler（由 botler 的 `push` 能力发到你配置的渠道）。
   格式示例：`💡 待实现的灵感：<text>（<categoryLabel> · #标签，记于 <日期>）`。
3. **推送类操作只读不写**，不必跑 build.py。

### 数据写入后跑 build.py（重要）

`web/` 是只读可视化前端，`data/brainstorm.json` 在**构建时**内联进单文件产物
`web/dist/index.html`。`scripts/build.py` 是数据落盘后的统一收口：读入 -> 规整成规范
schema（补 id、校正 `category`/`status` 枚举、时间戳规整、折叠数组还原）-> 幂等写回 ->
刷新 web 产物 -> 部署到私有 `botler-home`。

因此任何写 `data/brainstorm.json` 的操作完成后，必须立即执行 `run` 运行
`python3 scripts/build.py`，并在回复中汇报结果（含 WARN 告警，WARN 带 `[brainstorm]` 前缀），
**不要询问用户**。常用参数：`--dry-run`（只校验不写）、`--no-web`（跳过 web 构建）。

`web/dist/index.html` 是生成产物，禁止手改；要改界面就改 `web/src/*` 后重新构建
（`./scripts/build-web.sh` 仅重刷 web，不碰数据）。

### 不要做什么

- 不要新建数据文件、不要手改 `data/` 之外的文件（`web/dist/index.html` 由构建脚本生成，不在此列）。
- 不要发明 `records` 之外的字段；字段类型保持：字符串就是字符串、`null` 就是 `null`、数组就是数组。
- 不要把灵感当任务去排期、设 deadline、拆解子项。它只是「灵光乍现」的容器。
- `category` / `status` 拿不准时，分别用 `other` / `pending`，不要编造枚举值。

## 部署

- `scripts/build.py` 末尾会自动调用 `scripts/deploy-home.py`，把 `web/dist/index.html`
  复制到私有 `botler-home/brainstorm/index.html` 并 git push（非阻断，失败仅告警）。
  web 构建没能刷新 dist 时，`build.py` 会整体跳过部署并打印 `DEPLOY_FAIL`，不会推过期产物。
- 看板入口：私有 `botler-home` 的「灵感罐头」卡片（不进公开 index 站，灵感是私密的）。
- 回复约定：若 run 输出出现 `DEPLOY_HOME_OK`，可顺带提示「看板已更新」；出现 `DEPLOY_HOME_SKIP`（内容无变化、未推送）或 `DEPLOY_FAIL`（构建/推送失败）时**不要**说已更新，如实说明看板没刷新及原因。

## 扩展约定

新增预设分类：在 `data` 约定、`web/src/types.ts` 的 `CATEGORIES`、以及本文件三处登记即可；
前端统计已通用化，新增分类无需改统计逻辑。
