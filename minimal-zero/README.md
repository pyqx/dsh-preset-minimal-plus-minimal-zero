# minimal-zero（首轮零工具）

> 一个基于 DeepSeek Harness（DSH）的 Agent 预设：**第一轮只有极简固定系统提示词、零工具**；
> 模型完成第一轮思考（首条回复落库）后，**自动解锁标准模式全部工具**。
> 预设目录自包含，跨 Windows / macOS / Linux 解压即用。

## 行为

| 时刻 | 模型看到什么 |
|---|---|
| 第一轮（新会话） | `You are a helpful software engineer assistant.` 一句话系统提示词；**没有任何工具**；未开 Plan mode 时没有其它 user 上下文 |
| 首条 assistant 回复落库 | 门控解除 |
| 第二轮起（下一步/下一轮） | 同一句系统提示词 + 标准模式全部工具：`bash`（Windows 为 `pwsh`）、`read`/`write`/`edit`、`glob`/`grep`、`job_list`/`job_kill`/`job_output`、`skill`、`create_goal`/`update_goal`/`get_goal`、`exit_plan_mode`、`send_message`/`interrupt_agent`/`list_agents`、`subagent`/`subagent_fork`、`workflow`、`ralph`、`ask_user_question`、`todo_write`、`web_search`（仅搜索） |
| 恢复会话（历史已含 assistant 回复） | 不门控，直接全工具 |
| 委托子代理（subagent/workflow/ralph 产生） | 不门控，直接开工 |

注意：第一轮模型没有任何工具（连读文件都不行），只能以纯文本回复；**实际工作从你的第二条消息开始**——第一轮是「先想/先说」轮。

## 与极简模式、标准模式的关系

- 保留极简模式的两个基因：固定一句话 persona（`complete: true`、`includeRuntimeContext: true`）+ 第一轮门控；
- 第二轮工具目录 = 标准模式原样（job 制 `bash`、沙箱文件系统、后台任务、技能、目标、计划模式、压缩、委托全家桶）。
- 极简模式的**持久 PTY bash 与裸本地文件系统不在任何一轮出现**——这是刻意的取舍（后台任务 `tool-jobs` 因此有生产者可用）。
- compaction 组已挂载：解锁后长会话会自动折叠、超长工具输出会被截断（与标准模式一致）。
- `dsh-agent-instructions` **刻意未挂**：它会把指令文件（AGENTS.md 风格）以消息形式拼进会话，破坏「第一轮只给系统提示词」的约定。
- 由于 persona 是 `complete: true`，标准模式依赖的提示词段落（技能目录、委托惯例等）不会出现——解锁后模型拿到的是**工具 schema 本身**，行为引导主要靠 schema 自解释。
- Plan mode 例外：`plan-context-guard.mjs` 会把 `plan:policy` 规则通过 runtime-context 通道以 **user 消息**注入，因此 Plan mode 激活时模型仍能看到完整计划规则。

## 安装

分发包：`minimal-zero-preset-export.zip`（内含 `minimal-zero/` 目录，4 个文件）。

- **Windows**：右键解压到 `C:\Users\<用户名>\.dsh\.agent-presets\`，或
  `Expand-Archive -Path .\minimal-zero-preset-export.zip -DestinationPath "$env:USERPROFILE\.dsh\.agent-presets"`
- **Linux / macOS**：`unzip minimal-zero-preset-export.zip -d "${DSH_HOME:-$HOME/.dsh}/.agent-presets"`

装完**无需重启**（预设发现是实时扫描），新建会话选「首轮零工具」。

前置条件：接收方为标准部署（依赖 `dsh-tool-bash`/`dsh-tool-pwsh`/`dsh-tool-fs`/`dsh-tool-fs-search`/`dsh-tool-jobs`/`dsh-skill-filesystem`/`dsh-tool-skill`/`dsh-tool-goal`/`dsh-plan-mode`/`dsh-compaction-*`/`dsh-tool-subagent*`/`dsh-workflow-*`/`dsh-tool-ralph`/`dsh-tool-ask-user`/`dsh-tool-todo`/`dsh-tool-web`/`dsh-persona`/`cordis-plugin-group`）。缺包时挂载报错并拒绝启动，升级 DSH 即可。

## 排错

- 门控行为异常（第一轮出现了工具 / 解锁后目录不全）：检查 `first-round-gate.mjs` 与 `agent.cordis.yml` 同目录，且组合行引用为 `./first-round-gate.mjs`。
- Plan mode 激活后看不到 plan 规则：检查 `plan-context-guard.mjs` 与 `agent.cordis.yml` 同目录，且 `planning` 组内已引用 `./plan-context-guard.mjs`。
- 第一轮空目录是特性：`tools.restrict({ allow: [] })` 遮蔽所有继承工具，不依赖任何工具名清单——**往组合里新增任何工具行都会被第一轮自动遮住**，无需改门控插件。
- 想要「子代理也先想后做」：删掉门控插件里 `isChild`（`session.meta?.origin === "subagent"`）的豁免即可；代价是 workflow/ralph 会把子代理第一轮的纯文本回复当成工作结果。
- Windows 上 bash 工具可用性继承自标准模式（`tool-pwsh` 替代），与本预设无关。

## 迭代提醒

- 本预设没有任何两处耦合的工具名清单；新增工具行 = 改 `agent.cordis.yml` 一行。
- 改过组合或门控插件后重新打 zip（`minimal-zero/` 整个目录就是交付单元）。
