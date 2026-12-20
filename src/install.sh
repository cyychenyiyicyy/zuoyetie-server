#!/usr/bin/env bash
set -euo pipefail
umask 077
url='@@url@@'
sha='@@sha@@'
invite='@@invite@@'
invite="${ZYT_INVITE:-$invite}"
fail() { echo "部署失败：$*" >&2; exit 1; }
[[ -n "$url" && "$sha" =~ ^[a-f0-9]{64}$ ]] || fail '请管理员先缓存 Linux tar.gz 并校验摘要'
[[ "$invite" =~ ^[A-Za-z0-9_-]{4,128}$ ]] || fail '请设置有效的 ZYT_INVITE 邀请码'
base="$HOME/.local/share/zuoyetie"
cfg="${XDG_CONFIG_HOME:-$HOME/.config}"
app="$base/app"
desktop="${XDG_DESKTOP_DIR:-$HOME/Desktop}"
[[ ! -d "$HOME/桌面" ]] || desktop="$HOME/桌面"
mkdir -p "$base" "$cfg/zuoyetie" "$cfg/autostart" "$HOME/.local/bin" "$HOME/.local/share/applications" "$desktop"
work=$(mktemp -d "$base/.install.XXXXXXXX")
trap 'rm -rf "$work"' EXIT
echo '1/4 下载作业帖'
curl -f --header "X-Zuoyetie-Invite: $invite" --progress-bar --max-time 600 "$url" -o "$work/pkg"
echo '2/4 验证 SHA-256 和运行库'
[[ "$(sha256sum < "$work/pkg" | cut -d' ' -f1)" = "$sha" ]] || fail 'SHA-256 不匹配'
mkdir "$work/app"
tar --no-same-owner --no-same-permissions -xzf "$work/pkg" --strip-components=1 -C "$work/app"
for f in zuoyetie zuoyetie.bin zuoyetie.png lib/libflutter_linux_gtk.so lib/libapp.so data/icudtl.dat data/flutter_assets/AssetManifest.bin; do
  [[ -s "$work/app/$f" ]] || fail "缺少 $f"
done
[[ -x "$work/app/zuoyetie" && -x "$work/app/zuoyetie.bin" ]] || fail '无法执行启动文件'
echo '3/4 写入集控预置与用户启动入口'
json=$(printf '%s' '@@cfg@@' | base64 -d)
printf '%s,"inviteCode":"%s"}\n' "${json%\}}" "$invite" > "$work/enrollment.json"
if [[ -e "$app" ]]; then
  [[ -f "$app/.install-pending" && "$(cat "$app/.install-pending")" == "$sha" ]] || fail '已有部署，请使用应用内更新，未完成安装请用原包重试'
  mv "$app" "$work/incomplete"
fi
printf '%s' "$sha" > "$work/app/.install-pending"
printf '%s' '@@version@@' > "$work/app/.version"
mv "$work/app" "$app"
cp "$work/enrollment.json" "$cfg/zuoyetie/enrollment.json"
ln -sfn "$app/zuoyetie" "$HOME/.local/bin/zuoyetie"
entry="$HOME/.local/share/applications/zuoyetie.desktop"
printf '%s\n' '[Desktop Entry]' 'Type=Application' 'Name=作业帖' "Exec=\"$app/zuoyetie\" %U" "Icon=$app/zuoyetie.png" 'Terminal=false' 'Categories=Education;' > "$entry"
cp "$entry" "$cfg/autostart/zuoyetie.desktop"
cp "$entry" "$desktop/作业帖.desktop"
chmod +x "$desktop/作业帖.desktop"
echo '4/4 启动作业帖'
"$app/zuoyetie" </dev/null >"$base/launch.log" 2>&1 &
child=$!
sleep 2
kill -0 "$child" 2>/dev/null || fail '无法启动，请查看 launch.log'
echo '已安装并启动，分班结果请查看集控设备列表。'

rm -f "$app/.install-pending"
