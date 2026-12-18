/**
 * state.ts — estado global mínimo de la app (sin DOM): usuario seleccionado, perfil de permisos y vista activa,
 * con suscripción por evento. El usuario se recuerda en localStorage (`mr:usuario`).
 */
import type { Profile, View } from "../consts/schemas.ts";

const KEY_USUARIO = "mr:usuario";
const bus = new EventTarget();

/** Estado en memoria. */
export const state: { usuario: string | null; perfil: Profile | null; vista: View | null } = { usuario: readUsuario(), perfil: null, vista: null };

function readUsuario(): string | null {
  try {
    return localStorage.getItem(KEY_USUARIO);
  } catch {
    return null;
  }
}

/** Cambia el usuario activo (null = anónimo) y avisa. */
export function setUsuario(usuario: string | null): void {
  state.usuario = usuario;
  try {
    if (usuario) localStorage.setItem(KEY_USUARIO, usuario);
    else localStorage.removeItem(KEY_USUARIO);
  } catch {
    /* sin almacenamiento */
  }
  bus.dispatchEvent(new CustomEvent("usuario", { detail: usuario }));
}

/** Guarda el perfil de permisos del usuario activo y avisa. */
export function setProfile(profile: Profile | null): void {
  state.perfil = profile;
  bus.dispatchEvent(new CustomEvent("perfil", { detail: profile }));
}

/** Cambia la vista activa y avisa. */
export function setView(view: View): void {
  state.vista = view;
  bus.dispatchEvent(new CustomEvent("vista", { detail: view }));
}

/** Suscripción a un cambio de estado; devuelve la función para desuscribirse. */
export function alChange(que: "usuario" | "perfil" | "vista", fn: () => void): () => void {
  bus.addEventListener(que, fn);
  return () => bus.removeEventListener(que, fn);
}

/** ¿El perfil activo permite la acción? Sin perfil (anónimo) → false; sin valor → true (como decide DER sin `denyByDefault`). */
export function can(permission: string | undefined, _verb = "POST"): boolean {
  if (!permission) return true;
  const p = state.perfil;
  if (!p || !p.usuario) return false;
  const v = p.permisos[permission];
  if (v === undefined) return true;
  return v !== false;
}
