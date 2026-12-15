# 作业帖服务端

[作业帖桌面端](https://github.com/cyychenyiyicyy/zuoyetie) 的独立配套项目，供 [Android](https://github.com/cyychenyiyicyy/zuoyetie-android) 与教室电脑共用。MIT，Node.js 24，无 npm 依赖。每个实例对应一个班级，持码人可读写整个班级的作业。请只给可信成员发码。

## 网页看板（预构建极速 HTML · 手机端全面适配）

打开部署地址（子路径部署请保留结尾的 `/`）。服务端内置提前构建好的轻量级原生 HTML 页面（`web/index.html`，零 WASM / 零外链依赖，打开即现无需等待加载），完整适配手机端与桌面端，支持「作业看板」与「缺交登记」双模式、深浅色切换与主屏幕图标（PWA）。若要公开作业，设置 `PUBLIC_READ=1`。所有访问者都能查看全班的历史作业、缺交登记与备注，请勿在作业中填写敏感个人信息。未开启时只有输入授权码才能加载作业。浏览器仅在当前页面内保留凭证，刷新或退出编辑即回到访客模式。修改通过修订号实时通知已连接的页面。

支持六位数字码，也支持 16 至 256 位随机 ASCII 密钥。六位码更容易猜测，建议仅在可信班级范围分发。每十分钟最多允许同一来源 6 次失败，总计 80 次失败。直接暴露的容器请保留默认配置。仅在本机可信反向代理覆写 X-Real-IP 且应用只监听回环地址时可开 TRUST_LOCAL_PROXY=1。

## 部署

1. 安装 Docker 和 Compose，克隆此仓库，进入目录。
2. 执行以下命令。授权码由部署者生成，请妥善保存 .env。

```sh
umask 077
echo "AUTH_CODE=$(openssl rand -hex 32)" > .env
docker compose up -d --build --wait
curl -fsS http://127.0.0.1:8080/health
```

3. 使用 HTTPS 反向代理指向 127.0.0.1:8080。以 Caddy 为例，将下方域名改成已解析到本机的域名，确保 80/443 可达。请限制访问频率，避免记录请求体和 Authorization 头。

```
homework.example.org {
  reverse_proxy 127.0.0.1:8080
}
```

4. 在桌面端「设置 → 作业同步」及手机输入同一 HTTPS 根地址和 .env 里的 AUTH_CODE。首次同步会合并本地作业，请先导出备份。一个实例只运行一个进程，使用独立的 homework 卷。定期备份卷内 homework.json。轮换授权码后再次执行 docker compose up -d 并更新所有客户端。切勿把数据卷、.env 提交到仓库。

也可用 Node 24 运行 `node --env-file=.env server.mjs`，默认绑定回环地址，数据目录为 ./data。GitHub Actions 测试接口并实际启动 Compose，提供镜像归档和 SHA256SUMS。使用预构建镜像时，解开 Actions 制品压缩包，执行 `sha256sum -c SHA256SUMS` 和 `docker image load -i zuoyetie-server.tar.gz`，在 compose.yaml 中将 `build: .` 改成 `image: zuoyetie-server:1.2.0`，按上述说明配置 .env 后执行 `docker compose up -d --wait`。

裸机运行时直接执行 `node --env-file=.env server.mjs` 即会自动托管同目录的 `web/` 静态网页；如需自定义目录，可设置 `WEB_ROOT` 指向对应静态目录（切勿指向数据目录）。Docker 镜像已内置网页。

## 可选 AI

设置 `GLM_KEY` 后，文本整理优先使用 glm-4.7-flash，不可用时仅尝试 glm-4.5-flash，不会降级到付费模型。语音转写仍使用单独的 ASR 配置。

参照 .env.example 添加 LLM 和 ASR 的完整 OpenAI 兼容地址（分别以 /v1/chat/completions 和 /v1/audio/transcriptions 结尾）、密钥和模型。在桌面「设置 → AI 接入」选择「使用服务端」，可点「填入作业同步的地址和授权码」，确认后保存。仅调用识别功能时转发音频或文本，按上游计费，请在上游设置额度。未配置时代理返回 503，作业同步仍可用。

DeepSeek 语音端点可设置 `ASR_FORMAT=deepseek`，仅发送音频文件。OpenCode Go 的会话标识可由 `LLM_SESSION` 设置，只会发送给 opencode.ai。

## 协议

使用 Authorization 请求头，值为 Bearer 加空格和授权码。GET /v1/homework 返回 revision、subjects、archivedSubjects 和 days。PUT 同一路径需带读取时的 revision，若返回 409 请重新读取并合并。POST /v1/items 接收 date、subject、item，重复同一条目不会新增副本。成功写入返回最新快照。快照上限 8 MiB。POST /v1/activate 换取的令牌仅用于 AI。
