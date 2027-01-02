---
title: Skills de DER — temario para agentes
tags: [der, skills]
aliases: [README, readme]
---

# Skills de DER — temario para agentes

> Punto de entrada de las **skills**: guías cortas, con ejemplos, para que un agente consuma o modifique DER sin leer el código. Cada archivo de `src/` enlaza esta skill general y la particular de su tema por CDN. URL base: `https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/`. La referencia completa está en `docs/` y el WHAT en `agents/specs/`.

## Cómo usar este temario

1. Lee primero la skill del tema por el que entraste (la "particular" que enlaza el archivo).
2. Si vas a consumir DER desde otro proyecto, lee además [[consumo-cdn|consumo-cdn.md]].
3. Si vas a modificar DER, lee [[estilo|estilo.md]] antes de tocar nada.

## Índice

| Skill | CDN | Léela cuando… |
|---|---|---|
| Consumo por CDN y Deno | [consumo-cdn.md](https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/consumo-cdn.md) | vas a importar DER desde una app (import map, entradas, dependencias) |
| Objetos: schemas, POJOs, registro, query | [objetos.md](https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/objetos.md) | defines entidades, columnas, secuencias, relaciones o consultas |
| Controllers (client y server) | [controllers.md](https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/controllers.md) | llamas acciones, escribes `pre*`, overrides, `/cfg`, `/doc`, permisos desde código |
| Servidor: motores, seed, router, hosts | [servidor.md](https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/servidor.md) | levantas un API: base de datos, tablas, propagación, rutas, Azure/Workers |
| Motor de navegador (datos en el frente) | [navegador.md](https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/navegador.md) | guardas datos en el navegador (IndexedDB): CRUD, consultas, secuencias base 36, caducidad y bundle por CDN |
| Plugins JSON | [plugins.md](https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md) | armas o escribes un plugin (`createClient`/`createServer`, `paths`, puertas de seguridad) |
| Entidad `usuarios` (identidad) | [identity.md](https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/identity.md) | login, sesiones, contraseñas, auditoría, JWT |
| Permisos RBAC (roles y matriz en la base) | [permisos.md](https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/permisos.md) | permisos por ACCION: catálogo de acciones, matriz rol x acción editable, 8 roles de semilla, `puede`/`exigir`/`exigirPermiso` |
| Capacidades declarativas | [capacidades.md](https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/capacidades.md) | `requiere`/`usa`/`ofrece` en el PluginDef, proveedores intercambiables (sesion, permisos, contexto…), ámbito desde la petición, id-roles como proveedor de permisos |
| Roles globales y por app | [roles.md](https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/roles.md) | roles GLOBALES (`root`) y POR APP (usuario ↔ app ↔ rol) con `tieneRolGlobal` / `tieneRolEnApp`; nombres definidos por cada app |
| Apps (aislamiento por iapp) | [apps.md](https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/apps.md) | cada negocio con su `iapp`: filtro obligatorio, ficha publica, purga de demos |
| Pagos (simulado, Wompi, Stripe, Mercado Pago) | [pagos.md](https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/pagos.md) | transferencia con comprobante, tarjeta, efectivo acordado; webhooks firmados |
| Contratos homogeneos | [contratos.md](https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/contratos.md) | el servidor sirve `GET contratos` (JSON Schema + rutas + version) y el front usa `clienteContratos` con CRUD generico por `iapp` |
| Asistente de IA de las apps | [asistente.md](https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/asistente.md) | `AsistenteController`: un solo asistente para todas las apps (dsh + OpenRouter gratis + MCP con el JWT de la persona); cada app pone instrucciones, modelos y capacidades |
| Public-controllers | [public-controllers.md](https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/public-controllers.md) | el servidor sirve en `GET public-controllers` los client controllers que DER genera (núcleo + un módulo por plugin) y el front los importa por URL en vez de vendorizarlos |
| Embeddings | [embeddings.md](https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/embeddings.md) | caché por huella, búsqueda, reducción, reglas de purga en JSON |
| Gestión de archivos | [archivos.md](https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/archivos.md) | carpetas, archivos, almacén del consumidor, relación libre `origin` + `idorigin` |
| Errores | [errores.md](https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/errores.md) | reportar errores desde una app o **atenderlos como agente** (toma, bitácora, cierre, reglas) |
| Disparadores (tandas y «lanzar-agente») | [disparadores.md](https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/disparadores.md) | agrupar por tandas los registros NUEVOS de cualquier entidad y entregarlos a una acción (la tool «lanzar-agente» la pone el consumidor) |
| Penalizaciones | [penalizaciones.md](https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/penalizaciones.md) | frenar fuerza bruta con vectores por IP y global |
| Tiquetes (tks) — EL tiquete transversal | [tks.md](https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/tks.md) | tablero kanban + tiquete de negocio (catálogo de tipos por empresa), historial, asignaciones y regla de cierre |
| Mensajes | [mensajes.md](https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/mensajes.md) | comentar cualquier entidad con un hilo de mensajes anidados |
| Calificaciones | [calificaciones.md](https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/calificaciones.md) | calificar cualquier entidad de -10 a 10 |
| Reacciones | [reacciones.md](https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/reacciones.md) | reaccionar con emojis a cualquier entidad |
| Notificaciones | [notificaciones.md](https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/notificaciones.md) | campana con contador: avisos a un usuario o a todos, bandeja y marcar leídas |
| Atención omnicanal (WhatsApp/Telegram) | [atencion.md](https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/atencion.md) | canales del negocio, clientes, chats con código, el contrato único del mensaje, modo auto/entrenamiento con propuestas y calificación del cliente final |
| Canal de bots | [canal.md](https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/canal.md) | la ENTRADA del canal: sus dos plugins ya viven en el repo `deno-utils` (por CDN con SHA pineado); aquí el punto de partida, las tablas y el MCP |
| MCP (Model Context Protocol) | [mcp.md](https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/mcp.md) | el API publicado como herramientas de un modelo (JSON-RPC en `/mcp`, con sesión y claves de máquina) |
| Voz (notas de voz) | [voz.md](https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/voz.md) | la voz de cada app como parte de su configuracion, y la sintesis de notas de voz |
| Historial de acciones | [historial.md](https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/historial.md) | quién hizo cada cosa, desde dónde y qué cambió; sin secretos; `GET historial` por páginas |
| Vistas por plantilla | [vistas.md](https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/vistas.md) | plantillas HTML por CDN (SHA, caché, `{{var}}` escapadas) servidas en `GET /views/<nombre>` con la política de la app |
| CDN (compartir carpetas por HTTP) | [cdn.md](https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/cdn.md) | sirves carpetas del server con prefijo, MIME, ETag y caché, para que otra app las importe por URL |
| Acortador de URLs | [cuturl.md](https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/cuturl.md) | enlaces cortos con id en base 36 y GATEWAY `GET /x/<id>` (302 al destino), consulta en JSON, anulación, un solo uso y expiración |
| RAG (índice compartido de recuperación) | [rag.md](https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/rag.md) | documentos tipados (preferencias, interacciones) que un asistente recupera por significado |
| Registro de plugins (los plugins que una app adopta) | [dat-plugins.md](https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/dat-plugins.md) | manifiesto, hash y SHA de cada plugin, token de app para lo privado y permisos cerrados por defecto |
| Estilo y reglas para modificar DER | [estilo.md](https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/estilo.md) | vas a editar `src/`, `tests/`, `docs/` o `agents/specs/` |

## Las otras carpetas de `agents/`

| Carpeta | Qué va ahí |
|---|---|
| `agents/specs/` | el QUÉ: comportamiento, contratos, criterios de aceptación |
| `agents/runbooks/` | el CÓMO: encargos repetibles, paso a paso |
| `agents/scripts/` | las herramientas: escaneos, verificadores, pins |
| `agents/skills/` | el temario: una skill corta por plugin o tema, con lo que hay que saber antes de tocarlo |

## Mapa archivo → skill particular

| Carpeta de `src/` | Skill particular |
|---|---|
| `00-common/`, `01-objects/` | objetos.md |
| `02-controllers/` (base, `client/`, `plugin.ts`) | controllers.md |
| `02-controllers/contratos/` | contratos.md |
| `02-controllers/asistente/` | asistente.md |
| `02-controllers/server/` (y `hosts/`) | servidor.md |
| `02-controllers/navegador/` | navegador.md |
| `03-plugins/00-common/`, `03-plugins/index.ts`, `03-plugins/client.ts` | plugins.md |
| `03-plugins/02-identidad/id-identity/` | identity.md |
| `03-plugins/02-identidad/id-permisos/` | permisos.md |
| `03-plugins/02-identidad/id-roles/` | roles.md |
| `03-plugins/01-sistema/sis-apps/` | apps.md |
| `03-plugins/01-sistema/sis-mcp/` | mcp.md |
| `03-plugins/01-sistema/sis-voz/` | voz.md |
| `03-plugins/01-sistema/sis-vistas/` | vistas.md |
| `03-plugins/01-sistema/sis-websocket/` | plugins.md |
| `03-plugins/05-operacion-y-pagos/pag-pagos/` | pagos.md |
| `03-plugins/05-operacion-y-pagos/ops-tks/` | tks.md |
| `03-plugins/01-sistema/sis-errores/` | errores.md |
| `03-plugins/01-sistema/sis-disparadores/` | disparadores.md |
| `03-plugins/01-sistema/sis-historial/` | historial.md |
| `03-plugins/05-operacion-y-pagos/ops-penalizaciones/` | penalizaciones.md |
| `03-plugins/03-comunicacion/com-mensajes/` | mensajes.md |
| `03-plugins/03-comunicacion/com-reacciones/` | reacciones.md |
| `03-plugins/03-comunicacion/com-calificaciones/` | calificaciones.md |
| `03-plugins/03-comunicacion/com-notificaciones/` | notificaciones.md |
| `03-plugins/03-comunicacion/com-atencion/` | atencion.md |
| `03-plugins/04-datos/dat-archivos/` | archivos.md |
| `03-plugins/04-datos/dat-embeddings/` | embeddings.md |
| `03-plugins/04-datos/dat-cdn/` | cdn.md |
| `03-plugins/04-datos/dat-cuturl/` | cuturl.md |
| `03-plugins/04-datos/dat-plugins/` | dat-plugins.md |
| `03-plugins/04-datos/dat-rag/` | rag.md |

## Tres reglas que siempre aplican

- Una sola definición (schema JSON + entidad) para client y server; los pojos se instancian de forma indirecta (`controller.pojo(...)`, `registry.pojo(plural, ...)`).
- Un `pre*` que retorna texto es un error 400; falsy es OK.
- El registro global (`registry`) tiene las entidades por plural, las puertas de seguridad (`extract`, `protected`, `permissions`) y la sesión singleton; sin `extract` no hay seguridad.
