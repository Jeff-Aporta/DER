---
title: Auditoría DER · cierre del refactor (comparado con la línea base)
Estado: vigente
Autor: Jeff Aporta
tags: [auditoria, detectores, der, cierre, refactor]
aliases: [auditoria-cierre, cierre-refactor]
---

# Auditoría DER · cierre del refactor

El **cierre** de la línea base ([[auditoria-linea-base|auditoria-linea-base.md]]): qué queda de lo que había, qué se
resolvió y qué se discover. Todo lo que hay aquí está **verificado** con los comandos que se indican (no conjeturas).

- **Repo**: `Jeff-Aporta/DER` · **SHA del cierre**: `5f96bf1` (`der-reglas-sistema`) + el commit de este informe.
- **Cuándo**: 8-dic-2026 (tras las decisiones del autor del 7-dic y las del 8-dic: `fns.ts`, MCP en el `server.ts`,
  `nonNullable`, `import type` en su propia línea y función de una sentencia en una línea).
- **Cómo se reproduce**: `deno task auditar` (el informe por pantalla), `deno task auditar -- --json` (el dato) y
  `deno task test:all` (el gate).

## 1 · Línea base → cierre

| detector | qué mira | línea base | cierre | cómo se cerró |
|---|---|---:|---:|---|
| `undefined-opcional` | Props opcionales con `| undefined` · **BLOQUEANTE** | 0 | **0** | el codemod `codemod:undefined` (F2) |
| `exports-muertos` | Exports que nadie importa · **BLOQUEANTE** | 0 | **0** | el codemod `codemod:exports` (F1) |
| `html-quemado` | HTML quemado en `server.ts` | 0 | **0** | el server no escribe HTML: las páginas las trae el consumidor por URL |
| `nullable` | Columnas con `nullable:` (deben usar `nonNullable: true`) | 6 | **0** | F6: las columnas son nulas por defecto; la obligatoria, `nonNullable` |
| `prefijo-der` | Nombres con el prefijo `der_` | 0 | **0** | — |
| `snake-kebab` | Singular/plural con `_` o `-` | 2 | **0** | F6: `cuturl`/`cuturls` y compañía |
| `unicidad-nombres` | Singular/plural repetidos entre plugins | 0 | **0** | — |
| `mcp-faltante` | Plugins sin MCP | 1 | **0** | F9: el MCP de cada plugin vive en su `server.ts`; y el detector ya sólo mira las carpetas que **son** plugins (con `PluginDef`) |
| `constantes-fuera-de-schemas` | Constantes exportadas fuera de `schemas.ts` | 45 | **0** | F6–G2 (constantes a `schemas.ts`) + el detector afinado (el `PluginDef`/`ServerPluginDef` y las funciones no son constantes de valor) |
| `estructura-plugin` | Estructura de la carpeta del plugin | 0 | **0** | — |
| `sql-crudo` | SQL crudo en los plugins | 0 | **0** | — |
| `cableado-plugin` | Cableado sin lógica en `server.ts` e `index.ts` | 0 | **0** | F6–G2 (`fns.ts`/`fns/`) |
| **TOTAL** | | **54** | **0** | |

Los dos detectores **BLOQUEANTES** (`undefined-opcional` y `exports-muertos`) están en **0** y los vigilan
`tests/arch/undefined-opcional.test.ts` y `tests/arch/exports-muertos.test.ts`: el gate no puede ponerse en rojo por
ellos.

## 2 · El gate

```
deno task test:all      →  deno task check:all ✓  ·  deno lint ✓  ·  deno task test ✓
ok | 576 passed | 0 failed
```

(573 antes de este cierre: +3 pruebas nuevas de los detectores afinados.)

## 3 · Los dos detectores que se afinaron (y por qué)

Los dos detectores contaban cosas que **no son regla**. No se quitó ninguna regla: se afinó **qué se mira**.

### `constantes-fuera-de-schemas`: el `PluginDef` y el `ServerPluginDef` no son constantes de valor

El detector marcaba las 45 constantes de los plugins: 42 eran el `PluginDef` (`index.ts`) y el `ServerPluginDef`
(`server.ts`) —el JSON del plugin y su cableado, que por decisión del autor viven ahí— y 1 era una **función** flecha
(`const cfgDe = (p) => …` en `sis-apps/fns/contexto.ts`), que es lógica y va en el catálogo de funciones.

Ahora el detector se salta: (a) la constante anotada `: PluginDef` o `: ServerPluginDef` (la anotación lo delata) y
(b) la constante cuyo inicializador es una función (`(…) => …` o `function (…)`). Pruebas nuevas:
`prueba-constantes-fuera-de-schemas_test.mjs` (3 casos).

### `mcp-faltante`: sólo se mira lo que ES un plugin

El único hallazgo era `sis-websocket`, que **no es un plugin**: es el contrato del transporte en vivo (no tiene
entidades, no tiene `PluginDef`, no se monta en el servidor y por tanto no puede exponer MCP). El detector ahora
comprueba el `PluginDef` que cargó el auditor: si la carpeta no exporta uno, no es un plugin y no se mira; si el
cargador falló de verdad (un error de importación), eso **sí** es un hallazgo. Pruebas nuevas:
`prueba-mcp-faltante_test.mjs` (3 casos).

> **Decisión pendiente del autor**: si `sis-websocket` debe ser un plugin de pleno derecho (con `PluginDef` y MCP), es
> un encargo aparte (habría que decidir qué expone su MCP). Hoy no expone MCP porque no se monta.

## 4 · Los consumidores (lo que el refactor les rompe)

El refactor **cambia rutas de ficheros y nombres de plugin**, así que un consumidor con el SHA viejo sigue funcionando
(los pines por SHA se sirven tal cual) pero **no puede subir** sin tocar imports. Con el SHA nuevo (`5f96bf1`) se
comprobó consumidor a consumidor:

| Consumidor | Estado con su SHA actual | Qué le falta para el SHA nuevo |
|---|---|---|
| `muestralo-api` | **arranca** (`GET /api/salud` → 200) y su gate está en verde (48 pruebas) | (a) `src/03-plugins/common/*` → `src/03-plugins/00-common/*` (`tablas.ts`, `tareas.ts`, `almacen-disco.ts`); (b) `ops-errores` → `sis-errores` (`schemas.ts` y `fns/on-error.ts`); (c) el plugin `url` → `cuturl` (`urlServer` → `cuturlServer`, la clave `urls` → `cuturls`); (d) `TemplateRef` sin `| undefined`: con `exactOptionalPropertyTypes`, una plantilla con `sha` opcional se arma omitting el `sha` si no viene |
| `muestralo-api-utils` | arranca (es transversal de la API) | (a) `src/03-plugins/common/tablas.ts` → `src/03-plugins/00-common/tablas.ts`; (b) `id-roles/roles.ts` → `id-roles/fns/index.ts`; (c) el mismo `TemplateRef` (plantilla sin `sha` si no viene) |
| `deno-utils`, `mau-utils`, `dsh-full` | arrancan con su SHA | imports por `03-plugins/common/` → `03-plugins/00-common/` (el `canal`/`canal-vps` ya vive fuera de DER) |

### Los cambios de COMPORTAMIENTO (no de import) del SHA nuevo

| Cambio | Qué se ve | Qué tiene que hacer el consumidor |
|---|---|---|
| `sis-vistas`: el servidor **no escribe HTML** | vista protegida sin sesión y sin `cfg.login`: 401 **de texto** (`401 Necesitas iniciar sesión`), no la página de login genérica | declarar `cfg.loginHtml` (la URL de su página de login) o `cfg.login` (la redirección). Las pruebas del consumidor que esperaban `/api/usuarios/login` en el 401 quedan **obsoletas** (rota por refactor) |
| `sis-errores`: el estado del fallo es `abierto` | la fila de la bandeja de errores sale con `estado: "abierto"` (antes `pendiente`) | actualizar la expectativa de la prueba del consumidor |
| `TemplateRef.sha` sin `| undefined` | con `exactOptionalPropertyTypes`, `{ sha: undefined }` ya no es un `TemplateRef` | armar el objeto omitiendo `sha` cuando no viene |

> **Ninguno de estos tres es un fallo de DER**: el gate de DER está en verde y sus propias pruebas codifican el
> comportamiento nuevo. Lo que queda es la migración de los consumidores (un encargo propio, con su propio gate).

## 5 · Lo que se actualizó en este cierre

- **Skills** (`agents/skills/`): `plugins.md` (anatomía con `fns.ts`/`fns/`, el MCP en el `server.ts`), `estilo.md`
  (regla de imports con `import type` en su propia línea, `nonNullable`, los 12 detectores y cuáles bloquean),
  `objetos.md` (`nullable: false` → `nonNullable`), `vistas.md` (el login lo trae el consumidor por URL),
  `consumo-cdn.md` y `mcp.md` (los ejemplos con `nonNullable`).
- **Detectores**: `constantes-fuera-de-schemas` y `mcp-faltante` afinados, con sus pruebas.
- **Documentación**: este informe y la sección «El refactor de estructura» de [[pines|pines.md]].

## 6 · Lo que NO se tocó

- Los **repos base**: sólo se leyó `deno-utils`, `mau-utils`, `muestralo-api` y `muestralo-api-utils` para comprobar
  la compatibilidad; no se les cambió nada (la migración del consumidor queda documentada arriba, no aplicada).
- **Los pines**: ningún consumidor subió su SHA de DER (es una decisión, no un efecto secundario: ver [[pines]]).
- **Los datos y los secretos**: ni una tabla ni un secreto.

## 7 · El rescate de las ramas perdidas (15-dic-2026)

La auditoría profunda del 15-dic-2026 (`/root/auditoria/PROFUNDA.md` §3 y §7) avisó de dos ramas de DER que nunca
se publicaron. Cada una es una decisión, con su motivo:

| Rama | Commit | Decisión | Motivo |
|---|---|---|---|
| `dsh/der-g8-cuturl-goto-12082036` | `6e28fc7` | **INTEGRADA** (merge `--no-ff`) | El GATEWAY (`GET /x/<id>` → 302) y el id en base 36 no estaban en `main`: el enlace público era un FRAGMENTO (`#u-<tipo>-<codigo>`), que el navegador ni siquiera manda al servidor, así que no había redirección posible. Se integra adaptada a la estructura actual (el JSON del cliente en `client.ts`, el catálogo en `fns/`). |
| `dsh/der-g11-fns-unico-12092230` | `5354b58` | **DESCARTADA** | Su regla («el catálogo tiene una sola forma: `fns.ts` O `fns/`, y en `fns/` NO hay barrel») es ANTERIOR a la de `main` (`97ae93e`, 11-dic 11:41: el catálogo vive SIEMPRE en `fns/` y su entrada es `fns/index.ts`): integrarla revirtaba la regla vigente. Su contenido ya está en `main`, reorganizado (las mismas funciones, con el mismo cuerpo, en el barrel `fns/index.ts`). |

**La regla que sale de aquí**: una rama local que nunca se publica se RESCATA (merge `--no-ff`, con su SHA) o se
DESCARTA con el motivo escrito aquí. Y cuando dos commits del mismo día fixing la misma regla, manda el MÁS NUEVO
(comprobado con la fecha, no con el orden de los commits).
