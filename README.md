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
- 播放/暂停按钮会真正暂停或恢复播放；暂停时停止当前音频连接。
- 音量滑条显示百分比数字；刷新、播放/暂停使用圆形图标按钮。
- 一键用系统默认浏览器打开当前直播间。
- 关闭按钮可设置为最小化到托盘、直接退出或每次询问；电源按钮始终直接退出。

## 下载与使用

当前版本：**v1.8.0**

### 如何下载 Release 版本

1. 打开 [Releases 页面](https://github.com/FireLeaf-Latsi/Listening/releases)。
2. 找到 **Listening v1.8.0**。
3. 在 **Assets** 中下载 [`Listening-1.8.0-win-x64.zip`](https://github.com/FireLeaf-Latsi/Listening/releases/download/v1.8.0/Listening-1.8.0-win-x64.zip)。
4. 解压压缩包，运行其中的 `Listening.exe`。

> 代码页上的 “Download ZIP” 只是源码；要直接使用程序，请下载 Release 里的 `Listening-1.8.0-win-x64.zip`。

- 系统要求：Windows 10/11 x64。
- 单文件便携版，无需安装 Node.js 或 Electron。
- 当前构建未签名，Windows SmartScreen 可能提示；确认来源可信后再运行。
- Release 压缩包 SHA-256：`3E02E485856F97794B9BA61DB321855C7E7E582FC2F2185B40C14531C58C5620`
- EXE SHA-256：`3F84B2C6F53BC04F83BAFCD18F51F9590647696B5694ED4C155CE5E4649560B9`
- 压缩包内的 `SHA256SUMS.txt` 也包含校验值。

首次运行会把 Electron 运行时解压到 `%LOCALAPPDATA%\Listening\app-1.8.0`，后续启动直接复用；账号和设置保存在 `%APPDATA%` 下的用户目录中。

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

前置：Windows 10/11、Node.js 20+、npm。

```powershell
npm install
npm start
```

## 构建

标准便携版：

```powershell
npm run build
```

生成 `dist\Listening.exe`。这是 electron-builder 的标准便携版。

本仓库发布包使用的是自定义 NSIS 封装（首次运行缓存运行时）：

```powershell
npm run build:dir
makensis build-portable.nsi
```

`build-portable.nsi` 需要把 `app-1.8.0` 中的版本号与 `package.json` 保持一致；`makensis` 需在 `PATH` 中。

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
build-portable.nsi    自定义便携版 NSIS 封装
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
- 使用 1.8.0 或更高版本，并先用 Release 压缩包验证。

## 第三方组件

- Electron 33.2.0，MIT
- mpegts.js 1.8.0，Apache-2.0，许可证全文见 `renderer/mpegts.LICENSE`
- hls.js 1.7.5，Apache-2.0，许可证见 `renderer/hls.LICENSE`

完整说明见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

## 开源协议

本项目以 **MIT License** 开源，完整协议见 [LICENSE](LICENSE)。

第三方组件许可证见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)：

- Electron 33.2.0（MIT）
- mpegts.js 1.8.0（Apache-2.0）
- hls.js 1.7.5（Apache-2.0）
