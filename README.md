# 漫流 ScrollToon — 无缝条漫阅读器

专为竖屏长条漫打造的本地离线阅读器，支持浏览器直接预览与 **GitHub 云端自动编译为 Tauri v2 Windows 单文件绿色 `.exe`**。
<img width="2400" height="1733" alt="image" src="https://github.com/user-attachments/assets/1b7a8d5d-c81c-4416-b551-d9e0f291b803" />

<img width="2400" height="1731" alt="image" src="https://github.com/user-attachments/assets/77348594-4026-48f1-a701-9d1b68950f9d" />


## 主要特性
- **严格零缝隙拼接**：`flex-direction: column` + `gap: 0` + `line-height: 0` 竖向无缝连接，跨图分镜不留白线。
- **实时宽度调整**：支持 `360px ~ 1600px` 滑块调节、`[-]`/`[+]` 步进、以及 `100% 铺满窗口` 一键切换，并保持当前阅读位置。
- **文件夹 & 压缩包支持**：
  - 支持直接选择或拖入漫画文件夹（自动识别子目录多话连读，自然序号排序）。
  - 支持 `.zip` / `.cbz` 压缩包（内置零依赖流式懒解压引擎，兼容 UTF-8 与中文 GBK/GB18030 文件名）。
- **沉浸式体验**：暗夜黑 / 柔雾灰 / 暖纸白三套背景主题、单击隐藏悬浮栏、自动匀速滚动、阅读进度自动记忆。

---

## 一、本地直接预览使用

### 方式 1：浏览器本地服务（推荐）
双击项目根目录的 `启动阅读器.bat`，或运行：
```bash
python server.py 8765
```
然后在浏览器打开 `http://127.0.0.1:8765` 即可使用（点击「体验示例条漫」可直接预览无缝拼接与调宽效果）。

### 方式 2：直接打开静态页面
也可以直接用现代浏览器打开 `web/index.html`。

---

## 二、上传到 GitHub 云端编译成 Tauri 绿色版 `.exe`

项目已配置好完整的 **Tauri v2** 工程（`src-tauri/`）与 GitHub Actions 自动编译工作流（`.github/workflows/build-windows-portable.yml`），无需在本地安装 Rust 或 Node.js。

### 操作步骤
1. 在 GitHub 新建一个仓库（公开或私有均可）。
2. 将本项目全部文件推送到 `main`（或 `master`）分支：
   ```bash
   git init
   git add .
   git commit -m "init: ScrollToon webtoon reader"
   git branch -M main
   git remote add origin https://github.com/<你的用户名>/<你的仓库名>.git
   git push -u origin main
   ```
3. 推送后进入 GitHub 仓库的 **Actions** 页面，等待 **Build Windows Portable EXE (Tauri v2)** 运行完成（约 2~4 分钟）。
4. 在工作流运行详情页底部的 **Artifacts** 中下载 `ScrollToon-Windows-Portable`，解压即可得到绿色免安装单文件 `ScrollToon-Portable.exe`（双击直接运行，依赖 Windows 10/11 系统自带的 WebView2）。
5. 如需自动生成 **GitHub Release** 发布页，只需推送一个 `v` 开头的标签：
   ```bash
   git tag v1.0.0
   git push origin v1.0.0
   ```
   Actions 会自动把 `ScrollToon-Portable.exe` 和压缩包发布到 Releases。
