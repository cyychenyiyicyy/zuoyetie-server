/**
 * Generates classroom one-line installer scripts (`/install.sh` for UOS/Linux and `/install.ps1` for Windows).
 * Section 4 & H21:
 * - Installs to user directory (`~/.local/share/zuoyetie` or `%LOCALAPPDATA%\Zuoyetie`) so routine updates never need admin/sudo password!
 * - Creates desktop shortcut + foreground OS autostart (opens directly on login, NOT hidden to tray).
 * - Pre-writes `enrollment.json` with server URL, Ed25519 signing public key, and optional inviteCode / autoProvision mode.
 */

function escapeShellSingle(str) {
  return String(str || '').replace(/'/g, "'\\''");
}

function escapePsSingle(str) {
  return String(str || '').replace(/'/g, "''");
}

export function buildLinuxInstallScript({
  origin,
  orgName = '作业帖集控中心',
  publicKey = '',
  inviteCode = '',
  classId = '',
  autoProvision = true,
  assetUrl = '',
  assetSha256 = '',
  version = '2.0.0',
}) {
  const enrollJson = JSON.stringify(
    {
      version: 2,
      serverUrl: origin,
      orgName,
      signingPublicKey: publicKey,
      ...(inviteCode ? { inviteCode } : {}),
      ...(classId ? { classId } : {}),
      autoProvision: Boolean(autoProvision),
    },
    null,
    2
  );

  return `#!/usr/bin/env bash
set -euo pipefail

# ============================================================
# 作业帖 v${escapeShellSingle(version)} · 统信 UOS / Linux 一键部署脚本（用户目录免密更新）
# 集控服务: ${escapeShellSingle(orgName)} (${escapeShellSingle(origin)})
# ============================================================

SERVER_URL='${escapeShellSingle(origin)}'
ASSET_URL='${escapeShellSingle(assetUrl)}'
ASSET_SHA256='${escapeShellSingle(assetSha256)}'
INSTALL_DIR="\${HOME}/.local/share/zuoyetie"
BIN_DIR="\${HOME}/.local/bin"
CONFIG_DIR="\${XDG_CONFIG_HOME:-\${HOME}/.config}/zuoyetie"
AUTOSTART_DIR="\${XDG_CONFIG_HOME:-\${HOME}/.config}/autostart"
DESKTOP_DIR="\${XDG_DESKTOP_DIR:-\${HOME}/Desktop}"
[ -d "\${HOME}/桌面" ] && DESKTOP_DIR="\${HOME}/桌面"

echo ">>> [1/5] 准备用户目录: \${INSTALL_DIR}"
mkdir -p "\${INSTALL_DIR}" "\${BIN_DIR}" "\${CONFIG_DIR}" "\${AUTOSTART_DIR}"

echo ">>> [2/5] 写入零接触集控预置配置 (\${CONFIG_DIR}/enrollment.json)"
cat > "\${CONFIG_DIR}/enrollment.json" <<'EOF_ENROLL'
${enrollJson}
EOF_ENROLL

if [ -n "\${ASSET_URL}" ]; then
  echo ">>> [3/5] 从集控服务器下载客户端安装包..."
  TMP_PKG="\$(mktemp /tmp/zuoyetie-pkg-XXXXXX)"
  trap 'rm -f "\${TMP_PKG}"' EXIT
  curl -fL --progress-bar "\${ASSET_URL}" -o "\${TMP_PKG}"
  if [ -n "\${ASSET_SHA256}" ]; then
    echo ">>> 校验 SHA-256..."
    ACTUAL="\$(sha256sum "\${TMP_PKG}" | awk '{print \$1}')"
    if [ "\${ACTUAL}" != "\${ASSET_SHA256}" ]; then
      echo "ERROR: SHA-256 校验失败 (期望 \${ASSET_SHA256}, 实际 \${ACTUAL})" >&2
      exit 1
    fi
  fi
  # Backup previous version for rollback
  if [ -d "\${INSTALL_DIR}/app" ]; then
    rm -rf "\${INSTALL_DIR}/app.prev"
    mv "\${INSTALL_DIR}/app" "\${INSTALL_DIR}/app.prev"
  fi
  mkdir -p "\${INSTALL_DIR}/app"
  case "\${ASSET_URL}" in
    *.tar.gz|*.tgz)
      tar -xzf "\${TMP_PKG}" -C "\${INSTALL_DIR}/app" --strip-components=0
      ;;
    *.deb)
      if command -v dpkg-deb >/dev/null 2>&1; then
        TMP_EX="\$(mktemp -d /tmp/zuoyetie-deb-XXXXXX)"
        dpkg-deb -x "\${TMP_PKG}" "\${TMP_EX}"
        if [ -d "\${TMP_EX}/opt/zuoyetie" ]; then
          cp -a "\${TMP_EX}/opt/zuoyetie/." "\${INSTALL_DIR}/app/"
        elif [ -d "\${TMP_EX}/usr/lib/zuoyetie" ]; then
          cp -a "\${TMP_EX}/usr/lib/zuoyetie/." "\${INSTALL_DIR}/app/"
        else
          cp -a "\${TMP_EX}/." "\${INSTALL_DIR}/app/"
        fi
        rm -rf "\${TMP_EX}"
      else
        echo "WARN: 未找到 dpkg-deb，请改用 .tar.gz 包或手动安装 .deb" >&2
      fi
      ;;
    *)
      cp "\${TMP_PKG}" "\${INSTALL_DIR}/app/zuoyetie"
      chmod +x "\${INSTALL_DIR}/app/zuoyetie"
      ;;
  esac
else
  echo ">>> [3/5] 集控服务器尚未缓存 Linux 安装包；仅写入集控预置配置。"
  echo "    提示：在管理后台「版本与更新」缓存 Linux .tar.gz / .deb 包后，重新运行本脚本即可自动部署程序。"
fi

echo ">>> [4/5] 创建启动入口与崩溃守护包装器"
EXEC_TARGET="\${INSTALL_DIR}/app/launch-linux.sh"
if [ ! -x "\${EXEC_TARGET}" ]; then
  EXEC_TARGET="\$(find "\${INSTALL_DIR}/app" -maxdepth 3 -type f -name 'zuoyetie' -perm -u+x 2>/dev/null | head -n 1 || true)"
fi
if [ -n "\${EXEC_TARGET}" ]; then
  cat > "\${BIN_DIR}/zuoyetie" <<EOF_WRAP
#!/usr/bin/env bash
exec "\${EXEC_TARGET}" "\\\$@"
EOF_WRAP
  chmod +x "\${BIN_DIR}/zuoyetie"

  echo ">>> [5/5] 写入桌面快捷方式与开机前台自启动"
  DESKTOP_ENTRY="[Desktop Entry]
Type=Application
Name=作业帖
Comment=智慧教室每日作业大屏
Exec=\${BIN_DIR}/zuoyetie
Icon=\${INSTALL_DIR}/app/data/flutter_assets/assets/icons/app_icon.png
Terminal=false
Categories=Education;Utility;
X-GNOME-Autostart-enabled=true
"
  printf '%s' "\${DESKTOP_ENTRY}" > "\${AUTOSTART_DIR}/zuoyetie.desktop"
  mkdir -p "\${HOME}/.local/share/applications"
  printf '%s' "\${DESKTOP_ENTRY}" > "\${HOME}/.local/share/applications/zuoyetie.desktop"
  if [ -d "\${DESKTOP_DIR}" ]; then
    printf '%s' "\${DESKTOP_ENTRY}" > "\${DESKTOP_DIR}/作业帖.desktop"
    chmod +x "\${DESKTOP_DIR}/作业帖.desktop" || true
  fi
fi

echo "============================================================"
echo " 作业帖部署完成！后续版本更新将自动在用户目录完成，无需管理员密码。"
echo "============================================================"
`;
}

export function buildWindowsInstallScript({
  origin,
  orgName = '作业帖集控中心',
  publicKey = '',
  inviteCode = '',
  classId = '',
  autoProvision = true,
  assetUrl = '',
  assetSha256 = '',
  version = '2.0.0',
}) {
  const enrollJson = JSON.stringify(
    {
      version: 2,
      serverUrl: origin,
      orgName,
      signingPublicKey: publicKey,
      ...(inviteCode ? { inviteCode } : {}),
      ...(classId ? { classId } : {}),
      autoProvision: Boolean(autoProvision),
    },
    null,
    2
  );

  return `# ============================================================
# Zuoyetie v${escapePsSingle(version)} - Windows One-Line User-Dir Installer
# Central Control: ${escapePsSingle(orgName)} (${escapePsSingle(origin)})
# ============================================================
$ErrorActionPreference = 'Stop'
$ServerUrl = '${escapePsSingle(origin)}'
$AssetUrl = '${escapePsSingle(assetUrl)}'
$AssetSha256 = '${escapePsSingle(assetSha256)}'
$InstallRoot = Join-Path $env:LOCALAPPDATA 'Zuoyetie'
$AppDir = Join-Path $InstallRoot 'app'
$PrevDir = Join-Path $InstallRoot 'app.prev'
$ConfigDir = Join-Path $env:APPDATA 'com.zuoyetie\\zuoyetie'

Write-Host ">>> [1/5] Preparing user directory: $InstallRoot"
New-Item -ItemType Directory -Force -Path $InstallRoot, $ConfigDir | Out-Null

Write-Host ">>> [2/5] Writing zero-touch enrollment.json"
$EnrollJson = @'
${enrollJson}
'@
[System.IO.File]::WriteAllText((Join-Path $ConfigDir 'enrollment.json'), $EnrollJson, (New-Object System.Text.UTF8Encoding $false))

if ($AssetUrl) {
  Write-Host ">>> [3/5] Downloading package from Central Control server..."
  $TmpFile = Join-Path $env:TEMP ("zuoyetie-setup-" + [Guid]::NewGuid().ToString('N'))
  if ($AssetUrl.ToLower().EndsWith('.zip')) { $TmpFile += '.zip' } else { $TmpFile += '.exe' }
  Invoke-WebRequest -Uri $AssetUrl -OutFile $TmpFile -UseBasicParsing
  if ($AssetSha256) {
    $Actual = (Get-FileHash -Path $TmpFile -Algorithm SHA256).Hash.ToLower()
    if ($Actual -ne $AssetSha256.ToLower()) {
      Remove-Item -Force $TmpFile -ErrorAction SilentlyContinue
      throw "SHA-256 mismatch! Expected $AssetSha256, got $Actual"
    }
  }
  if ($TmpFile.EndsWith('.zip')) {
    if (Test-Path $AppDir) {
      if (Test-Path $PrevDir) { Remove-Item -Recurse -Force $PrevDir }
      Move-Item -Path $AppDir -Destination $PrevDir
    }
    New-Item -ItemType Directory -Force -Path $AppDir | Out-Null
    Expand-Archive -Path $TmpFile -DestinationPath $AppDir -Force
    Remove-Item -Force $TmpFile -ErrorAction SilentlyContinue
  } else {
    Write-Host ">>> Running silent user-scope installer..."
    Start-Process -FilePath $TmpFile -ArgumentList '/VERYSILENT','/CURRENTUSER','/NORESTART',("/DIR=" + $AppDir) -Wait
    Remove-Item -Force $TmpFile -ErrorAction SilentlyContinue
  }
} else {
  Write-Host ">>> [3/5] No cached Windows installer on server yet; enrollment.json is ready."
}

$ExePath = Get-ChildItem -Path $AppDir -Filter 'zuoyetie.exe' -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty FullName
if ($ExePath) {
  Write-Host ">>> [4/5] Configuring foreground autostart (HKCU Run) & Desktop shortcut"
  Set-ItemProperty -Path 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run' -Name 'Zuoyetie' -Value ('"' + $ExePath + '"')
  $Wsh = New-Object -ComObject WScript.Shell
  $Desktop = [Environment]::GetFolderPath('Desktop')
  $Shortcut = $Wsh.CreateShortcut((Join-Path $Desktop '作业帖.lnk'))
  $Shortcut.TargetPath = $ExePath
  $Shortcut.WorkingDirectory = Split-Path $ExePath
  $Shortcut.Save()
  Write-Host ">>> [5/5] Launching Zuoyetie..."
  Start-Process -FilePath $ExePath
}
Write-Host "Done! Future updates run directly in user directory without UAC elevation."
`;
}
