/**
 * lu/index.ts (plugin `errores`) — la LÓGICA del plugin, repartida en módulos:
 *
 * - `contexto.ts`: el contexto de un fallo (versión, nodo, usuario, huella) y los helpers de cliente.
 * - `middleware.ts`: el MIDDLEWARE GLOBAL (qué de una ruta fallida se guarda y qué rutas se ignoran).
 * - `estado.ts`: el ciclo de vida (`abierto` → `asignado` → `resuelto`) y los cambios de cada transición.
 * - `consulta.ts`: los filtros de la cola y el resumen para el vigilante.
 * - `anonimos.ts`: la llave del día y la puerta de los reportes anónimos (el límite por IP y huella).
 * - `tabla.ts`: el controller de la tabla de errores como lo ve la lógica.
 * - `registro.ts`: el autoreporte (el fallo de una ruta se registra solo, deduplicado por huella).
 * - `triggers.ts`: los triggers que engancha el consumidor (sin nada de una máquina concreta).
 * - `purga.ts` y `on-error.ts`: la purga de lo resuelto y el `onError` del router.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/errores.md
 */
export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/lu/anonimos.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/lu/contexto.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/lu/consulta.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/lu/estado.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/lu/middleware.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/lu/on-error.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/lu/purga.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/lu/registro.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/lu/tabla.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/lu/triggers.ts";
