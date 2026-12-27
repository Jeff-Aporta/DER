/**
 * fns/controladores.ts (plugin `tks`) — el REGISTRO DE CONTROLLERS: las PIEZAS REPETIBLES que la app pone en cualquier
 * columna de cualquier negocio. La misma pieza sirve en el tablero de un restaurante y en el de un hotel.
 *
 * DER trae las suyas (las que no saben nada del negocio): `tiquete.mover`, `tiquete.regresar`, `tiquete.asignar`,
 * `tiquete.item`, `tiquete.comentar` y `tiquete.cancelar`. La app AÑADE las suyas con su Zod (las registra en
 * `services.controladores` y las declara en `cfg.controladores`); un controller que no existe se rechaza al guardar
 * el flujo, asi que no queda un flujo que no se pueda ejecutar.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/tks.md
 */
import { ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ControladorTiquete, Tk } from "../schemas.ts";
import { ZDatosAsignar, ZDatosCancelar, ZDatosComentar, ZDatosItem, ZDatosMover, ZDatosRegresar } from "../schemas.ts";
import { flujoDe, pasosDe } from "./flujos.ts";
import { aplicarPaso, pasoAnteriorDe } from "./transicion.ts";

/** Los controllers de DER: las piezas que no saben nada del negocio (las de la app se registran aparte). */
const CONTROLADORES_TK: Record<string, ControladorTiquete> = {
  "tiquete.mover": {
    clave: "tiquete.mover",
    descripcion: "Pasa el tiquete al paso que le pida su flujo.",
    esquema: ZDatosMover,
    ejecutar: async (e) => {
      const paso = String(e.datos["paso"] ?? "");
      return await aplicarPaso(e.fuente, e.iempresa, e.iusuario, e.tk.id, { paso }, e.opciones);
    },
  },
  "tiquete.regresar": {
    clave: "tiquete.regresar",
    descripcion: "Devuelve el tiquete al paso anterior del flujo (pide motivo).",
    esquema: ZDatosRegresar,
    ejecutar: async (e) => {
      const motivo = String(e.datos["motivo"] ?? "");
      const definicion = await flujoDe(e.fuente, e.iempresa, e.tk.flujo ?? "");
      if (!definicion) throw new ValidationError("El tiquete no tiene flujo: no se puede devolver");
      const anterior = pasoAnteriorDe(pasosDe(definicion), e.tk.paso ?? "");
      if (!anterior) throw new ValidationError("El tiquete está en el primer paso: no se puede devolver");
      return await aplicarPaso(e.fuente, e.iempresa, e.iusuario, e.tk.id, { paso: anterior, comentario: motivo }, { ...e.opciones, haciaAtras: true, ignorarCondiciones: true });
    },
  },
  "tiquete.asignar": {
    clave: "tiquete.asignar",
    descripcion: "Pone responsable al tiquete (a una persona o a un rol).",
    esquema: ZDatosAsignar,
    ejecutar: async (e) => {
      const usuario = String(e.datos["iusuarioAsignado"] ?? "");
      const rol = String(e.datos["rol"] ?? "");
      if (!usuario && !rol) throw new ValidationError("La acción «tiquete.asignar» necesita un usuario o un rol");
      const cambios: Partial<Tk> = { fhact: e.fuente.ahora() };
      if (usuario) cambios.iusuarioAsignado = usuario;
      else cambios.jasignados = { usuarios: [], roles: [rol], grupos: [] };
      const guardado = await e.fuente.actualizarTque({ id: e.tk.id }, cambios);
      await e.fuente.crearEvento({ iempresa: e.iempresa, itk: e.tk.id, clase: "asignado", estadoAnterior: e.tk.estado, estado: guardado.estado, iusuario: e.iusuario, texto: "Asignado a " + (usuario || rol) });
      return guardado;
    },
  },
  "tiquete.item": {
    clave: "tiquete.item",
    descripcion: "Marca un item del tiquete como hecho.",
    esquema: ZDatosItem,
    ejecutar: async (e) => {
      const pendientes = Array.isArray(e.tk.jtodo) ? e.tk.jtodo : [];
      if (!pendientes.length) throw new ValidationError("El tiquete no tiene items");
      const indice = typeof e.datos["indice"] === "number" ? Number(e.datos["indice"]) : -1;
      const contenido = String(e.datos["contenido"] ?? "");
      const i = indice >= 0 ? indice : pendientes.findIndex((p) => p.contenido === contenido);
      const item = i >= 0 ? pendientes[i] : undefined;
      if (!item) throw new ValidationError("El item que se quiere marcar no existe");
      const nuevos = pendientes.map((p, k) => (k === i ? { ...p, hecho: true, jedit: { fh: e.fuente.ahora(), iusuario: e.iusuario } } : p));
      const guardado = await e.fuente.actualizarTque({ id: e.tk.id }, { jtodo: nuevos, fhact: e.fuente.ahora() });
      await e.fuente.crearEvento({ iempresa: e.iempresa, itk: e.tk.id, clase: "actualizado", estado: guardado.estado, iusuario: e.iusuario, texto: "Item hecho: " + item.contenido });
      return guardado;
    },
  },
  "tiquete.comentar": {
    clave: "tiquete.comentar",
    descripcion: "Deja una nota en el historial del tiquete.",
    esquema: ZDatosComentar,
    ejecutar: async (e) => {
      const texto = String(e.datos["texto"] ?? "");
      return await e.fuente.crearEvento({ iempresa: e.iempresa, itk: e.tk.id, clase: "comentario", estado: e.tk.estado, iusuario: e.iusuario, texto });
    },
  },
  "tiquete.cancelar": {
    clave: "tiquete.cancelar",
    descripcion: "Cancela el tiquete (pide motivo).",
    esquema: ZDatosCancelar,
    ejecutar: async (e) => {
      const motivo = String(e.datos["motivo"] ?? "");
      const guardado = await e.fuente.actualizarTque({ id: e.tk.id }, { estado: "CANCELADO", bfinalizado: true, fhact: e.fuente.ahora() });
      await e.fuente.crearEvento({ iempresa: e.iempresa, itk: e.tk.id, clase: "estado", estadoAnterior: e.tk.estado, estado: "CANCELADO", iusuario: e.iusuario, texto: motivo });
      return guardado;
    },
  },
};

/** Las claves de los controllers que DER trae (las de la app se suman a este registro). */
export function clavesDeControladores(controladores: ControladorTiquete[] | undefined): string[] {
  return [...Object.keys(CONTROLADORES_TK), ...(controladores ?? []).map((c) => c.clave)];
}

/** El registro de controllers: las de DER y las que la app registra (la app gana si repite una clave). */
export function registroDeControladores(controladores: ControladorTiquete[] | undefined): Record<string, ControladorTiquete> {
  const registro: Record<string, ControladorTiquete> = { ...CONTROLADORES_TK };
  for (const c of controladores ?? []) registro[c.clave] = c;
  return registro;
}
