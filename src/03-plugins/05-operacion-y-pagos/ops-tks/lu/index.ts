/**
 * lu/ (plugin `tks`) — la LOGICA del plugin de tiquetes, repartida en modulos (el barrel de la carpeta).
 *
 * - `normas.ts`: las reglas del tablero (normalizacion, estados, cierre, validacion de datos, visibilidad).
 * - `clasificacion.ts`: la discriminacion determinista de un reporte (tiquete o error del sistema).
 * - `computed.ts`: las columnas virtuales del tiquete (la cuenta de mensajes y la calificacion promedio), en Kysely.
 * - `tablero.ts`: las operaciones del tablero sobre la fuente que el server cablea (crear, listar, ver, cambiar,
 *   archivar, asignar, adoptar, cambiar de estado, comentar, catalogar, clasificar).
 *
 * Aqui no hay SQL ni HTTP: el server arma la fuente (sus controllers) y aqui se decide.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/tks.md
 */
export * from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/lu/clasificacion.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/lu/computed.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/lu/flujos.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/lu/migracion.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/lu/normas.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/lu/servidor.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/lu/tablero.ts";
