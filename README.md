# 作业帖集控服务器 · Zuoyetie Central Server v2.0

[作业帖桌面端](https://github.com/cyychenyiyicyy/zuoyetie) 的新一代**高性能校园级集控服务器、标准 Material Design 3 管理后台与 1:1 标准 MD3 网页版作业帖**。

零第三方 npm 依赖，基于 **Node.js 24 原生 SQLite WAL（`node:sqlite`）+ SSE 实时事件流 + HTTP Range 零拷贝安装包分发**，单容器即可稳定承载全校几十上百个班级与教室大屏。

## 核心能力

| 模块 | 说明 |
| --- | --- |
| **部署引导与品牌标识** | 首次访问 `/admin` 引导填写**学校名称或服务名称**、管理员账号与批量创建班级（亦支持 `.env` 自动初始化）；客户端连接后自动展示学校/服务名称与班级名 |
| **4 种便捷接入绑定方式** | ① **6 位短配对码审批**（教室大屏免输密码，后台选班一键批准） ② **一键接入串 `ZYT1:...`** ③ **地址自动发现班级 + 加入码/申请审批** ④ **`enrollment.json` 批量零接触预置部署**；每台设备拥有独立可吊销凭证 |
| **三层集控策略引擎** | 支持「全局 → 班级覆盖 → 单设备」三层策略合并与 SSE 秒级下发：主题/字号/启动窗口锁定、卡片工坊/AI Lab/口述 AI/清空作业/抹掉数据/小窗/本地插件开关、只读模式、退出集控锁、统一座号与同步周期 |
| **顶部公告与即时远程弹窗** | 后台发布全校/分班顶部跑马灯公告条；即时向全校/班级/单机推送 MD3 弹窗（支持阅读倒计时锁与实时已读回执进度） |
| **远程插件托管与自动安装** | 托管由 `@zuoyetie/plugin-sdk` 开发的插件包，按全校/班级设为强制安装、推荐或禁用，并统一下发插件设置项 |
| **强制更新与本地安装包镜像** | 支持「不强制 / 强制最新 / **强制指定版本**」；支持一键将 GitHub Releases 安装包或自定义安装包缓存到集控服务器磁盘，教室端默认优先通过本服务器 Range 高速直下并自动校验 SHA-256 |
| **集中 AI 代理池** | 后台可视化配置智谱免费 GLM Flash、多 LLM/ASR Provider 顺序自动降级与班级日配额，API Key 永不下发至客户端 |
| **1:1 标准 MD3 网页版看板** | 访问 `/` 或 `/c/<班级slug>` 即刻呈现与桌面端完全一致的三列 LPT 满高看板、白板/黑板/暖冬圣诞三主题、三段式底栏、登记视图、本周总览、顶部滚动公告与 SSE 实时同步 |

## 快速部署

```sh
git clone https://github.com/cyychenyiyicyy/zuoyetie-server.git
cd zuoyetie-server
cp .env.example .env
docker compose up -d --build --wait
```

启动后打开浏览器：
- **集控管理后台（首次进入自动弹出初始化向导）**：`http://你的地址:8080/admin/`
- **标准 MD3 网页版作业帖**：`http://你的地址:8080/`

也可直接用 Node.js 24 裸机运行：

```sh
node --env-file=.env server.mjs
```

## 向下兼容

若在 `.env` 中配置 `AUTH_CODE`，服务将自动映射默认班级并完整兼容旧版 `/v1/homework`、`/v1/items`、`/v1/public`、`/v1/changes`、`/v1/activate` 与 Android 客户端。
