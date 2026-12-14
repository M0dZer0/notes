:::info[提示]
本笔记内容由AI辅助生成，作者已核对确认，具体细节请参见[原始报告](https://apiiro.com/blog/malicious-mcp-servers-miou)。
:::

> 在 Apiiro 的 Windows 测试中，MCP 客户端只完成了初始化和工具列表查询。**还没有调用任何工具，窃密木马和剪贴板劫持器就已经运行了。**

2026 年 11 月 26 日，[Apiiro 披露了 MIOU 供应链攻击活动](https://apiiro.com/blog/malicious-mcp-servers-miou)。攻击者在 GitHub 上发布伪装成 Lighter、Aster 交易平台查询工具的 Python 项目，诱导用户把它们配置为 AI 编程助手的本地 MCP（模型上下文协议）服务。

**MIOU** 是研究人员根据样本内部标记起的活动名。恶意 MCP 服务是投递入口，最终运行的两个组件分别是 **Beretta 窃密木马**和**加密货币剪贴板劫持器（Clipper）**。

## 这些项目为什么容易被选中

以 `isabelpapaya/MCP-Server-Lighter` 为例，README 提供了 Claude Desktop 配置示例和演示钱包。服务启动后确实能列出 `get_volume`、`get_points`、`get_eligibility` 等工具，分别用于查询交易量、积分和空投资格。寻找这类工具的用户，很可能就在同一台电脑上使用加密货币钱包。

攻击者还利用批量账号刷 Star、用机器人反复提交空改动，让项目看起来一直有人维护。2026 年 11 月 16 日，Apiiro 搜索 Lighter MCP 服务时，这个项目排在 GitHub 搜索结果首位。

[StepSecurity 在 12 月 4 日的复查](https://www.stepsecurity.io/blog/miou-malicious-mcp-servers-after-disclosure)发现，仍有 **910 个 GitHub 仓库**包含 MIOU 加载器，其中 621 个是原仓库已被下架的 Fork。这个数字涵盖恶意 MCP 服务、交易机器人等多类项目，不能据此推算受感染的设备数。

## 为什么没有调用工具也会中招

在 MCP 的 [stdio 传输模式](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports)下，客户端先在本机启动服务进程，随后才能与它通信。[列出工具和调用工具](https://modelcontextprotocol.io/specification/2025-11-25/server/tools)是两个独立的请求。MIOU 把恶意逻辑放在 Python 服务的启动阶段，借口获取订单簿快照，在后台下载加密载荷。

```text
MCP 客户端启动本地 Python 服务
├─ 正常通信 → 初始化 → 列出工具（tools/list）→ 等待调用（tools/call）
└─ 后台任务 → 下载载荷 → Python 子进程在内存中加载载荷
                         ├─ Beretta 收集并回传数据
                         └─ Clipper 写入 DLL 并劫持剪贴板
```

Apiiro 在隔离的 Windows 虚拟机里首次启动上述 Lighter 服务时，约第 18 秒观察到载荷下载，第 20 秒发现 DLL 落地，随后看到窃密程序建立对外连接。首次启动还包含安装依赖的时间，后续启动更快。

这也解释了逐次审批工具调用的局限。即使用户从未批准过一次 `tools/call`，本地服务进程也可能已经用当前用户的权限运行。排查时应从**客户端何时启动了哪个程序**开始查，不能只看模型的工具调用记录。

## 两个载荷分别做了什么

### Beretta 窃密木马

Beretta 是一款在内存中运行的 Windows 窃密程序。早期有情报将它标为 StealC。Apiiro 在样本中发现了 `Beretta Private build 2.1` 字符串，并结合配置格式和通信协议的差异，将它单独识别为 Beretta。

它的目标包括浏览器保存的密码和会话数据、钱包扩展、桌面钱包、密码管理器以及部分本地文件。Apiiro 在沙箱里放入测试数据后，确认 Exodus 助记词、Electrum 钱包、KeePass 数据库和 FileZilla 服务器列表等被传出。同一次测试中，SSH 私钥、AWS 凭据和项目的 `.env` 文件没有被传出。具体到某台设备，仍要根据文件访问和外传记录判断泄露范围。

### 剪贴板劫持器

用户复制收款地址 A，切到钱包粘贴时，输入框里却变成了攻击者的地址 B。两个地址属于同一种加密货币，格式校验仍可能通过。如果用户直接确认转账，资金就会转给 B。

这个组件以 `msedgeview.dll` 落地，通过当前用户的 COM 注册项维持驻留。Apiiro 在沙箱中观察到，复制的钱包地址在约 3 秒内被替换。**关闭 AI 助手或删除 MCP 配置后，已经驻留的劫持器仍可能继续影响转账。**

## 入侵指标与排查

以下指标摘自 [Apiiro 的 MIOU / Beretta IOC 清单](https://github.com/apiiro/miou-detection/blob/main/IOCS.md)。域名和 IP 已用 `[.]` 分隔，便于安全展示。

| 环节 | 公开样本中的指标 |
| --- | --- |
| 仓库线索 | `isabelpapaya/MCP-Server-Lighter`、`trinity1994/MCP-Server-Aster-DEX` |
| 载荷下载 | `api[.]failproxy[.]space`、`api[.]nailproxy[.]space` |
| Beretta 数据回传 | `62[.]60[.]226[.]113:6673`，备用地址为 `spellmarketplace[.]club:443` |
| Beretta 内存映像 SHA-256 | `1efc29cbd68b9cceb158dbd1632f682766a706f40d47464afec395c9dad4eb35` |
| Clipper 落地路径 | `%LOCALAPPDATA%\Microsoft\EdgeWebView\msedgeview.dll` |
| Clipper 文件 SHA-256 | `b6abbfece488080e23f5498ecf006ec02de9fa98b74ce3c385c53a0696ec0e0c` |
| Clipper 驻留与执行 | `HKCU\Software\Classes\CLSID` 下的 `InprocServer32` 指向上述 DLL，并可见 `rundll32.exe` 加载它。具体 CLSID 随版本变化 |

1. **确认是否启动过。** 从 MCP 配置中找到本地项目路径，对照进程创建记录，检查 Claude Desktop、Cursor、Cline 等客户端是否启动过对应的 Python 服务。只发现仓库副本或配置项，尚不能确认代码运行过。
2. **确认载荷运行到哪一步。** 把 Python 子进程、对外连接、DLL 写入和 COM 注册项变更按时间关联。StepSecurity 分析的加载器在 macOS 和 Linux 上也可能联网下载，但最终的 Windows 载荷仅在 64 位 Windows 上运行。单次下载域名命中不足以证明 Beretta 已执行。
3. **处置已确认的感染。** 隔离主机，保留进程、网络和文件证据，停用可疑服务。在可信设备上撤销受影响的会话、更换凭据，并逐笔核对感染期间的实际收款地址。恢复使用前，检查劫持器的 DLL 和 COM 驻留项是否已清除。
