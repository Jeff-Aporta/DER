---
title: MCP (Model Context Protocol) · plugin de DER
tags: [plugin, sis-mcp, der]
aliases: [sis-mcp, mcp]
---

# MCP (Model Context Protocol)

Plugin `mcp` del dominio **sistema**. Su carpeta es `src/03-plugins/01-sistema/sis-mcp/`. Esta hoja se escribe a mano (`manual: true` en
`tools/docs-plugins.ts`): la plantilla común no sabe explicar JSON-RPC, herramientas ni autenticación. La skill de
agentes es `agents/skills/mcp.md`; el QUÉ está en `W-PLG-137` a `W-PLG-141` de `agents/specs/foundation/50-plugins.md`.

## Qué es

Publica el API de DER como un **servidor MCP**: un endpoint JSON-RPC 2.0 en la **raíz del origen** (`POST /mcp`) donde
Claude, el MCP Inspector o cualquier cliente MCP descubren y llaman las rutas del API como **herramientas**. No tiene
entidades ni tablas: no guarda datos, sólo traduce.

- El endpoint es una **ruta de raíz** (`rootPaths`): vive fuera del `basePath`, así que el cliente apunta al origen
  (`https://api.miapp.com/mcp`), no a `/api/mcp`. La ruta se cambia con `cfg.ruta`.
- Transporte MCP 2026-07-28 (acepta también 2025-11-25): sin estado, un POST es una petición y su respuesta.
- Es el mismo patrón de siempre: un JSON transversal (`mcpPlugin`) que el server completa (`mcpServer`).

## Cuándo usarlo

- Cuando quieres que un modelo (Claude, un bot de WhatsApp, un agente) manipule tu app con las mismas reglas que un
  cliente REST, sin escribir un servidor MCP a mano.
- Si la herramienta es sólo de tu app (calcular el IVA), no toques el plugin: decláralo en `cfg.herramientas` y su código en `services`.

## Diagrama

Este plugin no guarda datos: no tiene diagrama entidad-relación.

## Montar

```ts
import { createRouter, createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { mcpServer } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-mcp/server.ts";

const mcp = createServer(mcpServer, {
  db,
  cfg: { claves: { "clave-del-bot": { nombre: "bot", rol: "admin" } } },
  services: { "mcp.herramientas": { calcular_iva: (a) => Promise.resolve({ iva: Number(a.monto) * 0.19 }) } },
});
const router = createRouter(ctrls, { basePath: "/api", plugins: [auth, mcp] });
await router.seed();   // POST https://api.miapp.com/mcp
```

Hosts: Deno y Cloudflare (`router.fetch`) la sirven tal cual. En **Azure Functions**, `registerAzure` registra también las
rutas de raíz, pero Azure las cuelga del `routePrefix` de `host.json`: pon `"routePrefix": ""` para que `/mcp` quede en la raíz.

## Tablas

Sin tablas: este plugin no guarda datos.

## Rutas

| Método | Ruta | Qué hace |
|---|---|---|
| POST | `/mcp` (raíz) | el endpoint JSON-RPC (`cfg.ruta` lo cambia) |
| GET | `/.well-known/oauth-protected-resource/mcp` (raíz) | metadatos del recurso protegido (RFC 9728), desde `cfg.oauth` |

### Métodos JSON-RPC

| Método | Sesión | Qué devuelve |
|---|---|---|
| `initialize`, `server/discover`, `ping`, `notifications/initialized` | no (apretón de manos) | versión, capacidades y `serverInfo` |
| `tools/list` | sí | el catálogo de herramientas |
| `tools/call` | sí + permiso de la ruta | el resultado (`content`, `isError`) |
| `resources/list`, `resources/read` | sí | `der://<plural>` y los recursos propios |
| `prompts/list`, `prompts/get` | sí | los de `cfg.prompts` |

Errores: `-32600` petición inválida o versión/cabecera que no casa (400, `HeaderMismatch`), `-32601` método desconocido
(404), `-32602` herramienta o parámetros inválidos, `-32001` sin autorización (401 con `WWW-Authenticate: Bearer realm="mcp"`,
o 403 sin permiso u `Origin` no permitido), `-32002` recurso desconocido, `-32603` error interno.

### Herramientas generadas

| Origen | Nombre |
|---|---|
| CRUD de cada entidad expuesta | `<plural>_listar`, `_consultar`, `_ver`, `_crear`, `_editar`, `_borrar` |
| `paths` de una entidad | `<plural>_<procedimiento>` |
| `irregularPaths` de un plugin | `<plugin>_<procedimiento>` |
| `cfg.herramientas` | el `nombre` que declares (código en `services["mcp.herramientas"]`) |

El `inputSchema` es el JSON Schema de la entidad. **Cada herramienta hereda la seguridad de su ruta REST**: si la ruta pide
sesión o un permiso, la herramienta también, y se comprueba antes de ejecutar.

## Registrar entidades desde el MCP

`entidades_registrar` (sólo en `/mcp`) **define entidades nuevas en caliente**: JSON → `defineEntity` + `ServerController`
+ tabla, y el router reconstruye su tabla de rutas, así que la entidad nueva sale por REST **y** por MCP.

```jsonc
{ "entidades": [{ "singular": "tarea", "plural": "tareas",
  "columnas": { "itarea": { "type": "int", "pk": true, "autoincrement": true, "listar": true },
                "titulo": { "type": "string", "length": 80, "nullable": false, "listar": true } } }],
  "sembrar": true }
```

- Exige sesión y el permiso propio **`MCP:/entidades`** (el id de acción que evalúa `registry.decide`); con
  `cfg.registro: false` no se publica.
- Un plural que ya existe es un error (409), no un 500; si la ruta nueva choca, el router queda como estaba.
- Lo registrado usa el sistema de DER (registro, entidades y controllers). Quien quiera otro sistema lo monta por su
  cuenta con `router.registrar(ctrl)`.
- Las rutas nuevas sólo las ve el matcher genérico (`router.fetch`): los hosts que registran la tabla al arrancar
  (Azure, Workers) no las recogen.

## Configuración

Se valida con Zod al crear el server (una clave desconocida falla).

| Clave | Qué es | Por defecto |
|---|---|---|
| `ruta` | ruta del endpoint en la raíz | `mcp` |
| `requiereSesion` | si el endpoint exige sesión o clave | `true` |
| `versiones` | versiones de MCP aceptadas | `["2026-07-28", "2025-11-25"]` |
| `origenes` | `Origin` permitidos (contra DNS rebinding) | todos |
| `claves` | claves de máquina `{ "<clave>": { nombre, rol, iapp, acciones } }` | ninguna |
| `oauth` | `{ servidor, recursos, scopes, audiencia }` de los metadatos | ninguno |
| `herramientas`, `recursos`, `prompts` | lo propio de la app | vacío |
| `plugins` | qué plugins publican su MCP (`{ "<plugin>": false }` lo apaga) | todos los que declaran MCP |

## Autenticación

1. **Sesión de DER**: `Authorization: Bearer <token>`, resuelto por la puerta `extract` del registro.
2. **Clave de máquina** (`cfg.claves`): para bots; comparación en tiempo constante; el claim `acciones` acota lo que puede hacer (`*` = todo).
3. **OAuth (RFC 9728)**: el plugin sólo publica los metadatos; el servidor de autorización es externo.

**Decisión de diseño**: `tools/list`, `resources/list` y `prompts/list` **también exigen** sesión o clave (no sólo `tools/call`):
el catálogo revela el modelo de datos y los procedimientos del API, y REST protege lo equivalente (`/doc`, `/cfg`). Sólo el
apretón de manos es público, para que un cliente OAuth descubra el servidor antes de tener token. Un cliente que lista antes
de autenticar (el Inspector) debe usar una clave de máquina. Con `requiereSesion: false` todo queda abierto.

## Roles

El plugin no tiene roles propios: los permisos de cada herramienta son los de su ruta REST, resueltos por `id-permisos`.

## Eventos

No publica eventos en vivo.

## Consumo

```ts
// import map del consumidor (el SHA es fijo: no hay alias; ver pines.md)
// "@Jeff-Aporta/DER/": "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@2b2bae6eebbe6f7962038a9b7b01c86eb2a8cec1/"
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/plugin.ts";
import { mcpPlugin } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-mcp/index.ts";

const mcp = createClient(mcpPlugin, { baseUrl: "https://api.miapp.com", headers: auth.headers });
await mcp.inicializar();
const { tools } = await mcp.herramientas();
const r = await mcp.llamar("productos_listar", {});
```

## Pruebas

`tests/plugins/sis-mcp/mcp.test.ts` (21 casos: raíz y ruta, catálogo, llamadas, auth y claves, OAuth, recursos/herramientas propios,
orígenes, versiones, `HeaderMismatch`, `RouterOptions.raiz`, decisión de sesión, cliente) y `tests/http/hosts.test.ts` (rutas
de raíz en Azure).

## Hermeticidad

La carpeta del plugin es AUTOCONTENIDA: se puede copiar a un repo aparte sin tocar nada de fuera.

- De este plugin, fuera de su carpeta, sólo se importan sus ENTRADAS PÚBLICAS: `index.ts` (la completa) y `client.ts` (la del cliente). `fns/`, `schemas.ts` y `server.ts` son internos.
- Dentro de la carpeta, sus propios ficheros se importan con ruta RELATIVA; el núcleo, la librería compartida y la entrada de otro plugin, con el alias `@Jeff-Aporta/DER/…`.
- El NÚCLEO no conoce plugins: lo que necesita de este plugin lo lee de su `def` (sus renombres de tablas y las migraciones de datos de sus entidades).

## Frontera con la app

Lo TRANSVERSAL va aquí (protocolo, catálogo generado, auth). Lo PARTICULAR (herramientas de negocio, recursos, prompts) va en
el repo de la app, en `cfg` y `services`.

## Ver también

- Skill: `agents/skills/mcp.md` · identidad: [[id-identity]] · permisos: [[id-permisos]] · índice de plugins: [[inventario]].
