# 作业帖集控服务器 · Zuoyetie Central Server v2.0

[作业帖桌面端](https://github.com/cyychenyiyicyy/zuoyetie) 与 [作业帖安卓端](https://github.com/cyychenyiyicyy/zuoyetie-android) 的**唯一校园级集控服务器**，内置：
- **标准 Material Design 3 管理后台**（`/admin/`）
- **标准 MD3 教室大屏网页看板**（`/`）
- **Mobile-First 手机网页版与 PWA**（`/m/`，与安卓 APP 同构，家长/学生页面不含管理后台入口）

零第三方 npm 依赖，基于 **Node.js 24 原生 SQLite WAL（`node:sqlite`）+ SSE 实时事件流 + Ed25519 局域网指令/插件/更新签名 + HTTP Range 零拷贝安装包分发**，单容器即可稳定承载全校几十上百个班级与教室大屏。

---

## 核心能力

| 模块 | 说明 |
| --- | --- |
| **一次性初始化向导** | 首次访问 `/admin/` 填写**学校名称或服务名称**（占位符示例：`示例中学`）、管理员账号与初始班级；初始化完成后向导闸门永久关闭，无法再建管理员 |
| **硬件锚定与 4 种接入方式** | 每台教室机上报 `machineId` + `macAddress` 自动去重并检测克隆母盘；支持：① **全校一行命令零接触部署**（MAC/IP/主机名自动分班） ② **6 位配对码审批** ③ **一键接入串 `ZYT1:...`** ④ **班级专属设备绑定码** |
| **四权分立与默认隐私保护** | 班级默认**不公开**；公开链接仅暴露近 N 天（默认 7 天）作业且过滤敏感备注与缺交/请假座号；**只读码 / 编辑码 / 设备入网码 / AI 代理**四权严格拆分，改码即时吊销旧凭证 |
| **三层集控策略 + 历史回滚** | 支持「全局 → 班级局部覆盖 → 单设备」三层策略继承与中文可读审计日志，支持一键回滚历史版本、设置锁 + PIN、离线应急退出 PIN、开机前台自启、科目/常用词下发、节日/学校弹性卡片样式预设 |
| **顶部公告与即时远程弹窗** | 全校/分班顶部滚动公告条；即时推送带倒计时锁与已读回执的远程弹窗；`clear_day` 严格校验目标日期且新设备永不执行入网前旧指令 |
| **安全插件与更新分发** | 集控插件默认仅允许纯声明式（Node 脚本需管理员显式放行），全链路 **Ed25519 签名 + SHA-256 校验**；更新支持最新 / 指定版本 / 一键回滚、按班范围生效与本地磁盘镜像缓存加速 |
| **全量备份与运维运维** | 一键导出/恢复含 WAL 快照、策略、插件与更新元数据的 `.zytbak.gz` 全量备份；内置学期历史归档、旧版 `homework.json` 校验迁移、磁盘清理与轮转日志 |

---

## 快速部署（校园局域网推荐）

### Docker Compose（推荐）

```sh
git clone https://github.com/cyychenyiyicyy/zuoyetie-server.git
cd zuoyetie-server
cp .env.example .env
docker compose up -d --build --wait
```

> **说明**：`compose.yaml` 默认监听 `0.0.0.0:8080`、时区 `TZ=Asia/Shanghai`，数据卷沿用 `homework:/data`（从 v1.x 原地升级不丢数据）。

启动后在局域网浏览器打开：
- **集控管理后台（首次进入弹出一次性初始化向导）**：`http://<服务器局域网IP>:8080/admin/`
- **教室大屏网页看板**：`http://<服务器局域网IP>:8080/`
- **手机端 PWA（家长/学生）**：`http://<服务器局域网IP>:8080/m/`

### 裸机运行（Node.js 24+）

```sh
cp .env.example .env
node --env-file=.env server.mjs
```

`.env.example` 默认 `DATA_DIR=./data`（裸机无需 root 权限），`PUBLIC_READ=0`（默认关闭匿名公开）。环境变量仅用于首次初始化默认值，初始化完成后请以管理后台配置为准。

### 教室机一行命令部署

登录 `/admin/` → **「设备与绑定」** 即可复制为本服务器生成好的 Linux（用户目录免 `sudo`）或 Windows（免 UAC）一行安装脚本，自动完成下载、桌面图标、前台开机自启与接入集控。

---

## 安全与公网部署提醒

- 本服务默认设计用于**校园局域网内网部署**，请勿在未配置反向代理 HTTPS 的情况下直接将 8080 端口暴露到公网。
- 如确需公网访问：请在前方配置 Nginx / Caddy HTTPS（TLS 终止），并仅开放必要端口、为管理后台设置高强度密码、配置 `TRUST_LOCAL_PROXY=1` 以便限流器正确识别来源 IP。
- 局域网 HTTP 环境下，服务器启动时会自动生成 Ed25519 密钥对（`central-signing.pem`），用于对远程指令、插件清单与更新指令签名；客户端在绑定时固定公钥（TOFU）并强制校验 SHA-256。

---

## 向下兼容

若在 `.env` 中配置 `AUTH_CODE`，仅对默认班级生效（不会成为全校编辑钥匙），同时保持兼容旧版 `/v1/homework`、`/v1/items`、`/v1/public`、`/v1/changes`、`/v1/activate` 与旧版客户端。已有 `homework.json` 可通过启动迁移或后台「数据与备份 → 导入旧版 homework.json」安全迁入并自动校验归档。

---

## 开源协议（AGPL-3.0）

- **本仓库（`zuoyetie-server`）自 `v2.0.0` 起采用 [GNU AGPL-3.0](LICENSE) 开源协议**（网络服务形式部署与修改后须按 AGPL-3.0 第 13 条向网络交互用户提供对应完整源码，前端页面已内置源码获取入口）。
- **版本分界线**：此前以 MIT 发布的 `v1.2.0` 及以前版本**永久按 MIT 许可证计算**，不受本次变更影响；AGPL-3.0 仅自 `v2.0.0` 起生效。
- 配套桌面端 [`zuoyetie`](https://github.com/cyychenyiyicyy/zuoyetie) 与安卓端 [`zuoyetie-android`](https://github.com/cyychenyiyicyy/zuoyetie-android) 自 `v2.0.0` 起采用 GPL-3.0 + 插件例外条款；插件 SDK `@zuoyetie/plugin-sdk` 保持 MIT。
