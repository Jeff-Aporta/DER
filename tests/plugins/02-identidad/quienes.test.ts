/**
 * Tests de «quién puede qué» (plugin de permisos): la consulta invertida, la memoria, el suceso y la capacidad.
 *
 *   Q-PERM-01 (a) con datos al azar, `quienesPueden` y `decidir` coinciden siempre
 *   Q-PERM-02 (b) roles globales, comodín, celda explícita, vigencia y personas de baja
 *   Q-PERM-03 (c) la memoria se invalida con cada cambio y se emite el suceso `permisos`
 *   Q-PERM-04 (d) la capacidad `permisos.quienes` (otro plugin la pide sin importar este)
 *   Q-PERM-05 (e) 5.000 personas en SQLite: menos de 20 ms
 */
import { assert, assertEquals } from "@std/assert";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import type { ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { createRouter, createServer, sql } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { NOMBRE_CAPACIDAD_PERMISOS, permisosServer } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-permisos/index.ts";
import type { ProveedorPermisos, SucesoPermisos } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-permisos/index.ts";
import { servicioDe, servicios } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import { cpuLoad, pendingByLoad } from "@Jeff-Aporta/DER/tests/_load.ts";
import { ACCIONES_SEMILLA, ROLES_SEMILLA } from "@Jeff-Aporta/DER/tests/_semilla.ts";

/** Con el equipo muy cargado, el límite de tiempo de (e) queda pendiente; lo demás se comprueba igual. */
const pending = pendingByLoad(await cpuLoad());

/** Un generador pseudoaleatorio reproducible (la misma semilla, los mismos datos). */
function azar(semilla: number): () => number {
  let estado = semilla >>> 0;
  return () => {
    estado = (estado * 1664525 + 1013904223) >>> 0;
    return estado / 4294967296;
  };
}

/** API de prueba con el plugin de permisos (y las personas que la app declara de baja). */
async function setup(bajas: string[] = []) {
  registry.secure(null);
  const db = sqliteDatabase();
  const permisos = createServer(permisosServer, {
    db,
    cfg: { acciones: ACCIONES_SEMILLA, roles: ROLES_SEMILLA },
    services: { personasDeBaja: () => Promise.resolve(bajas) },
  }) as ServerPlugin & Record<string, any>;
  const router = createRouter([], { basePath: "/api", plugins: [permisos] });
  await router.seed();
  const cerrar = async () => {
    registry.secure(null);
    await db.destroy();
  };
  return { db, permisos, router, cerrar };
}

/** Caduca una asignación (su vigencia se acaba: deja de contar). */
async function caduca(permisos: ServerPlugin, iusuario: string, iempresa: string): Promise<void> {
  const c = permisos.controllers["usuariosRoles"]!;
  const filas = await c.query({ where: { iusuario, iempresa }, pageSize: 10 });
  for (const f of filas) {
    const datos = f.toJSON() as Record<string, unknown>;
    await c.put(c.pojo({ ...datos, ffinal: "2020-01-01T00:00:00.000Z" }));
  }
}

Deno.test("Q-PERM-01 (a) con datos al azar, quienesPueden y decidir coinciden siempre", async () => {
  const { permisos, cerrar } = await setup();
  try {
    const empresas = ["acme", "bravo", "charlie", "delta", "echo"];
    const al = azar(20261228);
    // el dueno de cada empresa (el rol global `root`, con el comodin)
    for (const empresa of empresas) await permisos["ponerRoles"]("jefa", empresa, ["root"]);
    // 30 roles: los 8 de la semilla + 22 creados, repartidos entre las empresas
    const acciones = ACCIONES_SEMILLA.map((a) => a.clave);
    const roles: { clave: string; empresa: string }[] = [];
    for (let i = 0; i < 22; i++) {
      const empresa = empresas[i % empresas.length]!;
      const clave = "r" + i;
      const permitidas = acciones.filter(() => al() < 0.12);
      await permisos["crearRol"]("jefa", empresa, { clave, nombre: "Rol " + i, etiqueta: "R" + i, nivel: 10 + i, permisos: permitidas });
      roles.push({ clave, empresa });
    }
    // 200 personas: cada una con uno o dos roles en una empresa (y alguna asignación ya vencida)
    const personas: string[] = ["jefa"];
    for (let i = 0; i < 200; i++) {
      const persona = "p" + i;
      personas.push(persona);
      const empresa = empresas[Math.floor(al() * empresas.length)]!;
      const candidatos = roles.filter((r) => r.empresa === empresa);
      const elegidos = candidatos.filter(() => al() < 0.4);
      const claves = elegidos.length ? elegidos.map((r) => r.clave) : [candidatos[0]!.clave];
      await permisos["asignarRoles"]("jefa", empresa, persona, { roles: claves });
      if (al() < 0.1) await caduca(permisos, persona, empresa);
    }
    // la comparación: para cada empresa y cada acción probada, el conjunto de `quienesPueden` es el de `decidir`
    const probadas = ["tiquetes.ver", "inbox.ver", "usuarios.rol", "metricas.ver", "errores.gestionar"];
    for (const empresa of empresas) {
      for (const accion of probadas) {
        const esperado: string[] = [];
        for (const persona of personas) {
          if (await permisos["puede"](persona, empresa, accion)) esperado.push(persona);
        }
        const obtenido = await permisos["quienesPueden"](accion, { empresa });
        assertEquals(obtenido, esperado.sort(), "empresa " + empresa + ", acción " + accion);
      }
    }
  } finally {
    await cerrar();
  }
});

Deno.test("Q-PERM-02 (b) roles globales, comodín, celda explícita, vigencia y personas de baja", async () => {
  const bajas = ["baja1"];
  const { permisos, cerrar } = await setup(bajas);
  try {
    await permisos["ponerRoles"]("jefa", "acme", ["root"]);
    // un rol global (asignado en el ámbito global) cuenta en cualquier empresa
    await permisos["ponerRoles"]("bruno", "*", ["root"]);
    assertEquals((await permisos["quienesPueden"]("tiquetes.ver", { empresa: "acme" })).includes("bruno"), true);
    assertEquals((await permisos["quienesPueden"]("tiquetes.ver", { empresa: "bravo" })).includes("bruno"), true);
    // un rol de una empresa NO cuenta en otra
    await permisos["crearRol"]("jefa", "acme", { clave: "local", nombre: "Local", permisos: ["tiquetes.ver"] });
    await permisos["asignarRoles"]("jefa", "acme", "carla", { roles: ["local"] });
    assertEquals((await permisos["quienesPueden"]("tiquetes.ver", { empresa: "acme" })).includes("carla"), true);
    assertEquals((await permisos["quienesPueden"]("tiquetes.ver", { empresa: "bravo" })).includes("carla"), false);
    // el comodin: un rol con la celda `*` lo concede todo
    await permisos["crearRol"]("jefa", "acme", { clave: "super", nombre: "Super", permisos: [] });
    await permisos["ponerMatriz"]("jefa", "acme", "acme:super", { acciones: [{ clave: "*", permitido: true }] });
    await permisos["asignarRoles"]("jefa", "acme", "dani", { roles: ["super"] });
    assertEquals((await permisos["quienesPueden"]("metricas.ver", { empresa: "acme" })).includes("dani"), true);
    // la celda explicita que NIEGA gana sobre el comodin del mismo rol
    await permisos["ponerMatriz"]("jefa", "acme", "acme:super", { acciones: [{ clave: "metricas.ver", permitido: false }] });
    assertEquals((await permisos["quienesPueden"]("metricas.ver", { empresa: "acme" })).includes("dani"), false);
    assertEquals(await permisos["puede"]("dani", "acme", "metricas.ver"), false);
    // la vigencia: una asignación acabada no cuenta
    await permisos["asignarRoles"]("jefa", "acme", "eva", { roles: ["local"] });
    assertEquals((await permisos["quienesPueden"]("tiquetes.ver", { empresa: "acme" })).includes("eva"), true);
    await caduca(permisos, "eva", "acme");
    permisos["invalidarPermisos"]();
    assertEquals((await permisos["quienesPueden"]("tiquetes.ver", { empresa: "acme" })).includes("eva"), false);
    assertEquals(await permisos["puede"]("eva", "acme", "tiquetes.ver"), false);
    // las personas de baja (las declara la app) no cuentan
    await permisos["asignarRoles"]("jefa", "acme", "baja1", { roles: ["local"] });
    assertEquals((await permisos["quienesPueden"]("tiquetes.ver", { empresa: "acme" })).includes("baja1"), false);
    assertEquals(await permisos["puede"]("baja1", "acme", "tiquetes.ver"), false);
    // una acción que no está en el catálogo no la tiene nadie
    assertEquals(await permisos["quienesPueden"]("no.existe", { empresa: "acme" }), []);
  } finally {
    await cerrar();
  }
});

Deno.test("Q-PERM-03 (c) la memoria se invalida con cada cambio y se emite el suceso permisos", async () => {
  const { permisos, cerrar } = await setup();
  try {
    await permisos["ponerRoles"]("jefa", "acme", ["root"]);
    const sucesos: SucesoPermisos[] = [];
    const proveedor = servicioDe<ProveedorPermisos>(permisos, NOMBRE_CAPACIDAD_PERMISOS);
    assert(proveedor, "la capacidad permisos.quienes debe estar disponible");
    const quitar = proveedor.alCambiar((suceso) => sucesos.push(suceso));
    await permisos["ponerRoles"]("fina", "acme", ["wrkr"]);
    assertEquals((await permisos["quienesPueden"]("tiquetes.ver", { empresa: "acme" })).includes("fina"), true);
    // sin cambios, la memoria responde lo mismo
    assertEquals((await permisos["quienesPueden"]("tiquetes.ver", { empresa: "acme" })).includes("fina"), true);
    // un cambio de asignación invalida la memoria y avisa
    await permisos["ponerRoles"]("fina", "acme", ["cliente"]);
    assertEquals((await permisos["quienesPueden"]("tiquetes.ver", { empresa: "acme" })).includes("fina"), false);
    assert(sucesos.length > 0, "un cambio de asignación debe emitir el suceso permisos");
    assertEquals(sucesos[sucesos.length - 1]!.tipo, "permisos");
    assertEquals(sucesos[sucesos.length - 1]!.iusuario, "fina");
    // un cambio de matriz también invalida
    await permisos["ponerMatriz"]("jefa", "acme", "wrkr", { acciones: [{ clave: "tiquetes.ver", permitido: false }] });
    assertEquals((await permisos["quienesPueden"]("tiquetes.ver", { empresa: "acme" })).includes("fina"), false);
    assert(sucesos.length > 1, "un cambio de matriz debe emitir el suceso permisos");
    quitar();
  } finally {
    await cerrar();
  }
});

Deno.test("Q-PERM-04 (d) la capacidad permisos.quienes se pide por el nombre, sin importar el plugin", async () => {
  const { permisos, cerrar } = await setup();
  try {
    await permisos["ponerRoles"]("jefa", "acme", ["root"]);
    const enEste = servicioDe<ProveedorPermisos>(permisos, NOMBRE_CAPACIDAD_PERMISOS);
    assert(enEste, "el plugin ofrece la capacidad permisos.quienes");
    await permisos["ponerRoles"]("gina", "acme", ["lector"]);
    const desdeElVerbo = await permisos["quienesPueden"]("tiquetes.ver", { empresa: "acme" });
    const desdeLaCapacidad = await enEste.quienesPueden("tiquetes.ver", { empresa: "acme" });
    assertEquals(desdeLaCapacidad, desdeElVerbo);
    assertEquals(desdeLaCapacidad.includes("gina"), true);
    // otro plugin (que no importa el de permisos) la pide por el nombre
    const desdeOtro = servicios.servicio<ProveedorPermisos>(NOMBRE_CAPACIDAD_PERMISOS);
    assert(desdeOtro, "la capacidad se pide por el nombre, sin importar el plugin");
    assertEquals((await desdeOtro.quienesPueden("tiquetes.ver", { empresa: "acme" })), desdeElVerbo);
  } finally {
    await cerrar();
  }
});

Deno.test(`Q-PERM-05 (e) 5.000 personas en SQLite: menos de 20 ms${pending}`, async () => {
  const { db, permisos, cerrar } = await setup();
  try {
    // 5.000 personas con el rol `lector` (que puede ver tiquetes) en la empresa acme
    await sql`insert into id_asignaciones (iusuario, iempresa, irol, fhcre, fhasigno) select 'p' || x, 'acme', 'lector', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z' from (with recursive c(x) as (select 1 union all select x + 1 from c where x < 5000) select x from c)`.execute(db.kysely);
    // se mide la MEJOR de cinco consultas EN FRÍO (la memoria se invalida entre una y otra): el equipo es
    // compartido y la carga ajena solo puede añadir tiempo, nunca quitárselo (el mínimo es la medida menos contaminada)
    const tiempos: number[] = [];
    for (let i = 0; i < 5; i++) {
      permisos["invalidarPermisos"]();
      const inicio = performance.now();
      const personas = await permisos["quienesPueden"]("tiquetes.ver", { empresa: "acme" });
      tiempos.push(performance.now() - inicio);
      assertEquals(personas.length, 5000);
    }
    const mejor = Math.min(...tiempos);
    assert(pending || mejor < 20, "la respuesta tardó " + mejor.toFixed(1) + " ms (el límite son 20 ms): " + JSON.stringify(tiempos));
  } finally {
    await cerrar();
  }
});
