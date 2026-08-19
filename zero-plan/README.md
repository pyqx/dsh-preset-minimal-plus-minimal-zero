# zero-plan（首轮零工具·计划可用）

> 一个基于 DeepSeek Harness（DSH）的 Agent 预设：**第一轮极简固定提示词、零工具**；
> 模型完成第一轮思考（首条回复落库）后**自动解锁标准模式全部工具**；
> 与「首轮零工具」（minimal-zero）行为完全一致，**差异是两处修复**：
> ① plan 模式——极简 persona 阶段 plan 激活时，规则文本并入系统提示词；
> ② 子代理工具门控——子代理不再被误判为根会话而屏蔽工具，从第一步起即可真实使用工具。
> 预设目录自包含，跨 Windows / macOS / Linux 解压即用。

## 使用方法

第一轮对话（可随意，如：接下来我将给你一个编码任务，请你认真完成）过后即可解锁全部工具，包括plan、goal；激活后，此时无论flash还是pro都能较为稳定的保持we思维链，能力水平有一定提升。

## 行为

| 时刻 | 模型看到什么 |
|---|---|
| 第一轮（新会话） | `You are a helpful software engineer assistant.` 一句话系统提示词；**没有任何工具**，也没有运行时上下文 |
| 首条 assistant 回复落库 | 门控解除 |
| 第二轮起（下一步/下一轮） | 同一句系统提示词 + 标准模式全部工具：`bash`（Windows 为 `pwsh`）、`read`/`write`/`edit`、`glob`/`grep`、`job_list`/`job_kill`/`job_output`、`skill`、`create_goal`/`update_goal`/`get_goal`、`exit_plan_mode`、`send_message`/`interrupt_agent`/`list_agents`、`subagent`/`subagent_fork`、`workflow`、`ralph`、`ask_user_question`、`todo_write`、`web_search`（仅搜索） |
| **plan 模式激活期间**（第二轮起） | 系统提示词变为：极简一句 + 空行 + **完整 plan 模式规则**（stay in plan mode / explore first / 禁止改动 / 决策完整的计划 / 只能通过 `exit_plan_mode` 提交 / 审查规则），与标准模式相同 |
| 恢复会话（历史已含 assistant 回复） | 不门控，直接全工具；plan 状态按历史 `plan/mode` 事件折叠 |
| 委托子代理（subagent/workflow/ralph 产生） | 不门控，persona 与根会话一致（含 plan 规则折叠） |

注意：第一轮模型没有任何工具（连读文件都不行），只能以纯文本回复；**实际工作从你的第二条消息开始**——第一轮是「先想/先说」轮。第一轮里即使进了 plan 模式也无法行动（`exit_plan_mode` 同样被遮住），请从第二轮起再使用 plan 模式。

## 与 minimal-zero 的关系（两处修复：plan 规则 + 子代理工具）

minimal-zero 的 persona 是静态 `complete: true` 行；`SystemPrompt.assemble` 对 complete persona 会**丢弃所有其他段**，包括 `dsh-plan-mode` 注册的 `plan:policy` 规则段——所以模型永远看不到 plan 规则，plan 模式表现为失效。

zero-plan 的修复：**persona 改为插件动态注册**（`zero-plan.mjs`），complete 段的 `text` 是函数：

- plan 未激活：返回原极简一句话（行为与 minimal-zero 逐字一致）；
- plan 激活：返回极简一句 + `\n\n` + 规则文本（规则来自插件 `config.section`，与组合里 plan-mode 行的 `section` 保持同步——两处需一起改）。

plan 状态从会话日志折叠（最后一个 `plan/mode` 事件生效），与 `dsh-plan-mode` 的 foldPlanMode 同款逻辑。状态机、`/plan` 命令、`exit_plan_mode` 工具、审批对话框均来自原 plan-mode 插件，未改动。

已知精度缺口（与 plan:policy 原逻辑相比）：**轮中切换**（turn 进行中 `/plan`，选择尚未落库）时规则晚一步出现——`plan/mode` 事件在下一个被接受的 step 才落库；轮间切换立即落库，无延迟。

第二处修复（**子代理工具门控**）：旧版在 `agent/created` 里判断子代理时读的是 `session.meta?.origin`——但 Session 上并不存在 `meta`（持久元数据在 `session.header` 上），于是每个委托子代理都被误判为根会话，被第一轮的空 allow 集一并屏蔽，**子代理零工具**（workflow/ralph 的子代理无法工作）。新版改读 `session.header?.origin === "subagent"` 正确识别子代理：子代理注册 persona 时传 `suppress: false`，不再抑制运行时上下文（`dsh-subagent` 的 `subagent:delegation` 声明与会话快照保持可见），且任何一轮都不门控——子代理从第一步起即可真实使用工具。

## 其他设计（与 minimal-zero 相同）

- 标准 shell/文件系统行（`tool-bash` + `tool-fs`），无极简模式的持久 PTY bash 与裸 `fs-local`——`tool-jobs` 有生产者可用。
- compaction 组已挂载：解锁后长会话自动折叠、超长工具输出截断。
- 第一轮门控用 `tools.restrict({ allow: [] })`：空 allow 集遮住所有继承工具，新增工具行自动被遮，无需维护工具名清单。
- `dsh-agent-instructions` 刻意未挂：避免指令文件以消息形式泄漏进第一轮。
- 子代理豁免门控（workflow/ralph 需要子代理真实使用工具），persona 对子代理同样生效。

## 安装

把 `zero-plan/` 整个目录放到 `${DSH_HOME:-$HOME/.dsh}/.agent-presets/` 下，无需重启（预设发现是实时扫描），新建会话选「首轮零工具·计划可用」。

前置条件：与 minimal-zero 相同（标准部署依赖清单：`dsh-tool-bash`/`dsh-tool-pwsh`/`dsh-tool-fs`/`dsh-tool-fs-search`/`dsh-tool-jobs`/`dsh-skill-filesystem`/`dsh-tool-skill`/`dsh-tool-goal`/`dsh-plan-mode`/`dsh-compaction-*`/`dsh-tool-subagent*`/`dsh-workflow-*`/`dsh-tool-ralph`/`dsh-tool-ask-user`/`dsh-tool-todo`/`dsh-tool-web`/`dsh-persona`/`cordis-plugin-group`）。缺包时挂载报错并拒绝启动，升级 DSH 即可。

## 排错

- 门控行为异常（第一轮出现了工具 / 解锁后目录不全）：检查 `zero-plan.mjs` 与 `agent.cordis.yml` 同目录，且组合行引用为 `./zero-plan.mjs`。
- plan 规则没出现：确认 `zero-plan` 行的 `config.section` 与 plan-mode 行的 `section` 一致（两处文本必须同步）；确认 plan 状态已激活（`/plan` 后等下一个 step）。
- 第一轮空目录是特性：`tools.restrict({ allow: [] })` 遮蔽所有继承工具，不依赖任何工具名清单。
- 想让子代理也先想后做：删掉插件里 `isChild` 豁免；代价是 workflow/ralph 会把子代理第一轮的纯文本回复当成工作结果。
- Windows 上 bash 工具可用性继承自标准模式（`tool-pwsh` 替代），与本预设无关。

## 迭代提醒

- 改 plan 规则文本时，必须同时改**两处**：plan-mode 行的 `section` 和 zero-plan 行的 `config.section`。
- 本预设没有任何两处耦合的工具名清单；新增工具行 = 改 `agent.cordis.yml` 一行。
- 改过组合或插件后重新打 zip（`zero-plan/` 整个目录就是交付单元）。
