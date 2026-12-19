# Salud de DER (contexto `consistencia`)

Esta carpeta es el **semillero de los chequeos de salud** de DER: el contexto `consistencia` del sistema de pruebas
del kit ISWC (chequeos periódicos de salud de una API ya en funcionamiento).

- `der.json` — los casos base de DER (uno por invariante), con su intervalo y su reconfirmación.
- `logs.sqlite` — el SQLite de logs de tests del repo (tablas `salud_corridas`, `salud_chequeos`,
  `salud_cooldowns`, `salud_reconfirmaciones`; columna `contexto`; retención 30 días). Va trackeado en el repo.

El QUÉ (el catálogo de invariantes y el protocolo) está en
[la spec de las invariantes](../specs/invariantes-der.md); el CÓMO, en el inspector
(`agents/scripts/auditoria/invariantes.ts`).

## Cómo se corre

El runner es el del kit, por CDN con el SHA pineado (nunca `@main`):

```bash
deno run -A --no-check "https://cdn.jsdelivr.net/gh/Jeff-Aporta/is-webcomponents@1f5cdfeefb/agents/scripts/salud.ts" \
  correr --suite agents/salud/der.json --sqlite agents/salud/logs.sqlite --reportar <baseUrl>
```

- `estado` — el último estado por contexto.
- `purgar` — saca los registros con más de 30 días.

Si la falla se confirma tras la reconfirmación, el runner la reporta al sistema de errores de la API
(`--reportar <baseUrl>`), que despierta el admin de la suite (`dsh-sync`).

## La base de datos que se vigila

El inspector necesita saber contra qué base de datos mira (DER no tiene una base propia: vigila las de las apps que
lo usan). Se la dice la variable de entorno **`DER_DB`** (o `--sqlite` en el propio inspector):

```bash
DER_DB=/root/work/transversales/muestralo-api/root/db/app.sqlite \
  deno run -A agents/scripts/auditoria/invariantes.ts --todos
```

- El inspector abre la base de datos **de solo lectura** (salvo `--marcar`, que solo toca campos derivados).
- Si la tabla de un caso no está en esa base (una app que no usa pagos, por ejemplo), ese caso sale **no evaluable**:
  no es verde ni rojo, y no se reporta.

## Dar de alta un caso nuevo

1. Copia un `checks[]` del ejemplo y cambia `caso`, `criterio` y el comando.
2. `intervaloMin` es el intervalo prudente del caso (30 min por defecto).
3. `reconfirmacion` es su temporizador propio: cada cuánto se vuelve a mirar (`cadaMin`) y cuánto dura la holgura
   (`holguraMin`). Si la falla persiste al acabar la holgura, se reporta.
4. El detector del caso vive en el plugin que posee los datos (`src/03-plugins/<grupo>/<plugin>/fns/invariantes.ts`)
   y su prueba, en `tests/invariantes/`.
