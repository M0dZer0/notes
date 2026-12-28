# Website

This website is built using [Docusaurus](https://docusaurus.io/), a modern static website generator.

## Installation

```bash
yarn
```

## Local Development

```bash
yarn start
```

This command starts a local development server and opens up a browser window. Most changes are reflected live without having to restart the server.

### AIx

打开 [AIx](https://m0dzer0.github.io/notes/aix/) 比较模型。运行 `npm start` 后也可从首页导航进入，或打开[本地默认地址](http://localhost:3000/notes/aix)。浏览器读取[本地快照](src/data/aix-daily.json)，无需 API 密钥。

#### 更新方式

- 开发服务启动后立即检查日期，随后每小时检查一次。按北京时间每天首次检查时更新，错过的日期会在下次启动时补查最新数据。同日只重查有失败项的来源和仍待发布的汇率。数据写入后页面自动重载。
- `npm run build` 和 `npm run deploy` 也会在数据过期时尝试补更。设置 `AIX_OFFLINE=1` 可跳过启动和构建时的联网检查。静态站点内置最近一次构建的快照，正式域名下还会尝试同步线上数据。汇率可在浏览器中独立更新。
- `npm run aix:check` 强制联网检查，打印覆盖数、新模型和异常，不写入磁盘。`npm run aix:update` 强制检查并保存通过校验的数据。手动命令遇到部分失败会返回非零状态。自动检查失败时，原快照仍可供开发和构建使用。
- `npm run aix:test` 运行离线测试，覆盖价格解析、别名变更、评分匹配、重试、汇率选择和费用计算。

#### GitHub Pages 日更

站点继续从 `gh-pages` 发布。独立的 `aix-data` 分支只保存 `aix.json`，更新数据无需重建 Docusaurus，也不会改动 `main` 和 `gh-pages`。这避免了[使用默认令牌推送时 Pages 不自动构建](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)的问题。

- **本地预演**可用 `npm run aix:feed -- /tmp/aix.json`。首次从内置数据开始，之后读取上次生成的文件以保留新型号和收录日期。追加 `--force` 可强制核对。这个命令只写指定文件。
- **线上检查**可在 [AIx data](https://github.com/M0dZer0/notes/actions/workflows/aix-data.yml) 查看运行摘要，或选择 `main` 分支运行 **Run workflow**。首次运行创建数据分支，后续只在内容变化时更新 [aix.json](https://github.com/M0dZer0/notes/blob/aix-data/aix.json)。[工作流](.github/workflows/aix-data.yml)的采集步骤只有读取权限，发布步骤仅接收验证过的 JSON，使用仓库默认令牌。若数据分支在采集期间被修改，发布会停止以保留并发更新。
- **日常运行**按北京时间 09:37 核对报价、收录新模型并同步 ECI 和汇率，18:37 补查失败项及尚未发布的汇率。手动运行会全量核对。GitHub 的[计划任务](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)可能延迟，公开仓库连续 60 天没有活动时可能停用。
- **页面读取**仅在站点正式域名上启用。进入 AIx 时读取公开分支，页面可见时每小时复查，恢复联网时重试。“数据说明”展示生成时间，也可点“检查更新”重新读取。主地址不可用时改用 GitHub Contents API。校验失败或无法联网时优先显示最近有效缓存，再回退到内置快照。
- **评分范围**日更文件只同步 ECI。AA 与专项评测保留在站点快照中，按型号和版本关联。AA 的[数据平台条款](https://artificialanalysiscdn.com/legal/ProDataPlatformTerms.pdf)对公开比较、结构化转载及批量下载有限制，公开发布相关数据前需核实授权范围。

#### 汇率

按交易日采用[中国外汇交易中心公布的美元兑人民币中间价](https://www.chinamoney.com.cn/chinese/bkccpr/)。如果该日尚无中间价，另查[欧洲央行参考汇率](https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml)，按每欧元的人民币价格除以美元价格换算。两者取发布日期较新的一条，同日优先中间价。休市、断网或数据校验失败时保留最近有效值。

本地更新器从官方来源读取数据。网页打开或恢复可见时会核对参考日，若尚未取得当天的中间价，在前台每 15 分钟复查一次，恢复联网时也会重试。浏览器通过 [Frankfurter](https://frankfurter.dev/providers/cfets/) 分来源读取 USD/CNY，不发送模型、用量或自定义汇率，最近一次有效参考价缓存在本机。

点击页头汇率可立即刷新或输入自定义值。手动设置只在当前页面生效，刷新参考价会保留手动值。切回“自动”后，图表、表格、明细和 CSV 会统一使用最新参考价。切换显示币种保留原报价市场。

#### 收录规则

[各厂商官方价目表](src/data/aix-sources.mjs)分别提供国际站及中国站的标准文本 API 价格。更新器按 API ID 去重，从已支持的报价表和千问模型目录发现新条目。新模型需要能核实输入、输出、缓存读取及适用的写入、分档费用。未单列写入费的模型按普通输入计。页面按每百万 tokens 展示价格。

默认综合分来自 [Epoch AI 的 Epoch Capabilities Index](https://epoch.ai/eci)，按 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 许可筛选和展示[公开数据](https://epoch.ai/data/eci_scores.csv)。按评测机构记录的厂商和完整版本匹配。评分缺失时先收录价格，后续匹配后再加入图表。两份 Artificial Analysis 榜单为固定历史快照，各自独立比较。

厂商改版、新的计费规则或缺失字段可能让自动收录暂缓。检查页面“数据说明”和日志中的来源，按需更新[报价解析](scripts/aix/prices.mjs)、[合并校验](scripts/aix/sync.mjs)和[计费逻辑](src/components/AIx/pricing.mjs)。已收录型号不会因某次抓取缺失而被自动删除，详情与 CSV 保留各地区最后核对日期。

## Build

```bash
yarn build
```

This command generates static content into the `build` directory and can be served using any static contents hosting service.

## Deployment

Using SSH:

```bash
USE_SSH=true yarn deploy
```

Not using SSH:

```bash
GIT_USER=<Your GitHub username> yarn deploy
```

If you are using GitHub pages for hosting, this command is a convenient way to build the website and push to the `gh-pages` branch.
