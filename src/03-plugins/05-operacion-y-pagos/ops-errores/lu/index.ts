/**
 * lu/index.ts (plugin `errores`) — la LÓGICA del plugin, repartida en módulos:
 *
 * - `contexto.ts`: el contexto de un fallo (versión, nodo, usuario, huella) y el `onFail` del cliente.
 * - `triggers.ts`: el sistema de triggers (la plantilla del agente, el trigger por defecto y su disparo).
 * - `anonimos.ts`: la llave del día y la puerta de los reportes anónimos (el límite por IP y huella).
 * - `tabla.ts`: el controller de la tabla de errores como lo ve la lógica.
 * - `registro.ts`: el autoreporte (el fallo del server se registra solo, deduplicado por huella).
 * - `purga.ts` y `on-error.ts`: la purga de lo atendido y el `onError` del router.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/errores.md
 */
export * from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-errores/lu/anonimos.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-errores/lu/contexto.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-errores/lu/on-error.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-errores/lu/purga.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-errores/lu/registro.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-errores/lu/tabla.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-errores/lu/triggers.ts";
