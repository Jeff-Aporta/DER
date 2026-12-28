# Skill: capacidades declarativas (requiere / usa / ofrece)

Catálogo (`ZCapacidad`, `src/00-common/schemas.ts`): `sesion`, `permisos`, `contexto`, `identidad`, `almacen`, `notificar`, `auditoria`. El tipo de cada proveedor está en `Proveedores` (sin casts al pedirlo: `router.capacidad("x")` da `Proveedores["x"] | null`).

## Declarar

```ts
const miPlugin: ServerPluginDef = {
  name: "agentes",
  requiere: ["sesion", "permisos", "contexto"],   // sin proveedor = ERROR al crear el Router
  usa: ["auditoria"],                              // opcional: router.capacidad("auditoria") es T | null
  ofrece() { return { auditoria: { registrar: async (e) => {} } }; },
  acciones: [{ clave: "agentes.admin", grupo: "agentes" }], // alimentan la semilla del catálogo de id-permisos
  irregularPaths: { admin: { method: "GET", path: "agentes/admin", security: { action: "agentes.admin" }, handler } },
};
createRouter(ctrls, { plugins, capacidades: { sesion, contexto: contextoDesdePeticion({ app: { query: "app" } }) } });
```

- **Resolución** (`src/02-controllers/server/capacidades.ts`, `resolverCapacidades`): los proveedores del consumidor (`RouterOptions.capacidades`) ganan; `permisos` se **compone** (`componerPermisos`: decide el primero que no devuelva `null`; si nadie opina, la puerta clásica del registro). Las puertas de `registry.secure` cuentan como proveedores implícitos de `sesion` y `permisos` (compatibilidad).
- **Ámbito** (`contexto`): `contextoDesdePeticion({ app, empresa })` con fuentes `{ query }`, `{ param }` (del patrón de la ruta), `{ cabecera }` o `{ sesion }` (claim). El Router lo deja en `ctx.state.ambito` y se lo pasa a `permisos.decidir(sesion, accion, { ambito, metodo, ruta })`.
- **id-roles como proveedor de `permisos`**: `cfg.politicas: { "agentes.admin": { globales: ["root"], app: ["admn_main"] } }` → decide esas acciones (rol global O rol en la app del ámbito; carga los roles de la base si la sesión no los trae) y no opina del resto (decide id-permisos / el registro).
- **Orden**: el `seed` de los plugins corre en orden topológico (quien ofrece antes que quien requiere/usa); un ciclo es error.
- **Fakes**: `permitirTodo()`, `denegarTodo()`.
- Prueba de referencia: `tests/server/capacidades.test.ts` (caso admin-agentes).

## Pendiente (siguiente fase)

- Ámbito automático por columna (`iempresa`/`iapp`) que sustituya el filtrado manual de ~8 servers.
- Seguridad por defecto de plugin/entidad heredada por sus rutas.
- `exigir*()` de id-permisos → `action` declarativo en las rutas que aún lo llaman a mano.
- Proveedores reales de `identidad`/`almacen`/`notificar` en los plugins (`auditoria` ya la ofrece `sis-historial`; las otras tienen tipos y resolución, pero ningún plugin de DER las ofrece aún) y el MCP de identidad por el contrato de usuarios/roles.
- Mixins de fila como banderas y relaciones inferidas por convención `i<entidad>`.
