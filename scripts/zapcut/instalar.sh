#!/bin/bash
# Instala o ZapCut no servidor (rodar lá, como root):  bash /opt/infopro-hub/scripts/zapcut/instalar.sh [telefone-do-dono] [--pessoal]
# --pessoal: o número ligado é o pessoal do dono; o ZapCut só responde quem escrever "zapcut" (ver servico.filtrar_pessoal).
# WhatsApp próprio (container waha-zapcut, porta 3005) + serviço infopro-zapcut (porta 3105), só em 127.0.0.1.
# O telefone de teste (opcional, 55DDNUMERO) usa o Claude do servidor; todo o resto conecta o próprio Claude.
# Rodar de novo atualiza. Ligar o número:  /opt/infopro-venv/bin/python /opt/infopro-hub/scripts/zapcut/servico.py --conectar 55DDNUMERO
set -e
D=/root/.infopro-hub/zapcut
mkdir -p "$D/sessoes" "$D/videos" /etc/infopro
chmod 700 "$D"
# músicas livres (CC0 / domínio público) que o modo adm oferece; cópia do acervo que já está no servidor
mkdir -p "$D/musicas"
for m in gymnopedie-1 gymnopedie-3 gnossienne-1 gnossienne-3 clair-de-lune air-bach; do
  cp -n "/root/.infopro-hub/danilo/acervo/$m.ogg" "$D/musicas/" 2>/dev/null || true
done
/opt/infopro-venv/bin/pip install -q --upgrade anthropic

umask 077
python3 - "$D/config.json" "$1" "$2" <<'PY'
import json, os, secrets, sys
arq, casa = sys.argv[1], "".join(c for c in sys.argv[2] if c.isdigit())
c = json.load(open(arq)) if os.path.exists(arq) else {"waha_url": "http://127.0.0.1:3005", "waha_api_key": secrets.token_hex(24),
     "sessao": "default", "porta": 3105, "segredo_webhook": secrets.token_hex(24), "dashboard_senha": secrets.token_hex(12),
     "link": "https://infopro-hub.vercel.app/zapcut", "casa": []}
if casa and casa not in c["casa"]:
    c["casa"].append(casa)
if sys.argv[3] == "--pessoal":
    if not casa:
        raise SystemExit("--pessoal precisa do telefone do dono")
    c.update(numero_pessoal=True, meu_numero=casa)
json.dump(c, open(arq, "w"), indent=1)
open("/etc/infopro/waha-zapcut.env", "w").write("\n".join([
    "WHATSAPP_DEFAULT_ENGINE=GOWS", f"WAHA_API_KEY={c['waha_api_key']}", "WAHA_DASHBOARD_USERNAME=admin", f"WAHA_DASHBOARD_PASSWORD={c['dashboard_senha']}",
    "WHATSAPP_SWAGGER_USERNAME=admin", f"WHATSAPP_SWAGGER_PASSWORD={c['dashboard_senha']}", "WHATSAPP_API_PORT=3005", "WHATSAPP_API_HOSTNAME=127.0.0.1",
    "WAHA_BASE_URL=http://127.0.0.1:3005", f"WHATSAPP_HOOK_URL=http://127.0.0.1:3105/webhook?k={c['segredo_webhook']}", "WHATSAPP_HOOK_EVENTS=message.any",
    "WHATSAPP_RESTART_ALL_SESSIONS=True", "WHATSAPP_FILES_LIFETIME=900"]) + "\n")
PY

docker rm -f waha-zapcut >/dev/null 2>&1 || true
docker run -d --name waha-zapcut --restart unless-stopped --network host --env-file /etc/infopro/waha-zapcut.env \
  -v "$D/sessoes:/app/.sessions" devlikeapro/waha:gows-2026.9.2 >/dev/null

cat > /etc/systemd/system/infopro-zapcut.service <<'UNIT'
[Unit]
Description=ZapCut: edição de vídeo pelo WhatsApp
After=network-online.target docker.service

[Service]
WorkingDirectory=/opt/infopro-hub/scripts/zapcut
Environment=HOME=/root
Environment=PYTHONUNBUFFERED=1
Environment=PATH=/opt/infopro-venv/bin:/root/.infopro-hub/creator-bin:/usr/local/bin:/usr/bin:/bin
ExecStart=/opt/infopro-venv/bin/python /opt/infopro-hub/scripts/zapcut/servico.py
# a edição cede a vez para o resto do servidor (Danilo, Dalila…)
Nice=10
Restart=always
RestartSec=10
StandardOutput=append:/root/.infopro-hub/servicos-zapcut.log
StandardError=append:/root/.infopro-hub/servicos-zapcut.log

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable infopro-zapcut >/dev/null 2>&1
systemctl restart infopro-zapcut
sleep 3
systemctl is-active infopro-zapcut
