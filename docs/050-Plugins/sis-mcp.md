---
title: MCP (Model Context Protocol)
tags: [plugin, sis-mcp, der]
aliases: [sis-mcp, mcp]
---

# MCP (Model Context Protocol)

## Qué resuelve

Publica el API de DER como un **servidor MCP**: un endpoint JSON-RPC 2.0 en la **raíz del origen** (`POST /mcp`) donde
Claude, el MCP Inspector o cualquier cliente MCP descubren y llaman las rutas del API como **herramientas**. No tiene
entidades ni tablas: no guarda datos, sólo traduce.

- El endpoint es una **ruta de raíz** (`rootPaths`): vive fuera del `basePath`, así que el cliente apunta al origen
  (`https://api.miapp.com/mcp`), no a `/api/mcp`. La ruta se cambia con `cfg.ruta`.
- Transporte MCP 2026-07-28 (acepta también 2025-11-25): sin estado, un POST es una petición y su respuesta.
- Es el mismo patrón de siempre: un JSON transversal (`mcpPlugin`) que el server completa (`mcpServer`).

## Cuándo usarlo

- Quieres que Claude, el MCP Inspector o cualquier cliente MCP llame las rutas de tu API como herramientas.

## Consumo por CDN

El consumidor fija el SHA de DER en su import map (nunca `@main`):

```json
{
  "imports": {
    "@Jeff-Aporta/DER/": "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@2b2bae6eebbe6f7962038a9b7b01c86eb2a8cec1/"
  }
}
```

El plugin vive en `src/03-plugins/01-sistema/sis-mcp/`; sus entradas públicas son `index.ts` (todo) y `client.ts` (lo del navegador).

```ts
import { mcpPlugin } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-mcp/index.ts";
```

## Entidades

Este plugin no guarda datos: no tiene entidades ni tablas.

## Columnas por entidad

Este plugin no guarda datos: no tiene columnas.

## Rutas

### CRUD de las entidades

Este plugin no publica CRUD de entidades: sus tablas se tocan sólo por las rutas del plugin.

### Rutas del plugin

| Método | Ruta | Acción | Seguridad | Qué hace |
| --- | --- | --- | --- | --- |
| POST | `/mcp` (raíz del origen) | `mcp` | pública | Endpoint JSON-RPC del servidor MCP: inicializar, listar y llamar herramientas, y listar recursos. Con `/mcp/<plugin>` limita el catálogo a un plugin. |
| POST | `/mcp/{plugin}` (raíz del origen) | `mcpDePlugin` | pública | Endpoint JSON-RPC del MCP de un solo plugin registrado: expone únicamente las herramientas y recursos de ese plugin. |
| GET | `/mcp/catalogo` (raíz del origen) | `catalogo` | pública | Devuelve el modo del MCP, los plugins registrados y cada herramienta con su seguridad. Exige sesión salvo que `requiereSesion` sea false. |
| GET | `/.well-known/oauth-protected-resource` (raíz del origen) | `oauth` | pública | Metadatos del recurso protegido OAuth (RFC 9728): indica dónde está el servidor de autorización. Responde 404 si no se declaró uno. |

| Método | Ruta | Qué hace |
|---|---|---|
| POST | `/mcp` (raíz) | el endpoint JSON-RPC (`cfg.ruta` lo cambia) |
| GET | `/.well-known/oauth-protected-resource/mcp` (raíz) | metadatos del recurso protegido (RFC 9728), desde `cfg.oauth` |

#### Métodos JSON-RPC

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

#### Herramientas generadas

| Origen | Nombre |
|---|---|
| CRUD de cada entidad expuesta | `<plural>_listar`, `_consultar`, `_ver`, `_crear`, `_editar`, `_borrar` |
| `paths` de una entidad | `<plural>_<procedimiento>` |
| `irregularPaths` de un plugin | `<plugin>_<procedimiento>` |
| `cfg.herramientas` | el `nombre` que declares (código en `services["mcp.herramientas"]`) |

El `inputSchema` es el JSON Schema de la entidad. **Cada herramienta hereda la seguridad de su ruta REST**: si la ruta pide
sesión o un permiso, la herramienta también, y se comprueba antes de ejecutar.

### Rutas SSE

Este plugin no expone SSE.

## Configuración y banderas

### Configuración (`cfg`)

| Clave | Tipo | Por defecto |
| --- | --- | --- |
| `ruta` | texto | — |
| `nombre` | texto | — |
| `version` | texto | — |
| `descripcion` | texto | — |
| `instrucciones` | texto | — |
| `requiereSesion` | sí/no | — |
| `versiones` | lista | — |
| `origenes` | lista | — |
| `claves` | mapa | — |
| `oauth` | objeto | — |
| `herramientas` | lista | — |
| `recursos` | lista | — |
| `prompts` | lista | — |
| `plugins` | mapa | — |
| `extra` | lista | — |
| `registro` | sí/no | — |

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

### Banderas de las entidades

Este plugin no guarda datos: no tiene banderas de entidad.

## Permisos y seguridad

| Nivel | Rutas | Qué exige |
| --- | --- | --- |
| pública | 4: `POST /mcp`, `POST /mcp/{plugin}`, `GET /mcp/catalogo`, `GET /.well-known/oauth-protected-resource` | ninguna sesión |
| sesión | ninguna | una sesión válida |
| sesión y permiso | ninguna | una sesión y el permiso de la acción (lo resuelve [[id-permisos]]) |
| según la acción | ninguna | lo que decida la definición de seguridad de la entidad, acción por acción |

## Diagrama entidad-relación

Este plugin no guarda datos: no tiene diagrama entidad-relación.

## Diagrama de componentes

Cada enlace va del consumidor a quien provee: la app consume las rutas, las rutas consumen la base y los dominios ajenos.

```iswc-component-diagram diagram-style=paradigm
{
  "componentDiagram": {
    "title": "MCP (Model Context Protocol) · Componentes",
    "layout": {
      "mode": "pack",
      "minGap": 72,
      "rowGap": 160,
      "colGutter": 120,
      "pkgCorridor": 360,
      "lanePitch": 32,
      "allowDiagonal": false
    },
    "packages": [
      {
        "id": "pkg-apps",
        "name": "Aplicaciones",
        "stereotype": "consumidores",
        "x": 40,
        "y": 80,
        "w": 240,
        "h": 200,
        "icon": "mdi:monitor-cellphone"
      },
      {
        "id": "pkg-api",
        "name": "MCP (Model Context Protocol)",
        "stereotype": "DER · sistema",
        "x": 360,
        "y": 80,
        "w": 460,
        "h": 230,
        "icon": "mdi:api"
      },
      {
        "id": "pkg-db",
        "name": "Base de datos",
        "stereotype": "SQL",
        "x": 900,
        "y": 80,
        "w": 240,
        "h": 160,
        "prohibido": true,
        "icon": "mdi:database"
      }
    ],
    "components": [
      {
        "id": "app",
        "name": "App consumidora",
        "stereotype": "createClient",
        "package": "pkg-apps",
        "x": 60,
        "y": 120,
        "w": 200,
        "h": 64
      },
      {
        "id": "db",
        "name": "SQL",
        "stereotype": "tablas",
        "package": "pkg-db",
        "x": 920,
        "y": 120,
        "w": 200,
        "h": 64
      },
      {
        "id": "grp-sin",
        "name": "rutas del plugin",
        "stereotype": "paths",
        "package": "pkg-api",
        "x": 380,
        "y": 120,
        "w": 420,
        "h": 90,
        "items": [
          "POST /mcp",
          "POST /mcp/{plugin}",
          "GET /mcp/catalogo",
          "GET /.well-known/oauth-protected-resource"
        ],
        "itemDescriptions": {
          "POST /mcp": "Endpoint JSON-RPC del servidor MCP: inicializar, listar y llamar herramientas, y listar recursos. Con `/mcp/\u003cplugin>` limita el catálogo a un plugin.",
          "POST /mcp/{plugin}": "Endpoint JSON-RPC del MCP de un solo plugin registrado: expone únicamente las herramientas y recursos de ese plugin.",
          "GET /mcp/catalogo": "Devuelve el modo del MCP, los plugins registrados y cada herramienta con su seguridad. Exige sesión salvo que `requiereSesion` sea false.",
          "GET /.well-known/oauth-protected-resource": "Metadatos del recurso protegido OAuth (RFC 9728): indica dónde está el servidor de autorización. Responde 404 si no se declaró uno."
        }
      }
    ],
    "links": [
      {
        "from": "app",
        "to": "grp-sin",
        "label": "HTTP"
      }
    ]
  }
}
```

## Rutas ilustradas

Cada ruta, de quien la llama a la tabla que toca: columnas por contexto (cliente, API, flujo, controllers y base) y, en la pestaña de al lado, la misma ruta como secuencia. De cada entidad se ilustran `list` y `post`; leer, actualizar, borrar y consultar tienen la misma forma.

### mcp · `POST /mcp`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "mcp (POST /mcp)",
    "steps": "auto",
    "columns": [
      {
        "id": "cliente",
        "label": "Cliente",
        "tipo": "clientes",
        "align": "center",
        "nodes": [
          {
            "id": "cliente",
            "label": "createClient",
            "kind": "class",
            "class": {
              "name": "createClient",
              "stereotype": "ClientController",
              "methods": [
                "mcp()"
              ]
            }
          }
        ]
      },
      {
        "id": "C",
        "label": "App / API",
        "tipo": "componentes",
        "groups": [
          {
            "id": "propios",
            "label": "Propios (MCP (Model Context Protocol))"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "MCP (Model Context Protocol)",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "MCP (Model Context Protocol)",
              "stereotype": "DER · sistema",
              "items": [
                "POST /mcp"
              ]
            },
            "description": "Endpoint JSON-RPC del servidor MCP: inicializar, listar y llamar herramientas, y listar recursos. Con `/mcp/\u003cplugin>` limita el catálogo a un plugin."
          },
          {
            "id": "fin",
            "label": "Fin",
            "shape": "end"
          }
        ]
      },
      {
        "id": "F",
        "label": "DER · MCP (Model Context Protocol)",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "acc",
            "label": "Ejecuta mcp()",
            "icon": "mdi:cog-outline"
          },
          {
            "id": "ok",
            "label": "200 con el JSON",
            "icon": "mdi:reply-outline"
          }
        ]
      },
      {
        "id": "controllers",
        "label": "Controllers",
        "tipo": "controllers",
        "nodes": [
          {
            "id": "ctl",
            "label": "MCP (Model Context Protocol)",
            "kind": "class",
            "class": {
              "name": "McpModelContextProtocolController",
              "stereotype": "ServerController",
              "methods": [
                "mcp()"
              ]
            }
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP POST /mcp"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /mcp"
      },
      {
        "from": "ctl",
        "to": "acc"
      },
      {
        "from": "acc",
        "to": "ok"
      },
      {
        "from": "ok",
        "to": "fin"
      },
      {
        "from": "fin",
        "to": "api",
        "label": "respuesta"
      }
    ]
  }
}
```

```iswc-sequence diagram-style=paradigm color=viewer tab="Secuencia"
{
  "sequence": {
    "title": "mcp (POST /mcp)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · MCP (Model Context Protocol)",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /mcp",
        "kind": "sync",
        "description": "Endpoint JSON-RPC del servidor MCP: inicializar, listar y llamar herramientas, y listar recursos. Con `/mcp/\u003cplugin>` limita el catálogo a un plugin."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Ejecuta mcp()",
        "kind": "self"
      },
      {
        "id": "m3",
        "from": "S",
        "to": "C",
        "label": "200 con el JSON",
        "kind": "reply"
      }
    ],
    "fragments": []
  }
}
```

---

### mcpDePlugin · `POST /mcp/{plugin}`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "mcpDePlugin (POST /mcp/{plugin})",
    "steps": "auto",
    "columns": [
      {
        "id": "cliente",
        "label": "Cliente",
        "tipo": "clientes",
        "align": "center",
        "nodes": [
          {
            "id": "cliente",
            "label": "createClient",
            "kind": "class",
            "class": {
              "name": "createClient",
              "stereotype": "ClientController",
              "methods": [
                "mcpDePlugin()"
              ]
            }
          }
        ]
      },
      {
        "id": "C",
        "label": "App / API",
        "tipo": "componentes",
        "groups": [
          {
            "id": "propios",
            "label": "Propios (MCP (Model Context Protocol))"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "MCP (Model Context Protocol)",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "MCP (Model Context Protocol)",
              "stereotype": "DER · sistema",
              "items": [
                "POST /mcp/{plugin}"
              ]
            },
            "description": "Endpoint JSON-RPC del MCP de un solo plugin registrado: expone únicamente las herramientas y recursos de ese plugin."
          },
          {
            "id": "fin",
            "label": "Fin",
            "shape": "end"
          }
        ]
      },
      {
        "id": "F",
        "label": "DER · MCP (Model Context Protocol)",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "acc",
            "label": "Ejecuta mcpDePlugin()",
            "icon": "mdi:cog-outline"
          },
          {
            "id": "ok",
            "label": "200 con el JSON",
            "icon": "mdi:reply-outline"
          }
        ]
      },
      {
        "id": "controllers",
        "label": "Controllers",
        "tipo": "controllers",
        "nodes": [
          {
            "id": "ctl",
            "label": "MCP (Model Context Protocol)",
            "kind": "class",
            "class": {
              "name": "McpModelContextProtocolController",
              "stereotype": "ServerController",
              "methods": [
                "mcpDePlugin()"
              ]
            }
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP POST /mcp/{plugin}"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "POST /mcp/{plugin}"
      },
      {
        "from": "ctl",
        "to": "acc"
      },
      {
        "from": "acc",
        "to": "ok"
      },
      {
        "from": "ok",
        "to": "fin"
      },
      {
        "from": "fin",
        "to": "api",
        "label": "respuesta"
      }
    ]
  }
}
```

```iswc-sequence diagram-style=paradigm color=viewer tab="Secuencia"
{
  "sequence": {
    "title": "mcpDePlugin (POST /mcp/{plugin})",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · MCP (Model Context Protocol)",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "POST /mcp/{plugin}",
        "kind": "sync",
        "description": "Endpoint JSON-RPC del MCP de un solo plugin registrado: expone únicamente las herramientas y recursos de ese plugin."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Ejecuta mcpDePlugin()",
        "kind": "self"
      },
      {
        "id": "m3",
        "from": "S",
        "to": "C",
        "label": "200 con el JSON",
        "kind": "reply"
      }
    ],
    "fragments": []
  }
}
```

---

### catalogo · `GET /mcp/catalogo`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "catalogo (GET /mcp/catalogo)",
    "steps": "auto",
    "columns": [
      {
        "id": "cliente",
        "label": "Cliente",
        "tipo": "clientes",
        "align": "center",
        "nodes": [
          {
            "id": "cliente",
            "label": "createClient",
            "kind": "class",
            "class": {
              "name": "createClient",
              "stereotype": "ClientController",
              "methods": [
                "catalogo()"
              ]
            }
          }
        ]
      },
      {
        "id": "C",
        "label": "App / API",
        "tipo": "componentes",
        "groups": [
          {
            "id": "propios",
            "label": "Propios (MCP (Model Context Protocol))"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "MCP (Model Context Protocol)",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "MCP (Model Context Protocol)",
              "stereotype": "DER · sistema",
              "items": [
                "GET /mcp/catalogo"
              ]
            },
            "description": "Devuelve el modo del MCP, los plugins registrados y cada herramienta con su seguridad. Exige sesión salvo que `requiereSesion` sea false."
          },
          {
            "id": "fin",
            "label": "Fin",
            "shape": "end"
          }
        ]
      },
      {
        "id": "F",
        "label": "DER · MCP (Model Context Protocol)",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "acc",
            "label": "Ejecuta catalogo()",
            "icon": "mdi:cog-outline"
          },
          {
            "id": "ok",
            "label": "200 con el JSON",
            "icon": "mdi:reply-outline"
          }
        ]
      },
      {
        "id": "controllers",
        "label": "Controllers",
        "tipo": "controllers",
        "nodes": [
          {
            "id": "ctl",
            "label": "MCP (Model Context Protocol)",
            "kind": "class",
            "class": {
              "name": "McpModelContextProtocolController",
              "stereotype": "ServerController",
              "methods": [
                "catalogo()"
              ]
            }
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP GET /mcp/catalogo"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /mcp/catalogo"
      },
      {
        "from": "ctl",
        "to": "acc"
      },
      {
        "from": "acc",
        "to": "ok"
      },
      {
        "from": "ok",
        "to": "fin"
      },
      {
        "from": "fin",
        "to": "api",
        "label": "respuesta"
      }
    ]
  }
}
```

```iswc-sequence diagram-style=paradigm color=viewer tab="Secuencia"
{
  "sequence": {
    "title": "catalogo (GET /mcp/catalogo)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · MCP (Model Context Protocol)",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /mcp/catalogo",
        "kind": "sync",
        "description": "Devuelve el modo del MCP, los plugins registrados y cada herramienta con su seguridad. Exige sesión salvo que `requiereSesion` sea false."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Ejecuta catalogo()",
        "kind": "self"
      },
      {
        "id": "m3",
        "from": "S",
        "to": "C",
        "label": "200 con el JSON",
        "kind": "reply"
      }
    ],
    "fragments": []
  }
}
```

---

### oauth · `GET /.well-known/oauth-protected-resource`

---

```iswc-flowchart diagram-style=paradigm animation=flow color=viewer tab="Enriquecido"
{
  "vectorFlow": {
    "title": "oauth (GET /.well-known/oauth-protected-resource)",
    "steps": "auto",
    "columns": [
      {
        "id": "cliente",
        "label": "Cliente",
        "tipo": "clientes",
        "align": "center",
        "nodes": [
          {
            "id": "cliente",
            "label": "createClient",
            "kind": "class",
            "class": {
              "name": "createClient",
              "stereotype": "ClientController",
              "methods": [
                "oauth()"
              ]
            }
          }
        ]
      },
      {
        "id": "C",
        "label": "App / API",
        "tipo": "componentes",
        "groups": [
          {
            "id": "propios",
            "label": "Propios (MCP (Model Context Protocol))"
          }
        ],
        "nodes": [
          {
            "id": "api",
            "label": "MCP (Model Context Protocol)",
            "kind": "component",
            "group": "propios",
            "component": {
              "name": "MCP (Model Context Protocol)",
              "stereotype": "DER · sistema",
              "items": [
                "GET /.well-known/oauth-protected-resource"
              ]
            },
            "description": "Metadatos del recurso protegido OAuth (RFC 9728): indica dónde está el servidor de autorización. Responde 404 si no se declaró uno."
          },
          {
            "id": "fin",
            "label": "Fin",
            "shape": "end"
          }
        ]
      },
      {
        "id": "F",
        "label": "DER · MCP (Model Context Protocol)",
        "tipo": "flujo",
        "nodes": [
          {
            "id": "acc",
            "label": "Ejecuta oauth()",
            "icon": "mdi:cog-outline"
          },
          {
            "id": "ok",
            "label": "200 con el JSON",
            "icon": "mdi:reply-outline"
          }
        ]
      },
      {
        "id": "controllers",
        "label": "Controllers",
        "tipo": "controllers",
        "nodes": [
          {
            "id": "ctl",
            "label": "MCP (Model Context Protocol)",
            "kind": "class",
            "class": {
              "name": "McpModelContextProtocolController",
              "stereotype": "ServerController",
              "methods": [
                "oauth()"
              ]
            }
          }
        ]
      }
    ],
    "edges": [
      {
        "from": "cliente",
        "to": "api",
        "label": "HTTP GET /.well-known/oauth-protected-resource"
      },
      {
        "from": "api",
        "to": "ctl",
        "label": "GET /.well-known/oauth-protected-resource"
      },
      {
        "from": "ctl",
        "to": "acc"
      },
      {
        "from": "acc",
        "to": "ok"
      },
      {
        "from": "ok",
        "to": "fin"
      },
      {
        "from": "fin",
        "to": "api",
        "label": "respuesta"
      }
    ]
  }
}
```

```iswc-sequence diagram-style=paradigm color=viewer tab="Secuencia"
{
  "sequence": {
    "title": "oauth (GET /.well-known/oauth-protected-resource)",
    "actors": [
      {
        "id": "C",
        "label": "createClient",
        "icon": "mdi:monitor-cellphone",
        "kind": "participant"
      },
      {
        "id": "S",
        "label": "DER · MCP (Model Context Protocol)",
        "icon": "mdi:server",
        "kind": "participant"
      }
    ],
    "messages": [
      {
        "id": "m1",
        "from": "C",
        "to": "S",
        "label": "GET /.well-known/oauth-protected-resource",
        "kind": "sync",
        "description": "Metadatos del recurso protegido OAuth (RFC 9728): indica dónde está el servidor de autorización. Responde 404 si no se declaró uno."
      },
      {
        "id": "m2",
        "from": "S",
        "to": "S",
        "label": "Ejecuta oauth()",
        "kind": "self"
      },
      {
        "id": "m3",
        "from": "S",
        "to": "C",
        "label": "200 con el JSON",
        "kind": "reply"
      }
    ],
    "fragments": []
  }
}
```

---

## Ejemplos

### Montarlo en el servidor

```ts
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { mcpServer } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-mcp/index.ts";

const mcp = createServer(mcpServer, { db, cfg: {} });
const router = createRouter(ctrls, { basePath: "/api", plugins: [mcp] });
await router.seed();
```

### Consumirlo desde el cliente

```ts
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/plugin.ts";
import { mcpPlugin } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-mcp/index.ts";

const mcp = createClient(mcpPlugin, { baseUrl: "https://api.miapp.com", headers: auth.headers });
```

```ts
const mcp = createClient(mcpPlugin, { baseUrl: "https://api.miapp.com", headers: auth.headers });
await mcp.inicializar();
const { tools } = await mcp.herramientas();
const r = await mcp.llamar("productos_listar", {});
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

### Autenticación

1. **Sesión de DER**: `Authorization: Bearer <token>`, resuelto por la puerta `extract` del registro.
2. **Clave de máquina** (`cfg.claves`): para bots; comparación en tiempo constante; el claim `acciones` acota lo que puede hacer (`*` = todo).
3. **OAuth (RFC 9728)**: el plugin sólo publica los metadatos; el servidor de autorización es externo.

**Decisión de diseño**: `tools/list`, `resources/list` y `prompts/list` **también exigen** sesión o clave (no sólo `tools/call`):
el catálogo revela el modelo de datos y los procedimientos del API, y REST protege lo equivalente (`/doc`, `/cfg`). Sólo el
apretón de manos es público, para que un cliente OAuth descubra el servidor antes de tener token. Un cliente que lista antes
de autenticar (el Inspector) debe usar una clave de máquina. Con `requiereSesion: false` todo queda abierto.

## Guías y skill relacionada

- Skill del plugin (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/mcp.md
- Skill general de plugins (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
- [[000-Como-es-un-plugin|Cómo es un plugin]]: lo que comparten todos (montaje, roles, eventos, hermeticidad y frontera con la app).
- [[id-permisos]] para los permisos · [[sis-websocket]] para los eventos en vivo.

## Código

La carpeta del plugin es `src/03-plugins/01-sistema/sis-mcp/`:

- `client.ts`
- `fns/`
- `index.ts`
- `schemas.ts`
- `server.ts`
