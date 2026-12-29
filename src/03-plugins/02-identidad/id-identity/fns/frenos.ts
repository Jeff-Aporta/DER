/**
 * fns/frenos.ts (plugin de identidad) — los contadores ATÓMICOS (`id_frenos`): cada intento se apunta en la base antes de
 * mirar la clave. Compara y escribe en una sola sentencia, así que diez intentos a la vez cuentan diez.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/identity.md
 */
import type { ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import type { Freno } from "../schemas.ts";

/** El contador guardado, o `null` si aún no hay. */
export async function frenoDe(p: ServerPlugin, id: string): Promise<Freno | null> {
  const f = await p.controllers["frenos"]!.get({ ifreno: id });
  return f ? { cuenta: Number(f.cuenta), desde: Number(f.desde), hasta: Number(f.hasta), version: Number(f.version) } : null;
}

/** Aplica un cambio al contador y devuelve cómo estaba y cómo queda. Si otro se adelanta, vuelve a leer y repite. */
export async function apunta(p: ServerPlugin, id: string, cambio: (previo: Freno | null) => Omit<Freno, "version">): Promise<{ previo: Freno | null; nuevo: Freno }> {
  const c = p.controllers["frenos"]!;
  for (;;) {
    const previo = await frenoDe(p, id);
    const nuevo = { ...cambio(previo), version: (previo?.version ?? 0) + 1 };
    const fila = c.pojo({ ifreno: id, ...nuevo });
    if (previo) {
      if (await c.updateOneWhere(fila, { version: previo.version })) return { previo, nuevo };
      continue;
    }
    try {
      await c.post(fila);
      return { previo, nuevo };
    } catch (e) {
      // otro lo creó primero: se repite sobre el suyo; si no hay fila, el fallo era de la base
      if (!(await frenoDe(p, id))) throw e;
    }
  }
}

/** Deja un contador a cero (la entrada fue buena o WhatsApp la reabrió). */
export async function limpiaFreno(p: ServerPlugin, id: string): Promise<void> {
  if (await frenoDe(p, id)) await apunta(p, id, () => ({ cuenta: 0, desde: 0, hasta: 0 }));
}

/** Devuelve el intento apuntado: los topes de red y de app cuentan fallos, no entradas buenas. */
export async function devuelve(p: ServerPlugin, id: string): Promise<void> { await apunta(p, id, (f) => ({ cuenta: Math.max(0, (f?.cuenta ?? 0) - 1), desde: f?.desde ?? 0, hasta: f?.hasta ?? 0 })); }
