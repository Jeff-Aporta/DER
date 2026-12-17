/**
 * La migración de los datos del plugin `ops-reportes` (eliminado): sus filas (las observaciones que alguien hacia
 * sobre cualquier cosa) son ahora TIQUETES, y su tabla vieja se borra. La copia es idempotente.
 */
import { assertEquals } from "@std/assert";
import { sql } from "kysely";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { createRouter, createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { tksServer } from "@Jeff-Aporta/DER/src/03-plugins/05-operations-and-payments/ops-tks/index.ts";
import type { Tk } from "@Jeff-Aporta/DER/src/03-plugins/05-operations-and-payments/ops-tks/index.ts";
import { call } from "@Jeff-Aporta/DER/tests/_util.ts";

/** Sesión sin JWT: la cabecera `x-usuario` dice quién es. */
function sessionOf(req: Request): { id: string; claims: Record<string, unknown> } | null {
  const usuario = req.headers.get("x-usuario");
  if (!usuario) return null;
  return { id: usuario, claims: { roles: [], grupos: [] } };
}

/** La tabla vieja del plugin de reportes, con sus filas. */
async function tablaVieja(db: { kysely: any }): Promise<void> {
  await sql`create table ops_reportes (id text primary key, iempresa text, origin text, idorigin text, ambito text, tipo text, motivo text, correccion text, severidad text, jcontexto text, autor text, estado text, atendido_por text, ftoma text, javance text, iaplicador text, resultado text, fhcre text, fhcierre text)`.execute(db.kysely);
  await sql`insert into ops_reportes (id, iempresa, origin, idorigin, ambito, tipo, motivo, autor, estado, fhcre) values ('rep-1', 'acme', 'atencion.mensaje', 'm1', 'bot-ventas', 'redaccion', 'El tono es muy formal', 'ana', 'pendiente', '2026-01-01T10:00:00.000Z')`.execute(db.kysely);
  await sql`insert into ops_reportes (id, iempresa, origin, idorigin, ambito, tipo, motivo, autor, estado, fhcre) values ('rep-2', 'acme', 'crm.contacto', 'c1', 'ventas', 'dato', 'El telefono esta mal', 'beto', 'aplicada', '2026-01-02T10:00:00.000Z')`.execute(db.kysely);
}

Deno.test("tks-migracion: los reportes viejos se copian a tiquetes y su tabla se borra", async () => {
  registry.secure(null);
  const db = sqliteDatabase();
  try {
    await tablaVieja(db);
    const tks = createServer(tksServer, { db, cfg: {} });
    const router = createRouter([], { basePath: "/api", plugins: [tks] });
    registry.secure({ extract: sessionOf });
    await router.seed();

    const lista = await call(router, "GET", "tks/s", { headers: { "x-usuario": "ana" } });
    assertEquals((lista.data as Tk[]).length, 2, "las dos observaciones son tiquetes");
    const primero = (await call(router, "GET", "tk/rep-1", { headers: { "x-usuario": "ana" } })).data as Tk;
    assertEquals(primero.estado, "POR_HACER", "el estado viejo se traduce al del tablero");
    assertEquals(primero.contenido, "El tono es muy formal");
    assertEquals(primero.iusuario, "ana");
    const datos = primero.datos as { origen?: string; origin?: string; tipo?: string };
    assertEquals(datos.origen, "reportes");
    assertEquals(datos.origin, "atencion.mensaje");
    assertEquals(datos.tipo, "redaccion");
    const segundo = (await call(router, "GET", "tk/rep-2", { headers: { "x-usuario": "ana" } })).data as Tk;
    assertEquals(segundo.estado, "FINALIZADO", "una observacion cerrada queda cerrada");
    assertEquals(segundo.bfinalizado, true);

    const { rows: viejas } = await sql<{ n: number }>`select count(*) as n from sqlite_master where type = 'table' and name = 'ops_reportes'`.execute(db.kysely);
    assertEquals(Number(viejas[0]?.n ?? 0), 0, "la tabla vieja se borra");
  } finally {
    registry.secure(null);
    await db.destroy();
  }
});
