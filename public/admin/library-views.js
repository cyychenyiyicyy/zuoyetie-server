// Resource Library (Theme Packs, Plugins, App Updates) & Platform Settings Views
import { esc, resolveThemeObject } from './simulator.js';

function fmtBytes(n) {
  const num = Number(n) || 0;
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / (1024 * 1024)).toFixed(2)} MB`;
}

function fmtTime(ts) {
  if (!ts) return '—';
  const d = new Date(ts);
  const pad = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function renderLibraryView(state) {
  const sub = state.libraryTab || 'themes';
  return `
    <div class="page-scroll">
      <div class="page-container">
        <div class="row-between" style="flex-wrap:wrap">
          <div class="sub-tabs" role="tablist">
            <button type="button" class="sub-tab ${sub === 'themes' ? 'active' : ''}" data-lib-tab="themes">主题包 (.zytheme)</button>
            <button type="button" class="sub-tab ${sub === 'plugins' ? 'active' : ''}" data-lib-tab="plugins">插件包 (.ztp / JSON)</button>
            <button type="button" class="sub-tab ${sub === 'updates' ? 'active' : ''}" data-lib-tab="updates">客户端版本与更新</button>
          </div>
          <div class="muted" style="font-size:12.5px">在「控制中心」选中班级或设备后，可一键将这里的主题与插件下发到目标</div>
        </div>
        ${sub === 'themes' ? renderThemesRepo(state) : sub === 'plugins' ? renderPluginsRepo(state) : renderUpdatesRepo(state)}
      </div>
    </div>`;
}

function renderThemesRepo(state) {
  const list = state.themes || [];
  const cards = list.length
    ? list
        .map((t) => {
          const pack = state.themePacks[t.id] || { base: t.base, colors: {}, board: {}, card: {} };
          const resolved = resolveThemeObject(t.id, state.themePacks);
          const bgTop = resolved.board?.top || resolved.colors?.surface || '#eef6f1';
          const bgBot = resolved.board?.bottom || bgTop;
          const cardFill = resolved.card?.fill || '#ffffff';
          const accent = resolved.card?.accent || resolved.colors?.primary || '#006d40';
          const assignCount = (t.assignments || []).length;
          return `
            <div class="repo-card">
              <div class="theme-preview-bar" style="height:54px;background:linear-gradient(135deg,${esc(bgTop)},${esc(bgBot)})">
                <div class="theme-preview-card" style="background:${esc(cardFill)};border-left-color:${esc(accent)}"></div>
                <div class="theme-preview-card" style="background:${esc(cardFill)};border-left-color:${esc(accent)}"></div>
                <div class="theme-preview-card" style="background:${esc(cardFill)};border-left-color:${esc(accent)}"></div>
              </div>
              <div class="row-between">
                <div>
                  <div style="font-weight:700;font-size:14.5px">${esc(t.name)}</div>
                  <div class="muted mono" style="font-size:11.5px">${esc(t.id)} · v${esc(t.version || '1.0.0')}</div>
                </div>
                <span class="badge-pill ${t.base === 'dark' ? 'info' : 'brand'}">${t.base === 'dark' ? '深色基底' : '浅色基底'}</span>
              </div>
              <div class="muted" style="font-size:12.5px;min-height:18px">${esc(t.description || '自定义作业帖主题包')}</div>
              <div class="row-between" style="font-size:12px">
                <span class="muted">已分配规则：<strong>${assignCount}</strong> 条 · ${fmtBytes(t.size)}</span>
                <span class="muted">${esc(t.author || '')}</span>
              </div>
              <div class="row-wrap" style="margin-top:auto">
                <button type="button" class="btn sm soft" data-edit-theme="${esc(t.id)}">可视化编辑</button>
                <button type="button" class="btn sm" data-export-theme="${esc(t.id)}">导出 .zytheme</button>
                <button type="button" class="btn sm danger" data-del-theme="${esc(t.id)}">删除</button>
              </div>
            </div>`;
        })
        .join('')
    : `<div class="muted" style="padding:24px 0">暂无托管主题包。点击上方「可视化创建主题包」「安装官方示例主题」或上传 <span class="mono">.zytheme</span> 文件。</div>`;

  return `
    <div class="card">
      <div class="card-head">
        <div>
          <div class="card-title">主题包仓库</div>
          <div class="card-sub">支持上传桌面端导出的 .zytheme 文件，或直接可视化配色生成主题包并下发全校/指定班级</div>
        </div>
        <div class="row-wrap">
          <button type="button" class="btn primary" data-action="new-theme-studio">+ 可视化创建主题包</button>
          <button type="button" class="btn soft" data-action="install-starter-themes">安装 4 套官方主题</button>
          <label class="btn" style="cursor:pointer">
            上传 .zytheme
            <input type="file" accept=".zytheme,.json" id="upload-theme-file" style="display:none" />
          </label>
        </div>
      </div>
      <div class="repo-grid">${cards}</div>
    </div>`;
}

function renderPluginsRepo(state) {
  const list = state.plugins || [];
  const cards = list.length
    ? list
        .map((p) => {
          const perms = (p.permissions || []).slice(0, 6);
          return `
            <div class="repo-card">
              <div class="row-between">
                <div>
                  <div style="font-weight:700;font-size:14.5px">${esc(p.name)}</div>
                  <div class="muted mono" style="font-size:11.5px">${esc(p.id)} · v${esc(p.version)}</div>
                </div>
                ${
                  p.hasNodeRuntime
                    ? `<span class="badge-pill ${p.allowNode ? 'warn' : 'danger'}">${p.allowNode ? 'Node 已放行' : 'Node 待审批'}</span>`
                    : `<span class="badge-pill ok">声明式</span>`
                }
              </div>
              <div class="muted" style="font-size:12.5px;min-height:18px">${esc(p.description || '无简介')}</div>
              <div class="row-wrap">
                ${perms.map((x) => `<span class="badge-pill">${esc(x)}</span>`).join('')}
              </div>
              <div class="muted" style="font-size:12px">已分配规则：<strong>${(p.assignments || []).length}</strong> 条</div>
              <div class="row-wrap" style="margin-top:auto">
                ${
                  p.hasNodeRuntime
                    ? `<button type="button" class="btn sm ${p.allowNode ? '' : 'soft'}" data-toggle-plugin-node="${esc(p.id)}" data-next-allow="${p.allowNode ? '0' : '1'}">${p.allowNode ? '撤销 Node 放行' : '批准 Node 运行'}</button>`
                    : ''
                }
                <button type="button" class="btn sm danger" data-del-plugin="${esc(p.id)}">删除插件</button>
              </div>
            </div>`;
        })
        .join('')
    : `<div class="muted" style="padding:24px 0">暂无托管插件。可上传 <span class="mono">.ztp</span> 单文件插件包或 <span class="mono">.ztplugin.json</span>，或一键安装官方示例插件。</div>`;

  return `
    <div class="card">
      <div class="card-head">
        <div>
          <div class="card-title">插件包仓库</div>
          <div class="card-sub">支持直接上传 .ztp 压缩插件包或 .ztplugin.json 清单，通过服务端 Ed25519 签名安全下发教室大屏</div>
        </div>
        <div class="row-wrap">
          <button type="button" class="btn soft" data-action="install-starter-plugins">安装官方示例插件</button>
          <label class="btn primary" style="cursor:pointer">
            上传 .ztp / .ztplugin.json
            <input type="file" accept=".ztp,.zip,.json,.ztplugin.json" id="upload-plugin-file" style="display:none" />
          </label>
        </div>
      </div>
      <div class="repo-grid">${cards}</div>
    </div>`;
}

function renderUpdatesRepo(state) {
  const upd = state.updates || { policy: {}, releases: [] };
  const pol = upd.policy || {};
  const releases = upd.releases || [];
  const classes = state.classes || [];
  const selectedClassIds = new Set(pol.targetClassIds || []);

  return `
    <div class="settings-grid">
      <div class="card">
        <div class="card-head">
          <div>
            <div class="card-title">版本下发策略</div>
            <div class="card-sub">控制全校或指定班级的客户端升级方式，支持 Gitee 国内源镜像</div>
          </div>
          <button type="button" class="btn soft" data-action="sync-releases">立即同步版本</button>
        </div>
        <form id="update-policy-form">
          <div class="grid-2">
            <div class="field">
              <div class="field-label">更新模式</div>
              <select class="select" name="mode">
                <option value="off" ${pol.mode === 'off' ? 'selected' : ''}>关闭托管更新</option>
                <option value="latest" ${pol.mode === 'latest' ? 'selected' : ''}>推送最新版本</option>
                <option value="pinned" ${pol.mode === 'pinned' ? 'selected' : ''}>锁定指定版本</option>
                <option value="rollback" ${pol.mode === 'rollback' ? 'selected' : ''}>回退至指定版本</option>
              </select>
            </div>
            <div class="field">
              <div class="field-label">生效时机</div>
              <select class="select" name="timing">
                <option value="immediate" ${pol.timing === 'immediate' ? 'selected' : ''}>立即重启更新（下载后无需等待无人操作）</option>
                <option value="idle" ${pol.timing === 'idle' ? 'selected' : ''}>空闲时自动重启（无人操作约 2 分钟后）</option>
                <option value="window" ${pol.timing === 'window' ? 'selected' : ''}>维护窗口内无人自动重启</option>
                <option value="startup" ${(pol.timing || 'startup') === 'startup' ? 'selected' : ''}>下次启动时自动更新</option>
                <option value="confirm" ${pol.timing === 'confirm' ? 'selected' : ''}>提示教室确认后更新</option>
              </select>
            </div>
          </div>
          <div class="grid-2">
            <div class="field">
              <div class="field-label">维护窗口开始（维护窗口模式生效）</div>
              <input class="input" type="time" name="windowStart" value="${esc(pol.windowStart || '18:00')}" />
            </div>
            <div class="field">
              <div class="field-label">维护窗口结束（可跨夜，如 18:00–07:00）</div>
              <input class="input" type="time" name="windowEnd" value="${esc(pol.windowEnd || '07:00')}" />
            </div>
          </div>
          <div class="grid-2">
            <div class="field">
              <div class="field-label">上游版本源</div>
              <select class="select" name="updateSource">
                <option value="gitee" ${(pol.updateSource || 'gitee') === 'gitee' ? 'selected' : ''}>Gitee 国内加速源（推荐）</option>
                <option value="github" ${pol.updateSource === 'github' ? 'selected' : ''}>GitHub Releases</option>
                <option value="auto" ${pol.updateSource === 'auto' ? 'selected' : ''}>自动选择</option>
              </select>
            </div>
            <div class="field">
              <div class="field-label">目标版本号（锁定/回退模式）</div>
              <input class="input" name="targetVersion" value="${esc(pol.targetVersion || '')}" placeholder="如 2.1.0" />
            </div>
          </div>
          <div class="grid-2">
            <div class="field">
              <div class="field-label">生效范围</div>
              <select class="select" name="scope">
                <option value="global" ${pol.scope === 'global' ? 'selected' : ''}>全校所有设备</option>
                <option value="classes" ${pol.scope === 'classes' ? 'selected' : ''}>仅指定班级</option>
              </select>
            </div>
            <div></div>
          </div>
          <div class="field">
            <div class="field-label">指定班级（生效范围为「仅指定班级」时生效）</div>
            <div class="chip-bar">
              ${classes
                .map(
                  (c) => `
                  <label class="choice-chip ${selectedClassIds.has(c.id) ? 'active' : ''}" style="display:inline-flex;align-items:center;gap:5px">
                    <input type="checkbox" name="targetClassIds" value="${esc(c.id)}" ${selectedClassIds.has(c.id) ? 'checked' : ''} style="accent-color:#fff" />
                    ${esc(c.name)}
                  </label>`
                )
                .join('')}
            </div>
          </div>
          <div class="field">
            <label class="switch-row">
              <div class="switch-info">
                <div class="switch-title">允许教室跳过此版本</div>
                <div class="switch-desc">仅在「提示教室确认后更新」模式生效；静默更新后桌面端均提供一键立即重启按钮</div>
              </div>
              <span class="switch"><input type="checkbox" name="allowSkip" ${pol.allowSkip ? 'checked' : ''} /><span class="switch-track"></span></span>
            </label>
          </div>
          <div class="row-wrap">
            <button type="submit" class="btn primary">保存更新策略</button>
            <button type="button" class="btn soft" data-action="save-and-restart-update">保存并立即重启在线设备</button>
            <button type="button" class="btn" data-action="push-restart-update">仅下发立即重启指令</button>
          </div>
        </form>
      </div>

      <div class="card">
        <div class="card-head">
          <div>
            <div class="card-title">本地上传离线安装包</div>
            <div class="card-sub">无外网环境下可直接上传 Windows/Linux/macOS/Android 安装包供教室内网下载</div>
          </div>
        </div>
        <form id="upload-update-form">
          <div class="grid-2">
            <div class="field">
              <div class="field-label">版本号</div>
              <input class="input" name="version" required placeholder="例如 2.1.0" />
            </div>
            <div class="field">
              <div class="field-label">平台</div>
              <select class="select" name="platform">
                <option value="windows">Windows (.zip / .exe)</option>
                <option value="linux">Linux (.tar.gz / .AppImage)</option>
                <option value="macos">macOS (.dmg / .zip)</option>
                <option value="android">Android (.apk)</option>
              </select>
            </div>
          </div>
          <div class="field">
            <div class="field-label">选择安装包文件</div>
            <input class="input" type="file" name="file" required />
          </div>
          <button type="submit" class="btn soft">上传并签名托管</button>
        </form>
      </div>
    </div>

    <div class="card">
      <div class="card-head">
        <div>
          <div class="card-title">已同步 / 托管版本列表</div>
          <div class="card-sub">将常用版本缓存到本机服务器后，教室设备可直接走局域网高速下载</div>
        </div>
      </div>
      ${
        releases.length
          ? releases
              .slice(0, 8)
              .map(
                (r) => `
              <div class="assign-item">
                <div class="row-between">
                  <div><strong>${esc(r.tagName || r.version)}</strong> <span class="muted">· ${fmtTime(r.publishedAt || r.createdAt)}</span></div>
                  <span class="badge-pill">${(r.assets || []).length} 个安装包</span>
                </div>
                <div class="row-wrap">
                  ${(r.assets || [])
                    .map(
                      (a) => `
                      <div class="badge-pill ${a.cached ? 'ok' : ''}" style="padding:5px 10px">
                        <span>${esc(a.fileName || a.name)} (${fmtBytes(a.size)})</span>
                        ${
                          a.cached
                            ? `<button type="button" class="btn xs ghost" data-del-cache="${esc(a.id)}">清缓存</button>`
                            : `<button type="button" class="btn xs soft" data-cache-asset="${esc(a.id)}">缓存到内网</button>`
                        }
                      </div>`
                    )
                    .join('')}
                </div>
              </div>`
              )
              .join('')
          : `<div class="muted">尚未同步版本，点击「立即同步版本」或上传离线安装包。</div>`
      }
    </div>`;
}

export function renderSettingsView(state) {
  const org = state.org || {};
  const ai = state.ai || { enabled: false, llmProviders: [], asrProviders: [] };
  const basePath = new URL('../', import.meta.url).pathname.replace(/\/+$/, '');
  const origin = `${window.location.origin}${basePath}`;
  const invites = state.invites || [];
  const rules = state.provisioningRules || [];
  const audits = state.audits || [];
  const logs = state.serverLogs || [];

  return `
    <div class="page-scroll">
      <div class="page-container">
        <div class="settings-grid">
          <!-- 1. Org & Branding & Splash -->
          <div class="card">
            <div class="card-head">
              <div>
                <div class="card-title">学校品牌与开屏设置</div>
                <div class="card-sub">配置全校名称、网页看板开放范围及开屏引导图</div>
              </div>
            </div>
            <form id="org-form">
              <div class="grid-2">
                <div class="field">
                  <div class="field-label">学校 / 机构名称</div>
                  <input class="input" name="name" value="${esc(org.name || '')}" required />
                </div>
                <div class="field">
                  <div class="field-label">副标题</div>
                  <input class="input" name="subtitle" value="${esc(org.subtitle || '')}" />
                </div>
              </div>
              <div class="grid-2" style="margin-bottom:10px">
                <label class="switch-row">
                  <div class="switch-info"><div class="switch-title">允许公开网页看板</div></div>
                  <span class="switch"><input type="checkbox" name="publicWebBoard" ${org.publicWebBoard !== false ? 'checked' : ''} /><span class="switch-track"></span></span>
                </label>
                <label class="switch-row">
                  <div class="switch-info"><div class="switch-title">允许教室配对码申请</div></div>
                  <span class="switch"><input type="checkbox" name="allowPairingCode" ${org.allowPairingCode !== false ? 'checked' : ''} /><span class="switch-track"></span></span>
                </label>
              </div>
              <div class="field">
                <div class="field-label">全局解绑口令（留空保持不变）</div>
                <input class="input" name="unenrollCode" placeholder="${org.hasUnenrollCode ? '已设置（输入新口令可覆盖）' : '未设置'}" />
              </div>
              <div class="row-between" style="margin-top:12px">
                <div class="row">
                  <button type="button" class="btn soft" id="edit-splash">配置开屏图</button>
                  ${state.splashEnabled ? `<button type="button" class="btn danger" id="reset-splash">恢复默认开屏</button>` : ''}
                </div>
                <button type="submit" class="btn primary">保存学校设置</button>
              </div>
            </form>
          </div>

          <!-- 2. Centralized AI Proxy -->
          <div class="card">
            <div class="card-head">
              <div>
                <div class="card-title">集中 AI 代理网关</div>
                <div class="card-sub">统一托管大模型与语音识别线路，教室端免填 API Key</div>
              </div>
              <button type="button" class="btn sm soft" data-action="save-ai-toggle">${ai.enabled ? '已启用 · 点此停用' : '已停用 · 点此启用'}</button>
            </div>
            <div class="field">
              <div class="field-label">
                <span>大模型对话线路 (LLM)</span>
                <button type="button" class="btn xs soft" data-provider="llmProviders">+ 添加线路</button>
              </div>
              ${
                (ai.llmProviders || []).length
                  ? ai.llmProviders
                      .map(
                        (p, idx) => `
                        <div class="assign-item" style="margin-top:6px">
                          <div class="row-between">
                            <div><strong>${esc(p.name)}</strong> <span class="muted mono" style="font-size:11.5px">${esc(p.model)}</span></div>
                            <button type="button" class="btn xs danger" data-remove-provider="llmProviders" data-idx="${idx}">移除</button>
                          </div>
                          <div class="muted mono" style="font-size:11.5px">${esc(p.baseUrl)} · ${p.hasApiKey ? '密钥已安全保存' : '未填密钥'}</div>
                        </div>`
                      )
                      .join('')
                  : `<div class="muted" style="font-size:12.5px">暂未配置 LLM 线路</div>`
              }
            </div>
            <div class="field" style="margin-top:12px">
              <div class="field-label">
                <span>语音识别线路 (ASR)</span>
                <button type="button" class="btn xs soft" data-provider="asrProviders">+ 添加线路</button>
              </div>
              ${
                (ai.asrProviders || []).length
                  ? ai.asrProviders
                      .map(
                        (p, idx) => `
                        <div class="assign-item" style="margin-top:6px">
                          <div class="row-between">
                            <div><strong>${esc(p.name)}</strong> <span class="muted mono" style="font-size:11.5px">${esc(p.model)}</span></div>
                            <button type="button" class="btn xs danger" data-remove-provider="asrProviders" data-idx="${idx}">移除</button>
                          </div>
                          <div class="muted mono" style="font-size:11.5px">${esc(p.baseUrl)}</div>
                        </div>`
                      )
                      .join('')
                  : `<div class="muted" style="font-size:12.5px">暂未配置 ASR 语音线路</div>`
              }
            </div>
          </div>

          <!-- 3. Installers, Invites & Zero-Touch Provisioning -->
          <div class="card">
            <div class="card-head">
              <div>
                <div class="card-title">一键接入教室与邀请码</div>
                <div class="card-sub">在教室电脑终端运行命令，或直接复制邀请口令/接入包</div>
              </div>
              <button type="button" class="btn sm primary" data-action="create-invite">+ 生成邀请码</button>
            </div>
            <div class="field">
              <div class="field-label"><span>Windows PowerShell 一键写入配置</span><button type="button" class="btn xs" data-copy-text="irm ${esc(origin)}/install.ps1 | iex">复制</button></div>
              <div class="code-box">irm ${esc(origin)}/install.ps1 | iex</div>
            </div>
            <div class="field">
              <div class="field-label"><span>Linux / 统信 / 麒麟 一键写入配置</span><button type="button" class="btn xs" data-copy-text="curl -fsSL ${esc(origin)}/install.sh | bash">复制</button></div>
              <div class="code-box">curl -fsSL ${esc(origin)}/install.sh | bash</div>
            </div>
            <div class="field" style="margin-top:12px">
              <div class="field-label">有效邀请码 (${invites.length})</div>
              ${
                invites.length
                  ? invites
                      .slice(0, 6)
                      .map(
                        (inv) => `
                        <div class="assign-item" style="margin-top:6px">
                          <div class="row-between">
                            <div><strong class="mono">${esc(inv.code)}</strong> <span class="badge-pill">${esc(inv.className)}</span></div>
                            <div class="row">
                              <button type="button" class="btn xs soft" data-copy-text="${esc(inv.joinBundle)}">复制接入包</button>
                              <button type="button" class="btn xs danger" data-del-invite="${esc(inv.id)}">撤销</button>
                            </div>
                          </div>
                          <div class="muted" style="font-size:11.5px">已用 ${inv.usedCount}/${inv.maxUses || '不限'}</div>
                        </div>`
                      )
                      .join('')
                  : `<div class="muted" style="font-size:12.5px">暂无有效邀请码</div>`
              }
            </div>
          </div>

          <!-- 4. Security, Password & Backup/Restore -->
          <div class="card">
            <div class="card-head">
              <div>
                <div class="card-title">安全、灾备与 MAC 自动分组</div>
                <div class="card-sub">整库备份含全部作业、主题包、插件及 Ed25519 签名私钥</div>
              </div>
            </div>
            <div class="row-wrap" style="margin-bottom:14px">
              <a class="btn primary" href="${esc(basePath)}/api/v1/admin/backup" download>下载整库灾备包 (.gz)</a>
              <label class="btn soft" style="cursor:pointer">
                在线原子恢复备份
                <input type="file" id="restore-backup-file" accept=".gz,.json" style="display:none" />
              </label>
              <button type="button" class="btn" data-action="open-pwd-modal">修改管理员密码</button>
              <button type="button" class="btn" data-action="open-prov-modal">+ 添加 MAC/IP 规则 (${rules.length})</button>
            </div>
            ${
              rules.length
                ? `<div class="field">
                     <div class="field-label">零接触自动分组规则</div>
                     ${rules
                       .slice(0, 5)
                       .map(
                         (r) => `
                         <div class="row-between" style="padding:5px 0;border-bottom:1px solid var(--border);font-size:12.5px">
                           <span><span class="badge-pill">${esc(r.matchType.toUpperCase())}</span> <span class="mono">${esc(r.pattern)}</span> → <strong>${esc(r.className)}</strong></span>
                           <button type="button" class="btn xs danger" data-del-rule="${esc(r.id)}">删</button>
                         </div>`
                       )
                       .join('')}
                   </div>`
                : ''
            }
          </div>
        </div>

        <!-- 5. Audit & Server Logs -->
        <div class="card">
          <div class="card-head">
            <div>
              <div class="card-title">最近操作审计与服务日志</div>
              <div class="card-sub">记录策略下发、主题插件变更、设备审批与运行诊断</div>
            </div>
            <button type="button" class="btn sm" data-action="refresh-logs">刷新日志</button>
          </div>
          <div style="overflow-x:auto">
            <table class="list-table">
              <thead>
                <tr><th>时间</th><th>操作者</th><th>动作</th><th>目标</th></tr>
              </thead>
              <tbody>
                ${
                  audits.length
                    ? audits
                        .slice(0, 15)
                        .map(
                          (a) => `<tr><td class="mono" style="white-space:nowrap">${fmtTime(a.createdAt)}</td><td>${esc(a.actor)}</td><td><span class="badge-pill">${esc(a.action)}</span></td><td class="mono">${esc(a.target)}</td></tr>`
                        )
                        .join('')
                    : `<tr><td colspan="4" class="muted">暂无审计记录</td></tr>`
                }
              </tbody>
            </table>
          </div>
          ${
            logs.length
              ? `<div class="field" style="margin-top:12px">
                   <div class="field-label">服务运行日志（最近 ${logs.length} 条）</div>
                   <div class="code-box" style="max-height:160px;overflow-y:auto">${logs
                     .slice(-15)
                     .map((l) => esc(typeof l === 'string' ? l : JSON.stringify(l)))
                     .join('\n')}</div>
                 </div>`
              : ''
          }
        </div>
      </div>
    </div>`;
}
