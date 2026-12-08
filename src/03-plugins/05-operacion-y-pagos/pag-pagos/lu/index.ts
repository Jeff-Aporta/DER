/**
 * lu/index.ts (plugin `pagos`) — la LÓGICA del plugin, en tres piezas: `reglas.ts` (lo que decide: el proveedor, las
 * instrucciones, las transiciones, la vista del cliente y el comprobante), `operaciones.ts` (lo que hace sobre las tablas:
 * crear, consultar, subir el comprobante, verificar, listar, mover de estado y atender el webhook) y `proveedores.ts` (los
 * adaptadores que hablan con la pasarela). El server solo cablea: pasa las tablas, la configuracion y los adaptadores.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md · https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/pagos.md
 */
export * from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/pag-pagos/lu/reglas.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/pag-pagos/lu/operaciones.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/pag-pagos/lu/proveedores.ts";
