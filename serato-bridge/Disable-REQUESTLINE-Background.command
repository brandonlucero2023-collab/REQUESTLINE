#!/bin/bash
set -e

label=com.requestline.serato-bridge
service="gui/$(id -u)/$label"
if launchctl print "$service" >/dev/null 2>&1; then
  launchctl bootout "$service"
fi
rm -f -- "$HOME/Library/LaunchAgents/$label.plist"
echo "REQUESTDROP background startup is off. You can still open the companion manually."
