---
title: SIEM/SOAR
sidebar_label: SIEM/SOAR
slug: SIEM
description: 介绍 SIEM 的日志接入、关联检测与调查，以及 SOAR 如何通过剧本编排跨系统响应。
---

**SIEM**（Security Information and Event Management，安全信息与事件管理）集中采集和分析安全数据，用于威胁检测、调查溯源和审计。**SOAR**（Security Orchestration, Automation and Response，安全编排、自动化与响应）把调查和处置步骤编排成可执行的剧本（Playbook），协调安全工具与人员完成响应。

两者经常在安全运营中心（SOC）配套使用。SIEM 提供告警与调查证据，SOAR 接手重复性调查和跨系统响应，并把处置结果写回事件或工单。两种能力可以由同一平台提供，也可以由独立产品集成。SIEM 可以单独支持检测与调查，SOAR 也可以直接接收 EDR、邮件安全平台等系统的告警。[澳大利亚网络安全中心：SIEM 与 SOAR 实施指南](https://www.cyber.gov.au/publication/implementing-siem-and-soar-platforms-practitioner-guidance)

## SIEM 如何工作

1. **采集与留存**。通过采集代理、Syslog、API 等方式接入身份认证、终端、DNS、防火墙、云审计和业务日志。根据检测、取证和合规需求选择入库数据与保留周期，原始日志也可以由独立的日志存储留存。
2. **解析与标准化**。把不同来源的账号、设备、IP、动作、结果和时间等字段映射到统一模型，并补充资产归属、账号权限等上下文。跨源关联依赖可靠的身份映射、时间戳和日志完整性。
3. **关联检测与告警**。通过规则、阈值、时序关联、威胁情报匹配或行为分析发现可疑活动。单条日志记录一次操作，检测规则可以把同一账号在一定时间内发生的多条日志关联起来，生成一条值得调查的告警。
4. **查询与调查**。分析人员按账号、设备或 IP 等线索搜索历史记录、重建时间线，判断影响范围，并将相关告警归入同一调查事件。集中查询和历史留存也支持审计及主动威胁狩猎。

接入顺序应由检测场景决定。例如，排查账号滥用时，先保证身份认证、权限变更和敏感资源访问日志之间能够关联，再根据调查需求补充其他数据。[澳大利亚网络安全中心：SIEM 日志接入优先级](https://www.cyber.gov.au/publication/priority-logs-for-siem-ingestion-practitioner-guidance)

## SOAR 如何工作

剧本定义触发条件、输入、执行步骤、分支和结束条件。它可以由新告警或事件触发，也可以由分析人员手动发起。连接器负责调用各系统的 API，例如用资产台账补全设备负责人、用威胁情报查询域名、用工单系统分派任务，或调用 EDR 隔离主机。[Microsoft Sentinel：自动化规则与剧本](https://learn.microsoft.com/en-us/azure/sentinel/automation/automation)

查询、打标和通知等步骤通常可以自动完成。隔离关键服务器、停用账号等有业务影响的动作，可以按资产重要性、证据充分程度设置审批或人工确认。剧本还需要记录实际执行结果，并在权限不足、超时或部分失败时转交人工。对于可能被重复投递的告警，可以按事件、目标和动作去重，避免同一处置被反复执行。

## 联动示例：疑似账号被盗用

1. **SIEM 发现异常**。身份日志显示某账号从陌生设备登录。随后，云审计日志记录该账号批量下载敏感文件。SIEM 按账号和时间窗口关联这两类信号，生成告警并附上相关日志。
2. **SOAR 补充信息**。剧本查询设备是否受管、账号权限以及相关历史告警，将结果写入工单并通知值班分析人员。
3. **分析人员核实并处置**。结合账号持有人的反馈和访问记录，如果确认异常会话，分析人员可审批剧本调用身份平台撤销该会话，并检查是否还有其他受影响的会话或资源。
4. **SOAR 回写结果**。记录审批人、动作时间和身份平台返回的执行结果，更新事件状态。分析人员再检查后续访问日志，并将调查结论用于调整检测规则。

## 与其他安全产品的关系

| 产品或能力 | 在检测与响应中的作用 |
| --- | --- |
| SIEM | 汇集跨系统安全日志，进行检测、关联和调查，保留可查询的证据。 |
| SOAR | 把告警分流、上下文查询、审批、响应和回写编成剧本。 |
| EDR / XDR | EDR 提供终端遥测和处置动作。XDR 通常关联终端、身份、邮件等多类安全遥测，并提供集成式调查和响应。 |
| UEBA | 用用户和实体的历史行为基线识别异常，为检测和调查补充线索，也可内置于 SIEM。 |

相关笔记可参阅 [EDR 与 XDR](./EDR/index.md)、[UEBA](./UEBA.md) 和[应急响应指标](./应急响应指标.md)。

## 主流产品

| 产品 | SIEM 与 SOAR 的组合方式 |
| --- | --- |
| Microsoft Sentinel | 平台提供 SIEM 和 SOAR 功能，通过自动化规则和剧本处理告警或事件。[Microsoft 官方文档](https://learn.microsoft.com/en-us/azure/sentinel/automation/automation) |
| Splunk Enterprise Security + Splunk SOAR | 两个产品可配对，在 Enterprise Security 中对检测结果运行 SOAR 剧本，并查看执行历史。[Splunk 官方文档](https://help.splunk.com/en/splunk-enterprise-security-8/administer/8.5/configuration-and-settings/pair-splunk-enterprise-security-with-splunk-soar) |
| Google Security Operations | 同一平台内结合日志标准化、检测、调查、事件管理和自动化剧本。[Google Cloud 官方架构文档](https://docs.cloud.google.com/chronicle/docs/secops/secops-architecture) |

## 落地时看什么

- **SIEM 看数据与检测质量**。检查关键日志是否持续到达、必要字段是否完整、规则能否检出预期场景，结合误报和漏报调整规则。评估接入、查询与留存成本时，按数据源和使用场景拆解。
- **SOAR 看流程与动作结果**。先把稳定且高频的调查步骤编入剧本，再根据实测结果扩大自动化范围。检查连接器权限、超时与重试、审批记录以及处置动作是否真正生效。
- **联动看分阶段耗时**。分别记录告警生成、人工确认、完成遏制和恢复的时间，再结合真实事件比较检测与处置效率。对自动化同时看成功率、失败原因和人工接管情况。
