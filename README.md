# 我的博客

使用 [Hexo](https://hexo.io/) + [Butterfly](https://butterfly.js.org/) 主题搭建，通过 GitHub Actions 自动部署到 GitHub Pages。

## 本地预览

```bash
npm install
npm run server
```

浏览器打开 http://localhost:4000

## 写文章

```bash
hexo new "文章标题"
```

编辑 `source/_posts/` 下生成的 Markdown 文件，然后：

```bash
git add .
git commit -m "新增文章"
git push
```

GitHub Actions 会自动构建并部署，稍等片刻后访问 https://qq3320666-dotcom.github.io 即可看到更新。

## 配置

- 站点配置：`_config.yml`（标题、作者、URL 等）
- 主题配置：`_config.butterfly.yml`（菜单、头像、深色模式等）

## 部署说明

`.github/workflows/deploy.yml` 会在每次 push 到 `main` 分支时：
1. 安装依赖
2. 执行 `hexo generate` 生成静态文件
3. 部署到 GitHub Pages
