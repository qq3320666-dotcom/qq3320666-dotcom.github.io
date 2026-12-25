---
title: 反重力+deepseek+本地Ollama+workbudy限时0积分四轨制省额度指令
date: 2026-12-25 10:07:09
tags:
categories:
  - AI指令
description: "**一句话功能**：你只管和 Antigravity 提需求、定方向，扫仓库/改代码/跑测试默认派给本机免费离线模型（RTX 4050 + Ollama），代码不离本机且绝不偷切云端；需要提速或白嫖限免算力时，可按单个非敏感项目手动切换“本地+云端混合 / 纯云端 DeepSeek / WorkBuddy 限免 CLI”，用完自动切回纯本地。"
---

# DSH本地总控 · 最新使用与回滚说明（四档完整版）

> 更新日期：2026-12-25  
> 锁定版本：`@deepseek-ai/dsh@0.2.2-rc.5` · `@zseven-w/dsh-crew@0.1.0-rc.15` · `pnpm@10.12.1` · `Ollama 0.40.26` · `@tencent-ai/codebuddy-code@2.191.9`  
> 本机模型：`qwen2.5-coder:7b`（存放在 `E:\OllamaModels`，8192 上下文，FlashAttention + `q8_0` KV 缓存，实测 ~24.7 tok/s）

## 一句话功能
你只需和 Antigravity 提需求、定方向，扫仓库/改代码/跑测试默认派给本机免费离线模型（RTX 4050 + Ollama），代码不离本机且绝不偷切云端；需要提速或白嫖限免算力时，可按单个非敏感项目手动切换“本地+云端混合 / 纯云端 DeepSeek / WorkBuddy 限免 CLI”，用完自动切回纯本地。

---

## 一、四档模式对比

| 档位 | 口令 | 适用场景 | 底层模型与费用 | 安全护栏 |
|---|---|---|---|---|
| **1. 纯本地（默认）** | `开启DSH` / `切回本地` | 隐私 / 公司 / 保密项目 | 本机 `qwen2.5-coder:7b`（**0 元**） | 硬锁 `mode: "hub"`，断线直接报错，**绝不自动回落云端** |
| **2A. 本地+WorkBuddy 免费混合** | `切免费混合 <路径>` / `切混合 WorkBuddy <路径>` | 非敏感项目 **0 元白嫖提速** | 简单活跑本机免费 Ollama；难活跑官方 WorkBuddy CLI（`hy4.1-flash-free`，**0 积分**） | 扫敏感文件 + 限免期自动检测（至 2027-01-31 全天免费）+ 提醒顶掉桌面端，用完自动回本地 |
| **2B. 本地+DeepSeek 混合** | `切混合 <路径>` | 非敏感项目省钱提速 | `ds-flash` 跑本机免费 Ollama；`ds-pro` 跑官方 DeepSeek Pro | 扫敏感文件 + 消费上限 & 新加坡峰时提醒，用完自动清 Key 回本地 |
| **3. 纯云端 DeepSeek** | `切云端 <路径> [flash\|pro]` | 公开项目全速冲刺 | 官方 `deepseek-v4-flash` / `pro`（读 `.env`） | 扫敏感文件 + 消费上限 & 新加坡峰时提醒，用完自动回本地 |
| **4. WorkBuddy 限免 CLI** | `切WorkBuddy <路径>` | 非敏感项目白嫖云端算力 | 官方 `codebuddy` CLI（`hy4.1-flash-free`，**0 积分**） | 扫敏感文件 + 限免期自动检测（2026-12-24~2027-01-31 全天免费）+ 提醒会顶掉桌面端 |

---

## 二、完整一键口令表（任意新对话直接喊）

| 你说的话（一键口令） | AI 自动帮你做的事 |
|---|---|
| **`开启DSH`** / **`开启本地编码`** / **`启动DSH`** | 按需拉起 Ollama（`E:\OllamaModels`）+ `dsh web`（`127.0.0.1:3080`），强制锁死纯本地 `hub` 档 |
| **`关闭DSH`** / **`关闭本地编码`** | 关停 `dsh web`（保留 Ollama） |
| **`彻底关闭DSH`** | 同时关停 `dsh web` 和 Ollama，瞬间释放 ~5 GB 显存 |
| **`DSH状态`** / **`查看DSH状态`** | 一眼汇报：当前档位（纯本地 / 混合 / 纯云端）、Ollama 与 `dsh web` 状态、联网搜索开关、RTX 4050 显存占用 |
| **`开工 <项目路径>`** | 先问你选哪一档、是否“严格保密”，并自动切 Git 安全分支 `dsh/<任务名>-<时间>`（拒绝直接改 `main`/`master`） |
| **`切混合 <项目路径>`** | 敏感文件扫描 + 消费上限/新加坡峰时提醒 → 确认后开启本地 `flash` + 云端 DeepSeek `pro`，用完自动清 Key 切回纯本地 |
| **`切云端 <项目路径>`**（可加 `flash` 或 `pro`） | 敏感文件扫描 + 消费上限/新加坡峰时提醒 → 确认后开启纯云端 DeepSeek API，用完自动切回纯本地 |
| **`切WorkBuddy <项目路径>`** / **`切CodeBuddy <项目路径>`** | 敏感文件扫描 + 自动核对限免时段（`hy4.1-flash-free` 至 2027-01-31 全天 0 积分；老 `hy4` 仅 23:00–08:00 免费）+ 提醒会顶掉桌面端 → 确认后走官方 `codebuddy -p` 执行 |
| **`切回本地`** | 立刻强制还原 `config.json` 为纯本地默认档（`mode: "hub"`） |
| **`关闭联网搜索`** / **`开启联网搜索`** | 一键开关 DSH 里的 `tool-web` 联网搜索并自动重启 `dsh web`（保密项目临时断网很方便） |
| **`回滚DSH`** | 展示安全卸载或还原原配置备份步骤，等你确认后执行 |

---

## 三、费用与避坑提醒

1. **DeepSeek 官方 API（混合 / 纯云端档）**：
   - 首次使用前先到 [platform.deepseek.com](https://platform.deepseek.com) 设月度消费上限，再把 `sk-...` 填入 `C:\Users\admin、\.config\dsh-crew\.env`（已锁定仅本人读写且不进 Git）。
   - **新加坡时间工作日 09:00–18:00** 为峰时计费翻倍，脚本会自动提醒，非紧急批量任务建议放谷时跑。
2. **WorkBuddy 限免 CLI 档**：
   - `hy4.1-flash-free` 在 **2026-12-24 至 2027-01-31** 全天 24 小时 0 积分（有每日额度上限，**切勿触发画图/生视频等多模态任务**，那些会扣积分）。
   - 老 `hy4` (preview) 仅 **23:00–次日 08:00** 免费。
   - CLI 登录与 WorkBuddy 桌面端**互相顶号**，错开使用；随时可在 [https://copilot.tencent.com](https://copilot.tencent.com) 查实时积分流水（看网页不顶号）。
3. **严格保密项目**：
   - 需要看代码 `git diff` 原文前，AI 会先用大白话说明“外传给 Antigravity 云端”的风险，默认“不看”。
   - 若不想搜索词外传，开工前先喊一句 **`关闭联网搜索`**。

---

## 四、一键回滚命令

```powershell
# 1. 仅卸载 Antigravity MCP 接入（保留本地环境）
node "$env:USERPROFILE\.dsh\profiles\web\node_modules\@zseven-w\dsh-crew\src\install\cli.mjs" uninstall-agy
# 或直接还原备份：
Copy-Item "$env:USERPROFILE\.gemini\config\mcp_config.json.bak.20261225-094218" "$env:USERPROFILE\.gemini\config\mcp_config.json" -Force

# 2. 彻底卸载 DSH 与 CodeBuddy CLI
& "$env:USERPROFILE\.config\dsh-crew\scripts\start-local-dsh.ps1" -Stop
npm uninstall -g @deepseek-ai/dsh @tencent-ai/codebuddy-code
Remove-Item -Recurse -Force "$env:USERPROFILE\.config\dsh-crew"
```
