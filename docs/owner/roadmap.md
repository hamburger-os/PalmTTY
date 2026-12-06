# 当前状态与路线

## 当前阶段：0.4.0 Alpha，独立终端、Agent 重启持久化与可安装发行链

仓库基础已经包含：

- TypeScript/pnpm monorepo，提交 pnpm-lock.yaml，CI 使用 frozen lockfile；
- Windows 优先的 node-pty/ConPTY；
- 每个 Session 独立 detached Worker；
- Worker 持有 PTY、headless xterm、seq、replay 与 exited retention；
- Agent 作为可重启 HTTP/WebSocket 控制面；
- Windows Named Pipe / Unix socket 本地 IPC；
- 每 Session 256-bit secret、READY + authenticated adoption 创建事务与 Worker-owned recovery metadata；
- Agent 启动前 fail-fast preflight：认证/安全配置与 TCP 监听端点；Workspace 改为独立持久化目录，在创建/编辑和 Session 启动时验证；
- Agent 启动并行 rediscovery、认证和有限重试；
- Agent 正常/异常退出不终止 Worker；
- IPC 暂时不可达不会删除可能仍存活 Worker 的 recovery capability；
- Worker 自动重新发布缺失 recovery state，对冲突 recovery authority fail closed；
- persisted PID 仅用于诊断/辅助确认进程明确死亡，不作为 kill authority；
- 未 adoption Worker 通过短创建租约自清理；`adopt` 为幂等提交，可跨 IPC 重连安全重试，确认后才进入持久 Session；
- 单用户 token 登录和 Cookie 会话；
- Origin、安全启动闸门和基础限流；
- 手机终端新增浏览/交互模式切换：浏览模式阻断鼠标输入污染，由 xterm 原生处理未启用鼠标跟踪时的本地历史滚动，交互模式仅发送完整有效 SGR 鼠标事件。旧式二进制鼠标输入不再穿越 UTF-8 PTY 边界；iPhone/Android 真机惯性滚动和备用屏幕行为仍待验证。
- 手机端 Session Workbench（终端 / Git / 文件 / 附件）、xterm/PWA、触摸特殊键栏与按需长文本输入，中文/英文界面切换，并提供明确的终端替换重启动作；Session 附件支持手机/浏览器上传 PNG/JPEG/WebP/GIF、预览、删除和把本地路径安全插入终端，Files 同时可直接预览 Workspace 中的受支持图片；
- Git Source Control 工作台与 Workspace 根目录只读文件浏览/预览/完整文件导出已经作为独立、有界、认证的 Agent API 落地，不复用终端协议；Files 提供 512 KiB 预览与独立 8 MiB 完整文件复制/分享/下载，Git 提供“更改 / 历史”、snapshot-stable cursor 分页、文件级 history、commit changed-files/file-diff，以及受控 stage/unstage/restore/commit/branch/stash/fetch/pull/push；
- 基于 `glisse` 材质的外壳与 PalmTTY 语义内容面视觉系统：明/暗/跟随系统外观、自动/完整/省电渲染质量、reduced-motion 处理与主题审查 skills；
- Ubuntu CI 已覆盖 Linux host runtime；Windows CI 保持 PowerShell 7/ConPTY 路径；macOS adapter 已按同一 Host 模型实现但尚无仓库 CI；
- 当前用户自启动管理已实现：Windows Task Scheduler 登录任务与 Linux `systemd --user`，支持 install/status/restart/uninstall；可选 env-file 避免把 token 值写入 task/unit argv，Linux 会拒绝 group/world 可读的 env-file；
- Windows/Ubuntu 双平台 CI；
- 真正的 detached-process 集成测试：创建 Worker 的 Agent 进程退出后，另一个 Agent 可找回同一活终端及 replay；
- Windows CI 实际启动 PowerShell 7/ConPTY，并验证 resize 与中文 Unicode 往返；
- Pull Request 生产依赖漏洞审计、fail-closed 生产依赖 license policy 检查与 CodeQL；
- root `package.json` 作为唯一 Release/runtime 版本源，私有 workspace package 不再重复维护 version；
- 手动触发的 guarded Release Action：锁定 `main` SHA，针对同一 SHA 重跑 Windows/Ubuntu CI、Security/License、CodeQL，确认主干未前进后创建 annotated tag 与 GitHub Release，最终发布前失败会回滚本次 Tag/Release；真实设备/部署检查保留为推荐证据，不设置无信息增益的人工勾选门禁；
- 四层文档体系、docs-sync Agent Skill 与 Apache-2.0。

## 当前持久化边界

已实现：

- 浏览器关闭/刷新/断网后 Session 继续；
- Agent API/Web 进程重启后 Session 继续；
- Agent 重启后登录 Session 仍然有效（摘要持久化），可直接重新附着原 Session；
- Agent 不在线期间 Worker 仍继续维护终端镜像与 replay。

未实现：

- OS reboot 后原 PTY/Worker 的持久化（Agent 本身可通过 Windows/Linux 当前用户自启动重新拉起）；
- 用户注销后的 PTY 持久化；
- Worker 进程自身死亡后的恢复。

## 仓库治理状态

AI 主维护模式的 main Ruleset 已启用：PR 必须经过 Windows/Ubuntu CI、生产依赖安全/许可证审计和 CodeQL，主干禁止 force push/删除，只允许 squash，并要求解决 review conversation；人工 approval 与 CODEOWNERS approval 不作为硬门槛。正式 Tag 不手工绕过治理，而是在 release PR 合入后由 Release Action 对锁定的 `main` SHA 重新资格验证并发布。

当前 Ruleset 继续作为本阶段正式方案。

## 本阶段已完成：可安装发行链

- Windows x64 per-user installer + portable zip；
- Linux x64 Debian package + portable tar；
- bundled Node + production-only Agent dependency deployment + compiled Web UI；
- installed runtime manifest，生产运行不再依赖 `repoRoot`；
- Windows release-time 预编译 GUI autostart host；
- `palmtty init/info/start/preflight/service/version` installed CLI；
- 脱离 checkout 的安装后 smoke；
- CycloneDX SBOM、`SHA256SUMS` 与 GitHub build provenance；
- Draft Release 资产逐项上传/大小校验后再 promotion。

代码签名凭据仍属于发布运营配置，不应硬编码进仓库；当前流水线已经把 installer 生成与后续 signing boundary 分开，后续可在拥有签名身份时接入 Authenticode，而不需要重构 runtime/package 边界。

## 0.3.0 发布准备与迁移边界（历史）

- 根 `package.json` 仍是唯一版本源，目标发布版本为 `0.3.0`；私有 workspace package 不保存重复版本号，发行标记只由受保护主分支的 Release Action 创建。
- `CHANGELOG.md` 已将此次可见变化从 `Unreleased` 收敛进 `0.3.0`，同时明确升级约束。v0.2.0 → v0.3.0 是允许破坏性变化的 alpha 升级，无自动兼容适配。
- 源码及安装态运行基线统一为 Node 24 LTS。Workspace Store 是 v4-only，既有 v3 数据须停机备份后执行明确的一次性离线转换；不自动加载旧存储。Remote App/WebRTC、旧式应用内嵌和私有 DNS 均已移除。
- 发布前运行 `pnpm check`、`pnpm license:check`、`pnpm release:check -- 0.3.0` 并验证 Windows/Linux 安装态发行包；Release Action 将对锁定提交再次执行所有门禁。
- 主机端已有来自近期 PR 的 Worker 持续性验证与移动端验证，但小屏输入、不同宿主环境和长期运行仍保留实机验收缺口，不标记为已全覆盖。

## 2026-10 架构重构：取消桌面远控

已取消 Remote App/WebRTC 和无人值守 Windows RDP 路线，不保留运行时兼容分支。Workspace Store 升级 V4，仅包含核心 Workspace 与 Terminal Profile；旧 V3 不自动加载。Codex CLI 仍是 Terminal 启动命令。

该阶段引入的第三方 Web 应用启动、独立入口与 Windows 私有 IP 网关已在 2026-12-05 全部移除，见下文。

## 下一阶段优先级

### P0：真实设备与长期运行验证

自动化已经覆盖浏览器重连、Worker IPC、Agent 重启恢复、真实 detached 进程和 Windows ConPTY。下一阶段继续做真实使用验证：

- Codex CLI 长时间交互；
- iPhone/Android 中文 IME 与语音输入；
- Ctrl+C 等交互式中断；
- 手机 Wi-Fi/蜂窝切换、锁屏和恢复；
- Agent 升级/重启期间的真实手机恢复；
- QNAP/Caddy/Tailscale 私有 HTTPS 入口；
- 长时间运行后的内存、Worker 和 recovery-state 清理；
- Windows runtime 文件 ACL 实机检查；
- Windows 新安装 CLI 后通过“重启终端”刷新 Machine/User PATH 的真实宿主验证；
- WSL 发行版枚举、默认 Shell 启动语义、目录选择与 `WSLENV` Workspace 环境转发的真实发行版验证；
- Windows 登录自启动的真实 Task Scheduler/console 可见性验证；Linux `systemd --user` restart、env-file 权限与可选 linger 的真实主机验证。

### P1：安全增强

- Passkey/WebAuthn；
- 登录设备管理与吊销；
- 更完整的本地 IPC/文件权限攻击面测试；
- 更完整但不记录终端内容的安全事件；
- 可信反向代理实机验证。

### P2：增强开发体验

Git 已完成从只读 status/diff 到受控 Source Control 工作台，并补齐适合手机审查历史的第三阶段：Changes/History 分离、snapshot-stable 分页、文件级 history、commit changed-files/file-diff；Files 也已把预览与完整文件 copy/share/download 语义分离。后续继续保持轻量工作台边界。

- 根据真实使用反馈评估更高级 Git 操作（force push、interactive rebase/cherry-pick、reflog、submodule/LFS）；除非有明确需求与独立安全设计，不暴露任意 Git argv；
- 根据真实使用反馈评估受控文件编辑，前置解决并发修改、编码与原子写入；
- 根据真实 Codex/Antigravity/Claude Code 等 CLI 的多模态交互反馈，评估厂商专用 adapter 是否有必要；当前先保持“受控本地附件 + 路径插入”的中立边界，不把任何一个 Agent 的图片消息协议写入核心；
- WSL 实机长期验证与发行版边界测试；
- 增加 macOS CI / 实机验证后再提升其支持等级。

### P3：更强持久化（需要重新设计）

只有出现明确需求时，再评估 OS reboot persistence。它不能简单复用当前 Worker 方案，因为重启后不存在“活 PTY”，需要定义新的任务/状态恢复模型。

## 不应提前做


## 2026-10 完成：移动终端恢复与原生小说朗读

已加入移动端最新状态优先终端恢复及 Files 的只读小说朗读。2026-10-20 朗读进一步升级为完整浏览器 Web Speech API（本地、在线及来源未知声音，远程须明确授权）。阅读位置和播放控制统一；朗读不增加文件写入及终端 Worker 权限。超 8 MiB 文本仍不支持，需要未来另行设计有界分页文件接口；真机后台播放表现仍需验证。

## 2026-10 增量可靠性改进

已实现并测试：手机短暂 socket 断线复用 xterm/seq，长后台或渲染拥堵改用最新有界快照；replay 具备字节与帧数量双预算；本地 Worker IPC 增量帧解析并收紧单帧预算；单终端输入/resize 控制租约与只读观察者；小说章节导航和仅记录匿名全文签名/段落字符偏移的本地进度。仍待推进：PTY→headless 背压闭环的真机压力验证、文件路径原子约束强化、真实手机长时测试，以及超出 8 MiB 小说的分块阅读。不集成额外的云端 TTS API；浏览器自身提供的在线音色以显式授权为隐私边界。


## Node 24 LTS 运行时升级（2026-10）

PalmTTY 源码与发行版本统一迁移至 Node 24 LTS：CI 使用 `.node-version`，Windows/Linux 原生构建、类型定义与发行包一致。


## 2026-12-05 移除 Web 应用集成与主机语音服务（0.4.0）

0.4.0 删除了整个 Web 应用集成子系统与 Agent 侧语音服务，不保留兼容层，也没有替代实现：`integrations.vscodeWeb` / `integrations.harness`、`server.privateGateway`、受管/外部启动引擎、Caddy 私有 IP 网关、内部 CA 与 IP-SAN 证书、`/network-setup/`、生成的防火墙 helper、`/api/v1/integrations*` 路由、本机操作者凭据交接、`pnpm app:authorize`、工作台 `?folder` 动作与首页 Code/Harness 卡片，以及 Qwen3-TTS 回环代理、`speech.qwen` 配置和 `PALMTTY_QWEN_TOKEN`。配置遇到 `integrations`、`speech` 或 `server.privateGateway` 会直接报错，指明该键在 0.4.0 被移除并要求操作者删除对应块。

移除原因：所谓集成框架实际上只是两个硬编码特例；私有网关只为让第三方 Web 应用拿到安全上下文；语音代理则是一条不受 PalmTTY 管理的信任边界，第三方模型服务的运行、权限与生命周期都留在产品之外。

现在的边界是一个 Agent + 独立持久 Session Worker + Web UI（工作区、终端、Git、文件、附件、浏览器本地朗读），没有第三方进程、CA 或反向代理；`lan`、`https`、`reverseProxy` 三种 exposure 语义不变。`pnpm deploy:local` 也不再轮询 integrations，而是构建、预检、安装当前用户自启动后验证 Agent 的 `/api/v1/health`。操作者主机上遗留的私有网络目录、`PalmTTY-PrivateHTTPS` 防火墙规则与设备根证书信任需要手工清理一次，步骤见 [deployment.md](deployment.md)。
