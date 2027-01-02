#!/usr/bin/env bash
# dsh-confinado.sh — enciende el dsh de un asistente AISLADO, en un servidor Linux con systemd. Lo lanza `AsistenteController` (cfg.dsh).
#
# Corre con un usuario que solo existe mientras dura, sin ver el disco de los servicios ni sus secretos, y lo que escribe desaparece con el.
# Las llaves pasan por el entorno: no quedan en la linea de ordenes ni en un fichero. `DSH_HOME` tiene que poder leerlo cualquiera
# (`/var/cache/asistentes-der/<nombre>`): ahi solo esta el perfil, sin llaves.
set -euo pipefail
: "${DSH_HOME:?falta DSH_HOME}"
llaves=(); for v in $(compgen -e ASISTENTE_LLAVE_ || true); do llaves+=(-E "$v"); done
[ "${#llaves[@]}" -gt 0 ] || { echo "ninguna llave" >&2; exit 3; }

exec systemd-run --quiet --pipe --wait --collect --unit="asistente-$(basename "$DSH_HOME")-$$" \
  "${llaves[@]}" -E DSH_HOME=/tmp/dsh -E HOME=/tmp/dsh \
  -p DynamicUser=yes -p PrivateTmp=yes -p PrivateDevices=yes -p ProtectSystem=strict -p ProtectHome=yes -p NoNewPrivileges=yes \
  -p ProtectKernelTunables=yes -p ProtectKernelModules=yes -p ProtectControlGroups=yes -p RestrictSUIDSGID=yes -p CapabilityBoundingSet= \
  -p "InaccessiblePaths=-/srv -/var/lib/crm -/etc/crm -/etc/dsh-chat-assistant -/etc/whatsapp-bot -/etc/wa-dsh -/etc/cloudflared -/var/log -/var/www -/var/backups" \
  -p "IPAddressDeny=169.254.0.0/16 fe80::/10 10.0.0.0/8 172.16.0.0/12 192.168.0.0/16 100.64.0.0/10" \
  -p MemoryMax=700M -p CPUWeight=700 \
  /bin/bash -c 'mkdir -p /tmp/dsh && cp -r "$1/profiles" /tmp/dsh/ && cd /tmp && shift && exec dsh "$@"' _ "$DSH_HOME" "$@"
