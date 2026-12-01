# AGENTS.md

路由提示（botler-agent）：涉及「记账 / 账 / 消费 / 花了 / 支出 / 收入 / 工资 / 报销 / 账单 / 开销 / 结余」的记录或查询消息都属于本项目。任何涉及金额的消息一律路由到本项目,即使发生在旅行中(旅行消费在记账里打 旅行:<行程名> 标签)。

## 这是什么

个人记账数据子项目。**流水事实来源是 `data/days/` 下按天拆分的文件,资产快照事实来源是 `data/assets.json`**,支持按月份 / 分类 / 标签 / 账户 / 交易对象 / **付款人** 多维度统计,以及现金余额 / 非现金资产 / 净资产汇总。消费类消息路由到这里;旅行项目不存钱。

## 核心约定

- **钱只进本项目**。任何金额都记到 `data/days/` 对应日期的文件,总额永远完整。
- **一条消息只记一种账**;`type` 有五种:`expense`(支出)/ `income`(收入)/ `refund`(退款)/ `transfer`(账户间转账)/ `asset`(现金→固定资产,如买车买房)。其中 `transfer` / `asset` 是「净资产不变」的移动,**不进收支 / 储蓄率 / 分类 Top**,只改变各账户现金余额和净资产(见下文「转账 / 资产购入怎么记」)。
- 金额用**整数分**存储:元 → 分 = ×100(如 25.90 元 → `amount_cents: 2590`,200 元 → `20000`)。禁止小数、禁止字符串金额。
- **`data/ledger.json` 是 build.py 生成的聚合产物,不要手改**;手改会被 build.py 下次运行覆盖。
- **`data/assets.json` 是资产快照的另一个事实来源**(现金期初余额 + 非现金资产清单),与流水 `data/days/` 并列。现金**当前余额 = 期初 + 快照日后的净流入**,由 build.py 自动推导,**不要手改余额**;想改就改期初或改流水。

## 数据文件

### data/days/YYYY-MM-DD.json —— 唯一事实来源(按天)

每天一个文件;目标日期文件不存在时**新建**(结构如下),不要动其他日期文件:

```json
{
  "date": "2026-08-23",
  "records": [
    {
      "id": "L20260823-001",
      "date": "2026-08-23",
      "type": "expense",
      "amount_cents": 20000,
      "account": "微信",
      "category": ["餐饮", "午餐"],
      "tags": ["旅行:2026北京"],
      "payer": "我",
      "payee": "全聚德",
      "note": "北京旅行午餐",
      "created_at": "2026-08-23T12:30:00+08:00"
    }
  ]
}
```

字段说明:

| 字段 | 说明 |
|---|---|
| `id` | 唯一 ID,`L<YYYYMMDD>-<seq>`;`seq` 为**该日期文件内**已有记录最大序号 +1(如当日已有 -001/-002,新记录为 -003);跨天唯一性由 build.py 兜底校验 |
| `date` | 实际交易日,`YYYY-MM-DD`,**必须与文件名一致** |
| `type` | `expense`(支出)/ `income`(收入)/ `refund`(退款:退回的钱,正数分)/ `transfer`(账户间转账)/ `asset`(现金→固定资产) |
| `amount_cents` | 金额,**正整数分**,见上方换算规则 |
| `account` | 取 `data/meta.json.accounts`;用户未指定时默认「微信」。转账时为**转出账户**,资产购入时为**扣款现金账户** |
| `to_account` | **仅 `transfer`**:转入账户,取 `meta.json.accounts`,须与 `account` 不同 |
| `to_asset` | **仅 `asset`**:目标资产 id,须已在 `data/assets.json` 的 `assets` 里登记 |
| `category` | 分类路径,**父级在前**(如 `["餐饮","午餐"]`);必须完整存在于 `meta.json.categories`。`transfer` / `asset` 无消费分类,写 `[]` |
| `tags` | 标签数组;**旅行消费统一用 `旅行:<行程名>`**(如 `旅行:2026北京`)。新行程首笔记账前,先把 `旅行:<名>` append 进 `meta.json.tags` 登记表再写记录 |
| `payer` | **付款人**,取 `data/meta.json.payers`;用户未指定时默认「我」。用于区分"我付"与"他人(如女友)代付」。统计行程总花费时按此拆分;多人共付场景(如旅行)必填。不写视为「我」 |
| `payee` / `note` | 交易对象 / 备注,可空 |
| `details` | **可选**扩展字段对象,存放某类财务数据专属信息(如保险的投保人/受益人/保单号)。字段名与类型**必须登记在 `meta.json.detailSchemas`**(按一级分类),`build.py` 严格校验、未登记字段/类型不符直接报错。**只在有登记 schema 的分类下才允许使用**;新类型需要扩展字段时,先在 `detailSchemas` 登记再写记录。缺省无此键视为无扩展信息 |
| `created_at` | 记录创建时间,ISO 8601 带时区(`+08:00`),如 `2026-08-26T09:41:00+08:00`。**Agent 没有自己的时钟:写入每条记录前先 `run` 执行 `scripts/now.py`,用其输出作为 `created_at`。** 用户明确说了时间(如「早上8点花的」)才用用户说的;否则一律用当前时间,**不要编造/猜测时间**(run 工具只能跑 .py/.js/.mjs 脚本,跑不了 `date` 等 shell 命令)。web 抽屉会展示为「创建时间」。 |

### data/ledger.json —— 聚合产物(只读)

build.py 把 `data/days/` 所有记录合并后写入这里(按日期 + id 排序),并附上 `assets`(现金分户余额 + 非现金资产 + 净资产)。**不要直接编辑**;想查数据用下面的 `--report`,想改数据改对应日期文件或 `assets.json`。

### data/assets.json —— 资产快照(另一个事实来源)

记录「现在有什么」,与「发生了什么」(流水)正交。结构:

```json
{
  "snapshotDate": "2026-01-01",
  "cash": {
    "银行卡": { "opening_cents": 1000000 },
    "支付宝": { "opening_cents": 500000 },
    "微信":   { "opening_cents": 100000 }
  },
  "assets": [
    { "id": "A1", "name": "示例房产", "kind": "房产", "acquiredAt": "2020-01-01", "basisCents": 100000000 },
    { "id": "A2", "name": "示例车辆", "kind": "车", "acquiredAt": "2023-06-01", "basisCents": 15000000 },
    { "id": "A3", "name": "朋友借款", "kind": "债权", "acquiredAt": null, "basisCents": 1000000, "note": "示例债权" }
  ]
}
```

- **`snapshotDate`(快照日)是核心**:`cash` 里的 `opening_cents` 是**快照日当天的真实余额**,这一天及之前的历史流水都已折算进期初。之后 build.py 只累计 `date > snapshotDate` 的流水来推余额。
- **余额自动推导,不要手改**:`余额(账户) = opening + Σ(快照日后:收入 + 退款 − 支出 − 转出 + 转入 − 资产购入)`。现金总额 = Σ 各账户余额;净资产 = 现金总额 + Σ 非现金资产成本价。
- **`cash` 的键必须是 `meta.json.accounts` 里已登记的账户**(build.py 校验)。信用卡等负债账户暂不纳入资产。
- **`assets` 是非现金资产清单**(房产 / 车 / 债权等),`kind` 为自由字符串,`basisCents` 为购入成本(正整数分),`acquiredAt` / `note` 可选。新资产先在这里登记、拿到 `id`,之后才能用 `type:"asset"` 记「现金→该资产」的购入。
- **登记新资产时**:先把账户名 append 进 `meta.json.accounts`(若是新卡),再写 `assets.json`,最后执行 `build.py`。卖资产(资产→现金)暂不支持,遇到再议。

### data/meta.json —— 分类树 / 账户 / 行程标签 / 付款人 登记表

写入分类 / 账户 / **付款人** 前必须从这里取值,**不发明新分类、新账户、新付款人**。`category` 回答"花在**哪类东西**上",`tag 旅行:<行程名>` 回答"属于**哪趟行程**",`payer` 回答"**谁付的钱**"(我 / 女友),三者**正交**,互不替代:

> 💡 账户别名规则：如有需要，可在此约定账户别名映射（例如将「花呗」映射为默认银行卡）。

- 旅行中的午饭 → `["餐饮","午餐"]` + `tag 旅行:2026北京` + `payer:"我"`(或 `"女友"`);
- 机票 → `["交通","机票"]` + 同一个 tag + 相应 `payer`;
- 只有门票 / 纪念品才用 `["旅行", …]` 分类。

**汽车保养 / 换件支出记 `["交通","保养"]`**(子分类已注册进 `meta.json.categories`)。car-maintenance 项目的 `scripts/build.py` 会**只读**按该分类同步到保养仪表盘(识别口径见 car-maintenance/AGENTS.md),**不靠备注关键词**。单纯的故障性更换(如废气阀换新)、不计入保养周期的不挂「保养」,记普通 `["交通"]` 即可。

**足浴 / 按摩 / 洗浴 / 养生类场所统一记 `["休闲","按摩足浴"]`**(一级分类 `休闲` 注册进 `meta.json.categories` 后使用),不要分散到 `娱乐` / `住宿·酒店` / `个人护理` / `餐饮`,这样 `--report 分类:休闲` 才能统一统计这类场所的总花费。

新增付款人(如 `"女友"`)时,先把名字 append 进 `meta.json.payers` 登记表再写记录;`build.py` 会校验 `payer` 必须在此表中,防止拼写漂移。

**扩展字段登记在 `meta.json.detailSchemas`**(按一级分类)。目前登记的「保险」字段:`holder`(投保人)、`insured`(被保险人)、`beneficiary`(受益人)、`product`(险种)、`policy_no`(保单号)、`installment`(期数,如 `"3/12"`)。类型支持 `string` / `int` / `number` / `bool` / `string_array`。**新财务类型需要专属字段时,先在 `detailSchemas` 下加该分类的字段登记再写记录**;不要在未登记的分类下使用 `details`(build.py 会报错)。保险公司名称复用 `payee` 字段,不另建字段。

**跑步 / 越野赛事记账**（供 fitness 项目「跑步仪表盘」同步）：

- **报名费**记 `["运动","赛事报名"]`；跑鞋 / 手表等记 `["运动","装备"]`。
- 所有与某场比赛相关的花费（报名费、往返交通、住宿、补给等）**统一挂 `赛事:<比赛名>` 标签**（如 `赛事:北京马拉松`），分类仍按实际类别写（报名费→运动/赛事报名，交通→交通/高铁，住宿→住宿/酒店）。fitness 的 `sync-races.py` 按该标签聚合「比赛总花费 + 明细」。
- **新比赛首笔记账前**,先把 `赛事:<名>` append 进 `meta.json.tags` 登记表再写记录（与旅行行程同一规矩）。
- 需要登记比赛名 / 距离 / 号码布时,用 `details` 扩展字段（`detailSchemas.运动` 已登记 `race_name` / `distance` / `bib`,三者均为 string）。报名费这笔记录通常填 `race_name` 与 `distance`,号码布 `bib` 可选。

**收入记录**用「收入」分类,如工资 → `["收入","工资"]`、理财收益 → `["收入","理财"]`;不要再挂 `["其他"]`。

否则行程分类明细会退化,看不出钱花在哪类东西上。

### 退票 / 退款怎么记

`refund` 表示一笔**退回的钱**(如机票退票、订单退款),`amount_cents` 为退回金额(正数分),在聚合时当作**负支出**冲减对应分类 / 行程 / 账户 / 付款人。原始支出记录保持不变。

- **分类 / 标签 / 付款人必须与原支出一致**,这样退款才能正确对冲(如原机票 `["交通","机票"]` + `tag 旅行:2026北京`,退票也用同样的 `category` / `tags` / `payer`)。
- **全额退款**:原支出 ¥1000 + 退票 `refund` ¥1000 → 净支出 0,行程总花费自动扣回。
- **部分退款(扣手续费)**:原支出 ¥1000 + 退票 `refund` ¥900 + 手续费单独一笔 `expense`(如 `["手续费"]` 或挂原分类)¥100 → 净支出 ¥100。手续费是真实支出,**不要混进 `refund`**。
- 退款记录通常记在**实际收到退款的日期**,与原支出可不同天;`type` 写 `refund`,**不要用 `income`**(会污染总收入 / 储蓄率,且不会扣减行程总花费)。

### 转账 / 资产购入怎么记

`transfer` 和 `asset` 都是「净资产不变」的移动,**不进收支 / 储蓄率 / 分类 Top**,只改变各账户现金余额(和净资产)。区别:转账是现金账户之间搬钱,资产购入是现金变成固定资产。

- **账户间转账**(卡间 / 微信↔卡 / 取现等):`type:"transfer"`,`account` = 转出账户,`to_account` = 转入账户(两者都取 `meta.json.accounts` 且不同),`category` 写 `[]`。例:从银行卡转 1 万到支付宝 → `{ "type":"transfer", "account":"银行卡", "to_account":"支付宝", "amount_cents":1000000, "category":[] }`。
- **买资产**(买车 / 买房等大额耐用资产):`type:"asset"`,`account` = 扣款现金账户,`to_asset` = 目标资产 id(已在 `assets.json` 登记),`category` 写 `[]`。现金↓、对应资产↑、净资产基本不变,只有税费 / 折旧才是真实损耗。例:刷卡买车 → `{ "type":"asset", "account":"银行卡", "to_asset":"A2", "amount_cents":15000000, "category":[] }`。
- **卖资产(资产→现金)暂不支持**,遇到再议;`--report 资产` 可看当前净资产 / 现金分户 / 非现金资产清单。

## 如何记账(写记录)

1. `read data/days/<今天或用户指定日期>.json`;文件不存在则按上面结构新建。
2. 在该文件的 `records` 里**追加**一条记录:`id` 取当日最大序号 +1,分类/账户从 `meta.json` 取值,金额转整数分。若款项由他人代付(如女友),`payer` 填对应名字且确保已在 `meta.json.payers` 登记;**自己付则省略 `payer`(默认「我」)**。
3. 写回该日期文件,然后执行 `python3 scripts/build.py`(先 `--dry-run` 更稳),确认校验通过、仪表盘已刷新。

## 如何查询(只读,不要 read 全部数据)

**统计/回顾类消息直接跑 `python3 scripts/build.py --report <查询>`**,返回文本结果,不要逐文件 read(账多之后全量 read 会消耗大量上下文):

| 查询 | 例子 | 返回 |
|---|---|---|
| 总览 | `--report 总览` | 全部收支/结余/分类 Top |
| 本月 / 上月 / 今年 | `--report 本月` | 该周期收支 + 分类 Top |
| 行程 | `--report 旅行:2026北京` | 行程总花费 / 天数 / 日均 / **按付款人拆分** / 分类明细 |
| 分类 | `--report 分类:交通` | 分类净支出合计 + 最近 10 笔明细(退款标 `(退)`) |
| 最近 N 笔 | `--report 最近5` | 最近 N 笔流水(`退` 为退款,非「我」付款带 `@付款人` 标注) |
| 账户 | `--report 账户` | 各账户净支出(退款已冲减) |
| 付款人 | `--report 付款人` / `--report 付款人:女友` | 按付款人拆分全部净支出 / 某付款人全部净支出 |
| 资产 | `--report 资产` | 现金分户余额 + 现金总额 + 非现金资产(成本价)+ 净资产 |

## 写入后必须刷新

任何写入 `data/days/` 下文件后执行 `python3 scripts/build.py`(可先 `--dry-run` 校验),否则 `data/ledger.json` 聚合不刷新。`build.py` 会依次:合并校验 → 写聚合产物 `data/ledger.json` → 构建 web 仪表盘(`vite build`)→ 自动部署到私有 botler-home(打印 `DEPLOY_HOME_OK`；内容无变化为 `DEPLOY_HOME_SKIP`，web 未刷新或 git 失败为 `DEPLOY_FAIL`——两种都不是「仪表盘已更新」)。

- **记账后附一句话轻观察（由大模型生成，非固定模板）**：每次成功写入 `data/days/` 并跑完 `build.py` 后，在汇报确认之外，另用**一句话**对本次记账做轻观察/提醒。**做法**：基于刚写入的这条记录 + 当天 `data/days/YYYY-MM-DD.json`（已读写的）来写——某分类今日累计偏高→「今天餐饮花得有点多，悠着点」；大额支出→「这笔不小，确认下有没有更省的」；退款/收入→一句轻松备注；都平常→自然收尾（如「记好了」即可，不硬凑提醒）。**约束**：一句话、口语、像朋友随口说、**每次措辞可以不同**、不罗列、不分行。只读当天文件，不读 `ledger.json`、不跑全量 `--report`，token 可控。

## 构建与运行

本项目分两层,职责清晰、互不耦合:

1. **数据管道(纯 Python,无前端依赖)**:`python3 scripts/build.py` —— 合并 `data/days/` → 校验 → 写聚合产物 `data/ledger.json` → `--report` 文本查询。无 Node 环境也能用校验 / 聚合 / 文本查询,只是仪表盘不更新。
2. **仪表盘前端(Vite + TypeScript + ECharts,单文件离线 HTML)**:`build.py` 在写聚合后直接调用 `vite build` 把 `data/ledger.json` 内联进 `web/dist/index.html`(双击即可离线打开,无外部请求),再调用 `scripts/deploy-home.py` 部署到私有 botler-home。手动构建也可用 `make`(内部先跑 build.py 再 vite build),但 `build.py` 已覆盖同一链路。

- **新克隆机器需先构建一次**才会生成 `web/dist/index.html`(仓库只提交源码与 `web/package-lock.json`,`web/dist/`、`web/node_modules/` 不入库;旧提交里的 `web/ledger.html` 已废弃删除,属一次性迁移)。
- **刷新仪表盘需要 Node 工具链**:`build.py` 构建 web 时直接调用 `web/node_modules/.bin/vite`(绕开 `npm run build` 的 `prebuild` 钩子,避免递归调用 build.py);首次(无 `web/node_modules/`)会自动 `npm ci`。
- **dev 热更新**:`npm run dev` 期间改 `data/days/` 后,需另跑 `python3 scripts/build.py` 刷新 `ledger.json`,vite 才会重新加载(若未生效则重启 dev)。
- **聚合对账**:`npm run parity`(tsx 运行 `web/scripts/parity.ts`)把前端聚合 `src/utils/aggregate.ts` 与 `python3 scripts/build.py --aggregates-json` 的 `compute_*` 输出逐项比对,防止口径漂移。

## 部署到私有 botler-home（`scripts/deploy-home.py`）

`build.py` 在 web 构建结束后会自动调用 `scripts/deploy-home.py`(非阻断,失败仅告警),把 `web/dist/index.html` 复制到私有的 botler-home 汇总仓库并 git push,最后打印 `DEPLOY_HOME_OK`；内容无变化时打印 `DEPLOY_HOME_SKIP`(未推送),web 构建没刷新 dist 时 `build.py` 直接跳过部署并打印 `DEPLOY_FAIL`,不会推过期产物。

- botler-home 仓库本地路径:`~/Documents/dev/github/botler-home`(DATA_ROOT 之外,private)。
- 结构:`botler-home/index.html`(汇总首页导航)、`botler-home/ledger/index.html`(本脚本复制)。
- 环境变量 `BOTLER_HOME` 可覆盖仓库路径。
- 该仓库部署在家庭机器上,通过隧道访问;无需在回复中附上私有链接。

## 混合消息仲裁

句子里只要带金额或真正的消费动词(花了 / 买了 / 付了 / 订了 / 花了多少钱…),一律按记账处理;其中的体验描述不记录(理想情况用户分两条发)。「门票」等名词单独出现且无金额(如"故宫门票拍得真好看")不判为消费,不记录。
