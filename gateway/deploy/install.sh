#!/usr/bin/env bash
# Установка и обновление шлюза на Debian или Ubuntu. Запуск из папки gateway: sudo bash deploy/install.sh
# Настройки, ключи и данные при обновлении не меняются.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Запустите через sudo"; exit 1; }
cd "$(dirname "$0")/.."
command -v node >/dev/null && node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=18)?0:1)' || { echo "Нужен Node.js 22.18 или новее"; exit 1; }
command -v openssl >/dev/null || { echo "Нужен openssl"; exit 1; }

APP=/opt/itp-gateway ETC=/etc/itp-gateway
id itp-gateway >/dev/null 2>&1 || useradd --system --home-dir /nonexistent --shell /usr/sbin/nologin itp-gateway
install -d -m 755 "$APP"
install -d -m 750 -o root -g itp-gateway "$ETC"

# Новая версия собирается рядом и встаёт на место целиком.
rm -rf "$APP/new"; install -d "$APP/new"
cp -r src package.json package-lock.json "$APP/new/"
(cd "$APP/new" && npm ci --omit=dev --ignore-scripts --no-audit --no-fund)
chmod -R u=rwX,go=rX "$APP/new"
rm -rf "$APP/src" "$APP/node_modules"
mv "$APP/new/"* "$APP/"; rmdir "$APP/new"

[ -f "$ETC/gateway.env" ] || install -m 640 -o root -g itp-gateway deploy/gateway.env "$ETC/gateway.env"
[ -f "$ETC/secret.key" ] || (umask 077; openssl rand -base64 32 > "$ETC/secret.key")
for f in secret.key firebase.json tls.crt tls.key; do
  if [ -f "$ETC/$f" ]; then chown root:itp-gateway "$ETC/$f"; chmod 640 "$ETC/$f"; fi
done
install -m 644 deploy/itp-gateway.service /etc/systemd/system/itp-gateway.service
systemctl daemon-reload
systemctl enable itp-gateway >/dev/null 2>&1

miss=""; for f in firebase.json tls.crt tls.key; do [ -f "$ETC/$f" ] || miss="$miss $ETC/$f"; done
if [ -n "$miss" ]; then echo "Программа установлена. Положите файлы:$miss и запустите этот сценарий ещё раз."; exit 0; fi
systemctl restart itp-gateway; sleep 2
systemctl is-active --quiet itp-gateway && echo "Шлюз работает. Журнал: journalctl -u itp-gateway -f" || { journalctl -u itp-gateway -n 20 --no-pager; exit 1; }
