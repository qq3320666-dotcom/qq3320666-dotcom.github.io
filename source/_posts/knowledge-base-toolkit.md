---
title: 知识库与网盘工具「三件套」使用说明
date: 2026-12-25 10:22:38
tags:
categories:
  - AI指令
description: 这三个 Skill 分别对应**本地笔记库（Obsidian）**、**私有化 AI 研究工作台（Open Notebook）**与**云端网盘（Google Drive）**，互不冲突，按你的资料存放位置和用途直接调用。
---

## 一、快速对照：什么时候用哪个？

| Skill 名称 | 对应工具 | 核心定位 | 典型用途 |
| :--- | :--- | :--- | :--- |
| `Obsidian Automation` | Obsidian 本地库 | 个人知识库自动化管理 | 自动整理笔记、建立双向链接、归档模板与知识库工作流 |
| `open-notebook` | Open Notebook（开源 NotebookLM） | 本地私有化 AI 研究与文档分析 | 导入 PDF/音视频/网页/Office 文档、生成摘要与多角色播客、基于资料库问答 |
| `gdrive` | Google Drive | 云端文件与协作网盘管理 | 搜文件、看目录、上传/下载/移动/重命名、导出 PDF/MD/CSV、查评论与改权限 |

---

## 二、分技能使用指南

### 1. Obsidian 自动化（`Obsidian Automation`）
- **适用场景**：管理本地 Obsidian Vault，减少手动整理、打标签和连双链的重复劳动。
- **能做什么**：
  - 自动化整理和归档日常笔记。
  - 自动发现并建立笔记间的双向链接（WikiLinks）。
  - 执行个人知识库批处理工作流。
- **使用方式**：直接说明你的 Vault 路径（或当前工作区）和整理需求即可。

### 2. 开源 NotebookLM（`open-notebook`）
- **适用场景**：需要保护数据隐私（自托管）、又想体验类似 Google NotebookLM 的多源资料深度研究与播客生成。
- **支持的数据源**：PDF、视频、音频、网页、Office 文档等。
- **核心功能**：
  - 按主题创建笔记本（Notebook）并批量导入多源研究资料。
  - 自动生成 AI 笔记、结构化摘要与自定义内容转换。
  - **多角色播客生成**：把枯燥的资料转成双人/多人对话音频。
  - **上下文精准问答与检索**：支持全文搜索与向量语义搜索。
  - **多模型支持**：兼容 16+ 家 AI 提供商（含本地 Ollama、OpenAI、Anthropic、Google、Groq、Mistral 等）。

### 3. Google Drive 云盘管理（`gdrive`）
- **适用场景**：处理 `drive.google.com` 链接、管理云端文件或同步本地与云端资料。
- **能做什么**：
  - 浏览指定文件夹内容、按关键词搜索文件。
  - 下载云端文件到本地、上传本地文件、原地更新文件。
  - 移动、复制、重命名文件与文件夹。
  - 将 Google 文档/表格/幻灯片导出为 **PDF、Markdown 或 CSV**。
  - 读取或添加文件评论、查看或修改共享权限。
- **注意边界**：不用于直接在线编辑 Google Docs / Sheets / Slides 的正文内容（仅做导出、管理与权限操作）。

---

## 三、一句话上手示例

- **整理 Obsidian**：
  > 帮我用 Obsidian Automation 整理 `D:\Obsidian\工作库` 里本周的散乱笔记，按主题归档并补上双向链接。
- **用 Open Notebook 研读资料**：
  > 用 `open-notebook` 建一个“2026 电商运营”笔记本，把这几个 PDF 和网页导入进去，帮我出一份核心摘要和一期播客。
- **操作 Google Drive**：
  > 帮我看下这个 Google Drive 文件夹里有哪些文件，把最新的策划案导出成 Markdown 下载到本地。
