---
title: "Skill: MCP (Model Context Protocol)"
tags: [der, skills]
aliases: [mcp]
---

# Skill: MCP (Model Context Protocol) — el API de DER publicado como herramientas de un modelo

[[transversales/der/agents/skills/README|← temario]] · referencia: `docs/050-Plugins/sis-mcp.md` · seguridad: [[id-identity]] · permisos: [[id-permisos]]

## Qué es

El plugin `mcp` publica un API de DER como un **servidor MCP**: un endpoint JSON-RPC 2.0 en la **raíz del origen**
(`POST /mcp` por defecto) donde Claude, el MCP Inspector o cualquier cliente del ecosistema descubren y llaman las
rutas del API como HERRAMIENTAS.

- El endpoint es una **ruta de raíz** (`rootPaths`): no cuelga del `basePath` del API. El cliente MCP apunta al ORIGEN
  (`https://api.miapp.com/mcp`), no a `/api/mcp`.
- El transporte es el de **MCP 2026-07-28**: sin estado, cada POST es una petición JSON-RPC y su respuesta.
- **Las herramientas se generan solas** de lo que el API publica: el CRUD de cada entidad expuesta y sus procedimientos.
  Cada herramienta lleva la **misma seguridad** que su ruta REST (misma sesión, mismos permisos).
- **La autenticación es la de DER**: la sesión del registro (`Authorization: Bearer`) y, si el consumidor quiere, las
  **claves de máquina** (`cfg.claves`) para los bots. Los **metadatos OAuth** (RFC 9728) los publica el propio plugin.
- **Todo exige sesión o clave salvo el apretón de manos** (`initialize`, `server/discover`, `ping`): también `tools/list`,
  `resources/list` y `prompts/list`, porque el catálogo revela el modelo de datos del API. Un cliente que lista antes de
  autenticar (el Inspector) usa una clave de máquina. Ver `W-PLG-140`.

## Montar (servidor)

```ts
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { mcpServer } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-mcp/server.ts";

const mcp = createServer(mcpServer, {
  db,
  cfg: {
    ruta: "/mcp",                                    // por defecto "/mcp"; se personaliza aquí
    requiereSesion: true,                           // por defecto true (salvo el apretón de manos)
    claves: { "clave-del-bot": { nombre: "bot", rol: "admin" } },   // claves de máquina (bots)
    oauth: { servidor: "https://auth.miapp.com", scopes: ["mcp:read"] },   // metadatos OAuth (RFC 9728)
    herramientas: [                                  // herramientas PROPIAS de la app
      { nombre: "calcular_iva", descripcion: "Calcula el IVA y el total", entrada: { type: "object", properties: { monto: { type: "number" } }, required: ["monto"] } },
    ],
  },
});
const router = createRouter(ctrls, { basePath: "/api", plugins: [auth, mcp] });
await router.seed();
// POST https://api.miapp.com/mcp
```

Las **herramientas propias** se implementan en `services` (`services["mcp.herramientas"][nombre]`); las **recursos
propios**, en `services["mcp.recursos"][uri]`.

## Montar (cliente)

```ts
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/plugin.ts";
import { mcpPlugin } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-mcp/index.ts";

const mcp = createClient(mcpPlugin, { baseUrl: "https://api.miapp.com", headers: auth.headers });
await mcp.inicializar();                 // initialize: versión, capacidades y serverInfo
const lista = await mcp.herramientas();  // tools/list
const r = await mcp.llamar("productos_listar", {});   // tools/call
const p = await mcp.llamar("productos_crear", { nombre: "mesa" });   // una propuesta: aún no hay registro
await mcp.aprobar(p.structuredContent.id);   // lo pulsa la persona; `aprobar(id, true)` si es delicada
const recursos = await mcp.recursos();   // resources/list
```

## La ruta del endpoint: la constante `MCP_RUTA`

El endpoint es una **ruta de raíz** (`rootPaths`): vive en la RAÍZ del origen, fuera del `basePath` del API. Su `path`
es la **constante** `MCP_RUTA` ("mcp"), no un literal quemado en el JSON: el servidor la usa también para renombrar el
endpoint con `cfg.ruta` (las rutas que empiezan por `mcp/` se cuelgan de la nueva). Su valor coincide con el plural del
plugin (`@plural`), así que el cliente y el servidor resuelven la MISMA URL ("mcp").

```ts
// src/03-plugins/01-sistema/sis-mcp/index.ts (el JSON transversal) y .../server.ts (el del servidor)
rootPaths: {
  mcp: { method: "POST", path: MCP_RUTA },        // = mcp (la constante; @plural daría lo mismo)
}
```

- **Nada quemado si existe su constante**: aquí la ruta ES una constante, porque el servidor la reescribe con
  `cfg.ruta` al arrancar; los comodines (`@ # $ %`) no compiten con ella.
- **Los comodines son OPCIONALES**: un `path` literal y extenso sigue siendo válido y sirve lo mismo (la gramática
  completa está en la skill `plugins.md` y en la spec `50-plugins.md`, W-PLG-148).

## Configuración (`cfg`)

| Clave | Qué es | Por defecto |
|---|---|---|
| `ruta` | la ruta del endpoint en la raíz (sin la barra inicial) | `mcp` |
| `requiereSesion` | si hace falta sesión para las herramientas (el apretón de manos es público) | `true` |
| `versiones` | las versiones del protocolo que se aceptan | `2026-07-28` y `2025-11-25` |
| `origenes` | los `Origin` permitidos (protección contra DNS rebinding) | todos |
| `claves` | las claves de máquina (`nombre`, `rol`, `iapp`, `acciones`) | ninguna |
| `oauth` | los metadatos del recurso protegido (RFC 9728) | ninguno |
| `herramientas` / `recursos` / `prompts` | lo propio de la app | vacío |
| `plugins` | qué plugins publican su MCP y con qué (`{ nombre: false }` lo apaga; `true` o un `McpPluginDef` lo personalizan) | todos los que declaran MCP |
| `extra` | herramientas propias sin plugin (`McpHerramientaPlugin[]`) | vacío |
| `registro` | si se publica `entidades_registrar` | `true` |
| `fichas` | las fichas de las acciones de la app, por nombre de herramienta (ver «Acciones») | vacío |
| `propuestaMs` | cuánto vive una propuesta sin aprobar | 15 min |

## Los métodos (JSON-RPC)

| Método | Qué hace | Sesión |
|---|---|---|
| `initialize` | la negociación (versión, capacidades, `serverInfo`) | no |
| `server/discover` | las versiones que se soportan y las capacidades | no |
| `ping` | el latido | no |
| `tools/list` | el catálogo de herramientas | sí |
| `tools/call` | ejecuta la herramienta si lee; si escribe, devuelve una propuesta | sí + permiso |
| `resources/list` / `resources/read` | los recursos (`der://<entidad>`) | sí |
| `prompts/list` / `prompts/get` | los prompts | sí |

## Nombres de las herramientas

- Entidad `productos`: `productos_listar`, `productos_consultar`, `productos_ver`, `productos_crear`,
  `productos_editar`, `productos_borrar` (y `productos_<procedimiento>`).
- Plugin `tks`: `tks_<procedimiento>`.
- App: el nombre que declare el consumidor en `cfg.herramientas`.
- El registro de entidades: `entidades_registrar` (sólo en `/mcp`).

## Registrar entidades desde el MCP: `entidades_registrar`

La herramienta `entidades_registrar` (sólo en `/mcp`; `cfg.registro: false` la quita) **define entidades nuevas en
caliente** al aprobar su propuesta (es delicada): JSON → `defineEntity` + `ServerController` + tabla, y el router reconstruye su tabla de rutas, así que la
entidad nueva sale por REST **y** por MCP.

```jsonc
// tools/call → entidades_registrar
{ "entidades": [{ "singular": "tarea", "plural": "tareas",
  "columnas": { "itarea": { "type": "int", "pk": true, "autoincrement": true, "listar": true },
                "titulo": { "type": "string", "length": 80, "nonNullable": true, "listar": true } } }],
  "sembrar": true }
```

- Exige sesión y el permiso propio **`MCP:/entidades`** (el id de acción que evalúa `registry.decide`).
- Un plural que ya existe hace fallar el paso con su motivo, no da un 500; si la ruta nueva choca, el router queda como estaba.
- Lo registrado usa el sistema de DER (registro, entidades y controllers). Quien quiera otro sistema lo monta por su
  cuenta con `router.registrar(ctrl)`.
- Las rutas nuevas sólo las ve el matcher genérico (`router.fetch`): los hosts que registran la tabla al arrancar
  (Azure, Workers) no las recogen.

## Acciones: escribir es proponer

Una herramienta que **lee** se ejecuta. Una que **escribe** no toca la base: guarda una **propuesta** y la devuelve en
`structuredContent`. La persona la aprueba en la pantalla y solo entonces se ejecuta.

**La ficha.** Una acción de escritura es una herramienta si tiene ficha. Lo demás ya está declarado y no se repite: qué hace
(`description` de su ruta), su entrada (el Zod de la ruta) y su permiso (la seguridad de la ruta).

```ts
export const MCP_TKS: McpPluginDef = {
  fichas: {                                   // por nombre de herramienta o de procedimiento
    estado: { resumen: "Pasar el tiquete {id} a {estado}", objetivo: "%tk" },
    tks_s_borrar: { resumen: "Borrar el tiquete {id}", delicada: true },
  },
  sinHerramienta: { subir: "La sube la pantalla: necesita el archivo." },   // con su motivo
};
```

| Campo | Qué es |
|---|---|
| `resumen` | la frase que lee quien aprueba, con sus datos (`{campo}`). La arma el código, no el modelo |
| `delicada` | borra, quita accesos, cobra o llega a otras personas: pide confirmar dos veces |
| `lectura` | la ruta es `POST` pero solo lee (una búsqueda): se ejecuta sin propuesta |
| `objetivo` | la ruta `GET` del registro que cambia (admite comodines): da el antes y avisa si ya cambió |
| `entrada` | el Zod del cuerpo, si la ruta no lo declara o si algún campo no debe pasar por el chat |

La app pone las de sus entidades y herramientas en `cfg.fichas`. Sin ficha, la acción no se publica y sale en `sinFicha` de
`GET /mcp/catalogo`. En DER, una acción de plugin sin ficha ni motivo hace fallar `tests/plugins/sis-mcp/mcp-por-plugin.test.ts`.

**La propuesta**: `{ id, estado, pasos: [{ accion, datos, resumen, delicada, antes, despues }], caduca, alcance }`.
`acciones_proponer` (solo en `/mcp`) junta varios pasos: `{ pasos: [{ accion, datos }] }`.

| Ruta (raíz, con la sesión de la persona) | Qué hace |
|---|---|
| `GET /mcp/propuestas/{id}` | la propuesta y su estado |
| `POST /mcp/propuestas/{id}/aprobar` | la ejecuta; `{ "confirmar": true }` si es delicada |
| `POST /mcp/propuestas/{id}/descartar` | deja de valer |

- Al **proponer** se validan todos los pasos y su permiso; si uno falla, no se guarda nada.
- Al **aprobar** se vuelve a mirar el permiso y se compara con cómo está hoy. Responde `409` con `motivo`: `caducada` (15 min;
  `cfg.propuestaMs`), `cambio`, `confirmar` (con `efectos`), `alcance` (otra app o empresa), `estado` (ya se resolvió).
- **Una sola vez**: dos clics a la vez ejecutan una.
- **Los pasos van en orden** y se paran en el primero que falla: estado `a_medias`, con lo hecho, lo que falló y lo que faltó.
- Ejecutar es lanzar la misma petición REST que haría la pantalla: mismas puertas (`router.autoriza`), mismo controller.
- La propuesta es de quien la pidió; para otra persona no existe. Una clave de máquina lee, pero no propone ni aprueba.
- Si la acción no tiene `objetivo`, o la persona no puede leer ese registro, `antes` es `null` y no se detecta el cambio.
- Se guardan en `sis_mcp_propuestas`, que no se publica por REST ni por MCP.

## El asistente de IA de la app

Quien usa este MCP desde la app es **un solo controller, igual en todas**: [[asistente]] (`AsistenteController`: dsh + OpenRouter gratis + este MCP con el JWT de la persona).

## La frontera con la app

Lo **transversal** va aquí (el endpoint, el protocolo, el catálogo, la autenticación). Lo **particular** de tu app no: sus
herramientas, recursos y prompts los declara el consumidor en `cfg` (JSON) y los implementa en `services`.

## Ver también

- Identidad: [[id-identity]] · permisos: [[id-permisos]] · el contrato: [[contratos]].

## MCP por plugin (en su `server.ts`) y sis-mcp como registro

- **TODOS los plugins exponen MCP** (activo por defecto): el `ServerPluginDef` de su `server.ts` lleva la propiedad `mcp` (un `McpPluginDef`: tipo y Zod en `src/00-common/schemas.ts`; la constante vive en su `schemas.ts`). Campos: `entidades` (`true` | claves), `acciones` (`listar|ver|crear|editar|borrar`; `consultar` va con `listar`), `procedimientos` (`true` | nombres de paths), `herramientas` (`{ nombre, handler, ruta? | action?, entrada?, soloLectura? }`), `recursos` (`{ uri, nombre, leer }`) `descripciones` (`{ <procedimiento>: "<texto propio>" }`), `fichas` y `sinHerramienta` (ver «Acciones»). **Inferencia**: lo omitido = todo lo del plugin.
- **Alias de ruta en el JSON**: las rutas del plugin pueden declarar un `alias:` detrás de su `path` y las demás escribirse `@alias/…` (el motor las expande). El MCP se construye con las rutas **YA resueltas**, así que nada cambia para las herramientas: el nombre sale de la CLAVE del path del JSON y el `ruta` de una herramienta propia sigue siendo esa clave (el alias no renombra nada). El alias es hermético (sólo dentro de su plugin) y el motor falla al cargar si un alias se repite, si un token `@x/` no existe o si hay un ciclo. Ver el piloto en [[notificaciones]].
- **El tipo lo deriva el Zod** (`McpPluginDef = z.infer<typeof ZMcpPluginDef>`): el tipo y el Zod no pueden divergir. Al añadir un campo al MCP, se añade al Zod, no al tipo.
- El consumidor lo apaga explícitamente: `cfg.plugins: { "<plugin>": false }`.
- **Seguridad = la de su ruta**: CRUD → la de la entidad; procedimiento → la de su path; herramienta propia con `ruta` → la de ese path, con `action` → sesión + esa acción, sin nada → sesión (nunca pública).
- **Registro** (`cfg` de sis-mcp): `plugins: { nombre: true | McpPluginDef | false }` (`false` = el consumidor lo apaga), `extra: McpHerramientaPlugin[]` (herramientas sin plugin). Sin `cfg.plugins` se registran TODOS los plugins que declaran MCP; las entidades de la app (las que no son de un plugin) se publican siempre.
- **Endpoints**: `POST /mcp` (agregado), `POST /mcp/{plugin}` (uno), `GET /mcp/catalogo` (modo, plugins y cada herramienta con su seguridad; exige sesión salvo `requiereSesion: false`).
- **Al arrancar** (`def.mounted`, lo llama el Router al terminar de montar): un plugin pedido con `true` que no declara MCP, o no montado, lanza.
- `services["mcp.herramientas"]` es **obsoleto** (aviso una vez por proceso): use el `handler` del `mcp` del plugin o `cfg.extra`.
- El guardián de `tests/plugins/sis-mcp/mcp-plugins.test.ts` comprueba que el `mcp` de cada plugin sólo nombra entidades y procedimientos que existen.
- Identidad por MCP: va por el CONTRATO de usuarios/roles (capacidades `sesion`/`permisos`/`identidad`, FASE CAP), no exponiendo id-* directamente.
