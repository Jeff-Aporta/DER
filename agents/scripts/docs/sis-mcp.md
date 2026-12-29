## Qué resuelve

Publica el API de DER como un **servidor MCP**: un endpoint JSON-RPC 2.0 en la **raíz del origen** (`POST /mcp`) donde
Claude, el MCP Inspector o cualquier cliente MCP descubren y llaman las rutas del API como **herramientas**. Lo
que lee se ejecuta; lo que escribe devuelve una **propuesta** que aprueba una persona. Su única tabla guarda esas propuestas.

- El endpoint es una **ruta de raíz** (`rootPaths`): vive fuera del `basePath`, así que el cliente apunta al origen
  (`https://api.miapp.com/mcp`), no a `/api/mcp`. La ruta se cambia con `cfg.ruta`.
- Transporte MCP 2026-07-28 (acepta también 2025-11-25): sin estado, un POST es una petición y su respuesta.
- Es el mismo patrón de siempre: un JSON transversal (`mcpPlugin`) que el server completa (`mcpServer`).

## Cuándo usarlo

- Quieres que Claude, el MCP Inspector o cualquier cliente MCP llame las rutas de tu API como herramientas.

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
| `fichas` | fichas de las acciones de escritura de la app: sin ficha no hay herramienta | vacío |
| `propuestaMs` | cuánto vive una propuesta sin aprobar | 15 min |

## Permisos y seguridad

## Rutas

| Método | Ruta | Qué hace |
|---|---|---|
| POST | `/mcp` (raíz) | el endpoint JSON-RPC (`cfg.ruta` lo cambia) |
| GET | `/.well-known/oauth-protected-resource/mcp` (raíz) | metadatos del recurso protegido (RFC 9728), desde `cfg.oauth` |
| GET | `/mcp/propuestas/{id}` (raíz) | la propuesta de la persona, con su estado |
| POST | `/mcp/propuestas/{id}/aprobar` (raíz) | la ejecuta una sola vez; `{ "confirmar": true }` si es delicada |
| POST | `/mcp/propuestas/{id}/descartar` (raíz) | deja de valer sin ejecutar nada |

#### Métodos JSON-RPC

| Método | Sesión | Qué devuelve |
|---|---|---|
| `initialize`, `server/discover`, `ping`, `notifications/initialized` | no (apretón de manos) | versión, capacidades y `serverInfo` |
| `tools/list` | sí | el catálogo de herramientas |
| `tools/call` | sí + permiso de la ruta | el resultado (`content`, `isError`) o, si escribe, la propuesta en `structuredContent` |
| `resources/list`, `resources/read` | sí | `der://<plural>` y los recursos propios |
| `prompts/list`, `prompts/get` | sí | los de `cfg.prompts` |

Errores: `-32600` petición inválida o versión/cabecera que no casa (400, `HeaderMismatch`), `-32601` método desconocido
(404), `-32602` herramienta o parámetros inválidos, `-32001` sin autorización (401 con `WWW-Authenticate: Bearer realm="mcp"`,
o 403 sin permiso u `Origin` no permitido), `-32002` recurso desconocido, `-32603` error interno.

#### Herramientas generadas

| Origen | Nombre |
|---|---|
| CRUD de cada entidad expuesta | `<plural>_listar`, `_consultar`, `_ver`, `_crear`, `_editar`, `_borrar` |
| `paths` de una entidad | `<plural>_<procedimiento>` |
| `irregularPaths` de un plugin | `<plugin>_<procedimiento>` |
| `cfg.herramientas` | el `nombre` que declares (código en `services["mcp.herramientas"]`) |

El `inputSchema` es el JSON Schema de la entidad. **Cada herramienta hereda la seguridad de su ruta REST**: si la ruta pide
sesión o un permiso, la herramienta también, y se comprueba antes de ejecutar.

#### Escribir es proponer

Una acción de escritura es una herramienta si tiene **ficha** (`resumen`, `delicada`, `objetivo`…): la del plugin en su `mcp.fichas` o la
de la app en `cfg.fichas`. Al llamarla se valida, se guarda la propuesta con el antes y el después, y no se toca nada más. Aprobarla
vuelve a mirar el permiso y si el dato cambió, y ejecuta la misma petición REST que haría la pantalla. Caduca a los 15 minutos. Las
claves de máquina leen, pero no proponen ni aprueban. Detalle: `agents/skills/mcp.md`, «Acciones».

## Ejemplos

```ts
const mcp = createClient(mcpPlugin, { baseUrl: "https://api.miapp.com", headers: auth.headers });
await mcp.inicializar();
const { tools } = await mcp.herramientas();
const r = await mcp.llamar("productos_listar", {});
const p = await mcp.llamar("productos_crear", { nombre: "mesa" });   // propuesta
await mcp.aprobar(p.structuredContent.id);                          // la persona la aprueba
```

## Detalle y reglas

### Montarlo en el servidor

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

### Registrar entidades desde el MCP

`entidades_registrar` (sólo en `/mcp`) **define entidades nuevas en caliente** al aprobar su propuesta: JSON → `defineEntity` + `ServerController`
+ tabla, y el router reconstruye su tabla de rutas, así que la entidad nueva sale por REST **y** por MCP.

```jsonc
{ "entidades": [{ "singular": "tarea", "plural": "tareas",
  "columnas": { "itarea": { "type": "int", "pk": true, "autoincrement": true, "listar": true },
                "titulo": { "type": "string", "length": 80, "nullable": false, "listar": true } } }],
  "sembrar": true }
```

- Exige sesión y el permiso propio **`MCP:/entidades`** (el id de acción que evalúa `registry.decide`); con
  `cfg.registro: false` no se publica.
- Un plural que ya existe hace fallar el paso con su motivo, no da un 500; si la ruta nueva choca, el router queda como estaba.
- Lo registrado usa el sistema de DER (registro, entidades y controllers). Quien quiera otro sistema lo monta por su
  cuenta con `router.registrar(ctrl)`.
- Las rutas nuevas sólo las ve el matcher genérico (`router.fetch`): los hosts que registran la tabla al arrancar
  (Azure, Workers) no las recogen.

### Autenticación

1. **Sesión de DER**: `Authorization: Bearer <token>`, resuelto por la puerta `extract` del registro.
2. **Clave de máquina** (`cfg.claves`): para bots; comparación en tiempo constante; el claim `acciones` acota lo que puede hacer (`*` = todo).
3. **OAuth (RFC 9728)**: el plugin sólo publica los metadatos; el servidor de autorización es externo.

**Decisión de diseño**: `tools/list`, `resources/list` y `prompts/list` **también exigen** sesión o clave (no sólo `tools/call`):
el catálogo revela el modelo de datos y los procedimientos del API, y REST protege lo equivalente (`/doc`, `/cfg`). Sólo el
apretón de manos es público, para que un cliente OAuth descubra el servidor antes de tener token. Un cliente que lista antes
de autenticar (el Inspector) debe usar una clave de máquina. Con `requiereSesion: false` todo queda abierto.
