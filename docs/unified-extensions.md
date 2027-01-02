# 统一扩展包 API 1

与客户端 feat/dsh-style-unified-extensions 分支配套，保留旧上传和设备协议。

* POST /api/v1/admin/plugins/upload-ztp 接收 SDK 生成的单文件包。manifest.json 含 extension.api = 1，附带可选 package-meta.json。资源在清单内部，禁止运行时、额外文件与 Node 授权。src/extension.mjs 与客户端 plugins-sdk/sdk/extension.mjs 同源，修改时成对更新并执行双仓测试。服务端检查结构和预算，完整主题规则仍由 Flutter ThemePack 校验。
* 建议先用独立 ID，三段版本号。禁止跨类型替换、同版本修改和原地降版。需要恢复时给已知良好内容升版重传。包存储延用当前版本覆盖模型。
* 原 assign-targets 的设备、班级、全局优先级不变。设备状态请求和下载均要求 X-Zyt-Scene: 1 才能获得场景。标记只表示能力。身份、作用域、Ed25519 指令签名和包摘要仍须验证。旧设备保持原策略。旧主题与插件沿用原流程。
* 运行 node test.mjs。v3 central upgrades 用独立临时库测试新旧并存、按设备下发、授权作用域、签名与篡改拒绝、版本门禁、禁用混合运行时。没有部署步骤。

## Mortise 扩展包接入（测试分支）

* `POST /api/v1/admin/plugins/upload-mortise`（以及自动识别 `.mortise` 的 `upload-ztp`）接收 Mortise 0.1.1 规范的无压缩存储 ZIP 包。`src/mortise.mjs` 独立校验 CRC32、安全 ASCII 路径、清单字段、权限白名单、标量主题与 4.2 MB 上限。
* 下发信封保留原始 `.mortise` 字节（`files['package.mortise.b64']`）并沿用 Ed25519 签名与 SHA-256 校验；禁止 Node 权限、跨类型覆盖、同版本篡改与降版。
* 设备需在状态查询与包下载请求携带 `X-Zyt-Mortise: 1` 才接收 Mortise 扩展，未声明该能力头的旧教室设备完全不受影响，原有 `.ztp` 与 `.zytheme` 保持不变。
