# Listening

B站直播纯音频悬浮小控件。优先播放直播间的独立纯音频 FLV；对于只提供 HLS 视频流的直播间，会回退到 HLS 音频输出（画面不可见）。支持关注列表、聊天弹幕、登录、托盘后台和后台记录弹幕。

- GitHub 仓库：<https://github.com/FireLeaf-Latsi/Listening>
- 开源协议：[MIT License](LICENSE)
- 下载地址：<https://github.com/FireLeaf-Latsi/Listening/releases>

> 本项目是第三方工具，与哔哩哔哩没有隶属或合作关系。请遵守所在地区的法律法规和平台使用规则。

## 功能

- 优先播放 B 站直播间的独立音频 FLV，不加载视频画面；没有 FLV 时回退到 HLS 音频输出。
- 无边框、可拖动的 Windows 悬浮小控件，关闭窗口后可驻留托盘。
- 查看当前账号关注中正在直播的直播间，并快速切换。
- 当前房间弹幕后台记录：聊天面板关闭时仍保留最近消息，切换房间时清空。
- 登录 B 站账号后在聊天区发送弹幕；登录使用 B 站官方页面，支持扫码、密码和短信验证码。
- 一键用系统默认浏览器打开当前直播间。
- 关闭按钮可设置为最小化到托盘、直接退出或每次询问。

## 下载与使用

当前版本：**v1.9.2**

### 如何下载 Release 版本

1. 打开 [Releases 页面](https://github.com/FireLeaf-Latsi/Listening/releases)。
2. 找到 **Listening v1.9.2**。
3. 在 **Assets** 中下载 [`Listening-1.9.2-win-x64.zip`](https://github.com/FireLeaf-Latsi/Listening/releases/download/v1.9.2/Listening-1.9.2-win-x64.zip)。
4. **完整解压**压缩包，进入解压出的文件夹，运行其中的 `Listening.exe`。

> 代码页上的 “Download ZIP” 只是源码；要直接使用程序，请下载 Release 里的 `Listening-1.9.2-win-x64.zip`。
>
> **不要只把 `Listening.exe` 单独拖出来**：它旁边的 `Listening-runtime.exe`、`resources`、DLL 等文件都是运行必需的。也不要每次运行都重新解压一份。
>
> `Listening.exe` 是一个很小的启动器：它会带上 `--no-stdio-init --disable-gpu-sandbox` 参数启动同目录的 `Listening-runtime.exe`。请不要删除、改名或直接双击 `Listening-runtime.exe`。

### 权限与 SmartScreen

从 1.9.0 起不再使用自解压 NSIS 外壳，而是直接分发解压即用的 Electron 目录。

> 1.9.2 使用**稳定版 Electron 45.8.2**。在 Windows 的 `NUL` 设备不可用时，Electron 33 及稳定版 45 仍会在原生启动阶段崩溃（`EXCEPTION_BREAKPOINT`，Electron issue #44881）。Electron 官方对此场景给出的方案是显式传入 `--no-stdio-init`；因此 `Listening.exe` 启动器会传入该参数。46 beta 的自动修复未能在本机解决问题，所以已回退到稳定版 45.8.2。
>
> 本机还会遇到 Electron **GPU 子进程崩溃循环**：托盘图标闪一下后应用退出。原因是 GPU 子进程的沙箱无法读取当前 Windows 用户目录中的安装文件。启动器额外传入 `--disable-gpu-sandbox` 后应用稳定运行；窗口、托盘和音频仍可用。

- **不需要安装，也不需要管理员权限**；请不要右键选择“以管理员身份运行”。
- 建议解压到用户可写目录（如 `D:\Apps\Listening` 或桌面），不要放进 `C:\Program Files`。
- 当前构建**未签名**，第一次运行 `Listening.exe` 时可能看到 SmartScreen 提示。确认来源后点击「更多信息 → 仍要运行」。
- 同一个已解压的 `Listening.exe` 被允许运行后，后续正常启动不应重复出现 SmartScreen；**如果每次仍提示，请检查旧快捷方式/文件属性里的“以管理员身份运行此程序”是否被勾选，以及 Windows 11 的 Smart App Control 或企业安全策略**。
- 旧版 1.8.0 的 `%LOCALAPPDATA%\Listening\app-1.8.0` 缓存可以删除；1.9.0 起不再使用自解压缓存目录。
- 账号、设置仍保存在 `%APPDATA%` 下的用户目录中。

- 系统要求：Windows 10/11 x64。
- 无需安装 Node.js 或 Electron，也不需要安装程序。
- Release 压缩包和 EXE 的 SHA-256 请以对应 Release 页面及包内 `SHA256SUMS.txt` 为准。
- 要完全消除未签名首次提示，需要正式代码签名或 Microsoft Store 分发。

### 快速操作

- 拖动：按住顶部标题栏拖动。
- 关注：查看关注中正在直播的房间，或输入直播间号进入。
- 聊天：聊天面板关闭后仍在后台记录当前房间弹幕。
- 设置：顶部齿轮图标；可设置关闭行为和窗口置顶。
- 跳转：底部外部链接图标，用默认浏览器打开当前直播间。
- 播放/暂停：底部圆形按钮，暂停后再次点击会重新连接当前房间。
- 托盘：单击显示/隐藏；右键可播放/暂停、刷新、退出。

## 播放模式与兼容性

- 正常情况下使用 B 站独立纯音频 FLV，不下载视频画面。
- 如果某个直播间只返回 HLS（fMP4/TS）流，程序会回退到 HLS 音频输出；该回退需要下载 HLS 分片，画面仍然不可见。
- 播放/暂停按钮会暂停实际媒体并断开当前连接；恢复播放会重新获取当前房间音频地址。
- 1.8.0 已移除之前不稳定的「隐身/在线」切换和进房上报，避免切换时出现随机错误。

## 账号与隐私

- 登录在 B 站官方登录页完成，本程序不读取或保存你的密码。
- Cookie 保存在本机 Electron 的 `persist:bili` 会话分区中，用于访问 B 站接口；不发送到第三方服务器。
- 音频请求由本地 `127.0.0.1` 随机端口代理，并带随机 token。
- 程序不包含统计、遥测或自动更新服务器。
- 程序不会隐藏到 B 站的 HTTPS 流量；代理、路由器或安全软件仍可能看到目标域名和连接信息。

## 从源码运行

前置：Windows 10/11、Node.js 22.12+、npm。

```powershell
npm install
npm start
```

## 构建

构建解压即用的 Windows x64 目录：

```powershell
npm run build
```

输出为 `dist\win-unpacked\Listening.exe`（Electron 运行时）。发布前按下面步骤生成启动器和最终目录：

```powershell
# 1) 运行时改名；它必须由启动器带 --no-stdio-init 启动
Rename-Item dist\win-unpacked\Listening.exe Listening-runtime.exe

# 2) 编译启动器（使用 Windows 自带 .NET Framework 的 csc）
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /optimize+ /win32icon:assets\icon.ico /out:dist\win-unpacked\Listening.exe launcher\ListeningLauncher.cs /r:System.Windows.Forms.dll

# 3) 打包
Copy-Item -Recurse dist\win-unpacked dist\Listening-1.9.2-win-x64
Compress-Archive -Path dist\Listening-1.9.2-win-x64 -DestinationPath dist\Listening-1.9.2-win-x64.zip
```

1.9.0 起不再使用自解压 NSIS 封装；1.9.2 改用稳定版 Electron 45.8.2，并通过 `Listening.exe` 启动器向 `Listening-runtime.exe` 传递 `--no-stdio-init --disable-gpu-sandbox` 参数。

## 项目结构

```text
main.js               Electron 主进程：窗口、托盘、登录、配置、IPC、退出行为
preload.js            contextBridge 暴露受限 API
lib/bili.js           B 站 API 客户端、WBI 签名、弹幕和音频地址解析
lib/audio-proxy.js    本地音频 FLV 代理和纯音频校验
renderer/             悬浮控件 UI、播放器、关注列表、聊天和设置
  app.js
  index.html
  styles.css
  mpegts.min.js
  hls.min.js
assets/               图标
tools/                图标生成脚本
launcher/             C# 启动器：带 --no-stdio-init 启动 Electron 运行时
```

## 已知限制

- 仅支持 Windows x64。
- 只支持 `live.bilibili.com` 的普通直播间；加密或特殊权限直播间可能没有独立音轨。
- 关注、登录和发弹幕依赖 B 站登录态，登录失效时需要重新登录。
- 弹幕长度和发送频率最终受 B 站服务器规则限制。
- B 站接口变更可能导致功能失效。
- 当前构建未签名，首次运行可能触发 SmartScreen 提示。
- 仅提供 HLS 的直播间会下载视频分片来提取声音，带宽和 CPU 占用会高于纯音频 FLV 房间。

## 常见问题

### `net::ERR_BLOCKED_BY_CLIENT`

1.4.0 起 CSP 已允许 `wss://*.bilibili.com:*`（弹幕服务器常用非默认端口）；1.5.0 起 API 优先使用 Node 网络栈并带会话 Cookie，避免 Chromium `session.fetch`/`webRequest` 被拦截。若仍出现：

- 检查安全软件、代理、VPN 或企业网络策略是否拦截了 `Listening.exe` 或 B 站域名；
- 在符合政策的前提下，将 `*.bilibili.com`、`*.hdslb.com` 和本机 `127.0.0.1` 加入允许列表；
- 使用 1.9.2 或更高版本，并先用 Release 压缩包验证。

## 第三方组件

- Electron 45.8.2，MIT
- mpegts.js 1.8.0，Apache-2.0，许可证全文见 `renderer/mpegts.LICENSE`
- hls.js 1.7.5，Apache-2.0，许可证见 `renderer/hls.LICENSE`

完整说明见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

## 开源协议

本项目以 **MIT License** 开源，完整协议见 [LICENSE](LICENSE)。

第三方组件许可证见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)：

- Electron 45.8.2（MIT）
- mpegts.js 1.8.0（Apache-2.0）
- hls.js 1.7.5（Apache-2.0）
