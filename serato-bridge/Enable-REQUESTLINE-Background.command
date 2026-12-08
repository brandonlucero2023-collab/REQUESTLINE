#!/bin/bash
set -e
trap 'echo "REQUESTDROP setup did not finish. Review the error above and reopen this installer." >&2' ERR
umask 077
cd -- "$(dirname -- "$0")"

label=com.requestline.serato-bridge
domain="gui/$(id -u)"
service="$domain/$label"
app_dir="$HOME/Library/Application Support/REQUESTLINE/Serato Companion"
agents="$HOME/Library/LaunchAgents"
plist="$agents/$label.plist"

mkdir -p "$app_dir" "$agents"
chmod 700 "$app_dir"
/bin/bash "$PWD/Start-REQUESTDROP.command" --prepare
if launchctl print "$service" >/dev/null 2>&1; then
  launchctl bootout "$service"
fi
for file in bridge.cjs connection.json package.json package-lock.json Start-REQUESTDROP.command; do
  install -m 600 "$file" "$app_dir/$file"
done
if [ -d "$PWD/node_modules" ] && [ "$PWD" != "$app_dir" ]; then
  mkdir -p "$app_dir/node_modules"
  /usr/bin/ditto "$PWD/node_modules" "$app_dir/node_modules"
fi
runtime="$PWD/.requestline-node-v22.23.5"
if [ -d "$runtime" ] && [ "$PWD" != "$app_dir" ]; then
  /usr/bin/ditto "$runtime" "$app_dir/.requestline-node-v22.23.5"
fi
/bin/bash "$app_dir/Start-REQUESTDROP.command" --prepare

log="$app_dir/companion.log"
touch "$log"
chmod 600 "$log"
xml_escape() {
  printf '%s' "$1" | sed -e 's/&/\&amp;/g' -e 's/</\&lt;/g' -e 's/>/\&gt;/g'
}

staged=$(mktemp "$agents/.requestline.XXXXXX")
trap 'rm -f -- "$staged"' EXIT
cat > "$staged" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$label</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/bash</string>
    <string>$(xml_escape "$app_dir/Start-REQUESTDROP.command")</string>
  </array>
  <key>RunAtLoad</key><true/>
  <key>StandardOutPath</key><string>$(xml_escape "$log")</string>
  <key>StandardErrorPath</key><string>$(xml_escape "$log")</string>
</dict>
</plist>
PLIST
plutil -lint "$staged" >/dev/null
mv -f -- "$staged" "$plist"
launchctl enable "$service"
launchctl bootstrap "$domain" "$plist"
echo "REQUESTDROP is set to start at Mac login. Close any old companion Terminal window and reopen Serato DJ Pro."
