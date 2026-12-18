/**
 * fns/providers.ts (plugin `pagos`) — los ADAPTADORES de proveedor: el contrato `ProveedorPago` y los cuatro adaptadores
 * (simulado, wompi, stripe y mercadopago). Cada adapter verifica la FIRMA de su webhook; sin llave en la configuracion el
 * adaptador queda DESHABILITADO y lo dice (el plugin no lo usa y la ruta del webhook lo rechaza).
 *
 * - `simulado`: aprueba o rechaza segun la regla configurada (`aprueba`, `rechaza`, `monto` o `pendiente`) y su webhook
 *   se firma con HMAC-SHA256 en la cabecera `x-simulado-firma`.
 * - `wompi`: el checksum del webhook es SHA256 de los valores de `signature.properties` (en su orden) + `timestamp` + el
 *   secreto de eventos; el evento trae la referencia que el comercio mando en la transaccion. OJO: este adaptador es el
 *   LEGADO de la plataforma (crea una transaccion directa, no un payment link): la via soportada es el servicio BYOK del
 *   CRM, que usa la llave de cada empresa.
 * - `stripe`: la cabecera `stripe-signature` trae `t=<ts>,v1=<HMAC-SHA256>` de `<ts>.<cuerpo>`.
 * - `mercadopago`: la cabecera `x-signature` trae `ts=<ts>,v1=<HMAC-SHA256>` del manifiesto
 *   `id:<id>;request-id:<x-request-id>;ts:<ts>;` y el secreto es la parte alfanumerica de la llave en minusculas.
 *
 * Aqui hay RED (la del proveedor): el server es el que la usa, pero nada de esto alcanza al servidor de DER.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md · https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/pagos.md
 */
import { HttpError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { AdaptersPayments, ConfigProvider, StatePayment, IntentoPayment, PaymentsConfig, ProviderPayment, ResultCreateIntento, ResultVerify, ResultWebhook } from "../schemas.ts";
import { HOSTS_WOMPI, SECRET_SIMULADO, URL_MERCADOPAGO, URL_STRIPE, WINDOW_FIRMA_SECONDS } from "../schemas.ts";
import { descriptionOf, stateOf, objectOf, textOf } from "./policy.ts";

const enc = new TextEncoder();

/** Bytes en hexadecimal en minusculas. */
function aHex(bytes: Uint8Array): string {
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** HMAC-SHA256 en hexadecimal (las firmas de Stripe y de MercadoPago). */
async function hmacHex(secret: string, text: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return aHex(new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(text))));
}

/** SHA-256 en hexadecimal (el checksum de Wompi). */
async function sha256Hex(text: string): Promise<string> {
  return aHex(new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(text))));
}

/** Compara dos firmas en tiempo constante (no filtra por tiempos). */
function mismaFirma(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Parsea un cuerpo JSON (vacio si no es JSON). */
function parsea(body: string): Record<string, unknown> {
  try {
    return objectOf(JSON.parse(body));
  } catch {
    return {};
  }
}

/** Las partes de una cabecera de firma (`t=1,v1=abc`): cada clave con sus valores. */
function partsOf(header: string): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const part of header.split(",")) {
    const trozos = part.split("=");
    const key = trozos[0]?.trim() ?? "";
    const value = trozos.slice(1).join("=").trim();
    if (!key || !value) continue;
    out[key] = [...(out[key] ?? []), value];
  }
  return out;
}

/** El valor que hay en una ruta con puntos (`data.transaction.id`), texto vacio si no esta. */
function valueEnRoute(root: unknown, route: string): string {
  let actual: unknown = root;
  for (const part of route.split(".")) {
    if (actual == null) return "";
    actual = objectOf(actual)[part];
  }
  return actual == null ? "" : textOf(actual);
}

/** El primer texto no vacio de una lista de candidatos (el primero que exista gana). */
function primeroOf(...candidatos: unknown[]): string {
  for (const c of candidatos) {
    const t = textOf(c);
    if (t) return t;
  }
  return "";
}

/** La transaccion de un evento o de una respuesta de Wompi (la forma real y las anidas). */
function transaccionOf(datos: Record<string, unknown>): Record<string, unknown> {
  const data = objectOf(datos["data"]);
  const directa = objectOf(data["transaction"]);
  if (Object.keys(directa).length) return directa;
  const anidada = objectOf(objectOf(data["data"])["transaction"]);
  if (Object.keys(anidada).length) return anidada;
  const list = Array.isArray(data["data"]) ? data["data"] : Array.isArray(datos["data"]) ? datos["data"] : null;
  if (list && list.length) return objectOf(list[0]);
  return data;
}

/** Adaptador de pruebas: aprueba o rechaza segun la regla configurada y deja forzar el resultado. */
export function adapterSimulado(cfg: ConfigProvider): ProviderPayment {
  const secret = cfg.llave ?? SECRET_SIMULADO;
  const rule = cfg.regla ?? "pendiente";
  const tope = cfg.montoMaximo ?? 0;
  const memory = new Map<string, { monto: number; estado: StatePayment }>();
  return {
    nombre: "simulado",
    habilitado: true,
    createIntent(intento: IntentoPayment): Promise<ResultCreateIntento> {
      memory.set(intento.referencia, { monto: intento.monto, estado: "pendiente" });
      return Promise.resolve({ referencia: intento.referencia, url_pago: `https://simulado.local/pago/${intento.referencia}`, instrucciones: `Paga ${intento.monto} ${intento.moneda} en el enlace de prueba` });
    },
    verificar(reference: string): Promise<StatePayment> {
      const e = memory.get(reference);
      if (!e) return Promise.resolve("pendiente");
      if (rule === "aprueba") return Promise.resolve("aprobado");
      if (rule === "rechaza") return Promise.resolve("rechazado");
      if (rule === "monto") return Promise.resolve(e.monto <= tope ? "aprobado" : "rechazado");
      return Promise.resolve(e.estado);
    },
    async webhook(request: Request): Promise<ResultWebhook | null> {
      const body = await request.text();
      const firma = request.headers.get("x-simulado-firma") ?? "";
      if (!mismaFirma(await hmacHex(secret, body), firma)) return null;
      const data = parsea(body);
      const reference = textOf(data["referencia"]);
      const state = stateOf(textOf(data["estado"]));
      if (!reference || !state) return null;
      const previo = memory.get(reference);
      memory.set(reference, { monto: previo?.monto ?? 0, estado: state });
      return { referencia: reference, estado: state };
    },
    simular(reference: string, state: StatePayment): boolean {
      const previo = memory.get(reference);
      memory.set(reference, { monto: previo?.monto ?? 0, estado: state });
      return true;
    },
  };
}
/** @deprecated Renombrado a `adapterSimulado` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const adaptadorSimulado = adapterSimulado;


/**
 * Adaptador de Wompi (Colombia) — LEGADO de la plataforma.
 *
 * - El monto viaja en CENTAVOS (`amount_in_cents`): el monto del intento es en pesos, salvo que la configuracion diga
 *   `centavos: true` (el monto ya viene en centavos).
 * - El host sale de `cfg.entorno` (`produccion` o `sandbox`); `cfg.url` manda sobre el.
 * - El checksum del evento es `SHA256(valores de signature.properties en su orden + timestamp + secreto)`: `properties`
 *   llega como OBJETO (la forma real) o como arreglo de rutas (la forma antigua: se resuelven contra `data`).
 * - `verificar` pregunta por el id de transaccion si lo hay y, si no, por `?reference=`.
 *
 * La via SOPORTADA de Wompi en el ecosistema es el servicio BYOK del CRM (la llave de cada empresa): este adaptador sirve
 * para pruebas y para avisos, no para el cobro real (crea una transaccion directa, no un payment link).
 */
export function adapterWompi(cfg: ConfigProvider): ProviderPayment {
  const secret = cfg.llave ?? "";
  const publica = cfg.publica ?? "";
  const entorno = cfg.entorno === "sandbox" ? "sandbox" : "produccion";
  const base = (cfg.url ?? `${HOSTS_WOMPI[entorno]}/v1`).replace(/\/+$/, "");
  const enCentavos = cfg.centavos === true;
  /** La consulta a Wompi: por id de transaccion si se conoce, si no por referencia. */
  const query = async (reference: string, txn_id?: string | null): Promise<Record<string, unknown> | null> => {
    const url = txn_id ? `${base}/transactions/${encodeURIComponent(txn_id)}` : `${base}/transactions?reference=${encodeURIComponent(reference)}`;
    const r = await fetch(url, { headers: { authorization: `Bearer ${secret}` } });
    if (!r.ok) return null;
    return transaccionOf(objectOf(await r.json()));
  };
  return {
    nombre: "wompi",
    habilitado: secret !== "" && cfg.habilitado !== false,
    async createIntent(intento: IntentoPayment): Promise<ResultCreateIntento> {
      const body = { amount_in_cents: enCentavos ? intento.monto : Math.round(intento.monto * 100), currency: intento.moneda, reference: intento.referencia, description: descriptionOf(intento), public_key: publica };
      const r = await fetch(`${base}/transactions`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${secret}` }, body: JSON.stringify(body) });
      if (!r.ok) throw new HttpError(502, `Wompi respondio ${r.status}: no se pudo crear la transaccion`);
      const data = objectOf(await r.json());
      const id = textOf(objectOf(data["data"])["id"]);
      const enlace = textOf(objectOf(data["data"])["permalink"]) || textOf(objectOf(data["data"])["payment_link_id"]);
      // las props opcionales sin valor NO se escriben (con `exactOptionalPropertyTypes` no admiten `undefined`).
      const url = enlace || undefined;
      const txn = id || undefined;
      return { referencia: intento.referencia, ...(url === undefined ? {} : { url_pago: url }), ...(txn === undefined ? {} : { txn_id: txn }) };
    },
    async verificar(reference: string, txn_id?: string | null): Promise<StatePayment> {
      try {
        const t = await query(reference, txn_id);
        if (!t) return "pendiente";
        return stateOf(textOf(t["status"])) ?? "pendiente";
      } catch {
        return "pendiente";
      }
    },
    async detalle(reference: string, txn_id?: string | null): Promise<ResultVerify> {
      try {
        const t = await query(reference, txn_id);
        if (!t) return { estado: "pendiente" };
        const state = stateOf(textOf(t["status"])) ?? "pendiente";
        // las props opcionales sin valor NO se escriben (con `exactOptionalPropertyTypes` no admiten `undefined`).
        const txn = primeroOf(t["id"], txn_id) || undefined;
        const medio = primeroOf(t["payment_method"]) || undefined;
        const fh = primeroOf(t["created_at"], t["processed_at"]) || undefined;
        const reason = primeroOf(t["status_detail"], t["error_message"], t["failure_reason"]) || undefined;
        return { estado: state, ...(txn === undefined ? {} : { txn_id: txn }), ...(medio === undefined ? {} : { medio }), ...(fh === undefined ? {} : { fh_pago: fh }), ...(reason === undefined ? {} : { motivo: reason }) };
      } catch {
        return { estado: "pendiente" };
      }
    },
    async webhook(request: Request): Promise<ResultWebhook | null> {
      const body = await request.text();
      const data = parsea(body);
      const firma = objectOf(data["signature"]);
      const timestamp = textOf(firma["timestamp"]) || textOf(data["timestamp"]) || (request.headers.get("x-wompi-timestamp") ?? "");
      const checksum = textOf(firma["checksum"]) || (request.headers.get("x-wompi-checksum") ?? "");
      if (!timestamp || !checksum) return null;
      // Ventana anti-replay (5 minutos, como Stripe): rechazar eventos con timestamp muy viejo o futuro
      const tsSeconds = Number(timestamp);
      if (!Number.isFinite(tsSeconds) || Math.abs(Math.floor(Date.now() / 1000) - tsSeconds) > WINDOW_FIRMA_SECONDS) return null;
      // Firma real de Wompi: SHA256(valores de signature.properties tomados de `data` + timestamp + secreto de eventos).
      // `properties` llega como OBJETO (valores en su orden) o como arreglo de rutas (se resuelven contra `data`).
      const root = objectOf(data["data"]);
      const properties = firma["properties"];
      const values = Array.isArray(properties)
        ? properties.map((route) => valueEnRoute(root, textOf(route))).join("")
        : Object.values(objectOf(properties)).map((v) => textOf(v)).join("");
      if (!mismaFirma(await sha256Hex(values + timestamp + secret), checksum.trim().toLowerCase())) return null;
      // El evento real trae `data.transaction` (o `data.data.transaction`): la transaccion manda.
      const transaccion = transaccionOf(data);
      const reference = textOf(transaccion["reference"]);
      const state = stateOf(textOf(transaccion["status"]) || textOf(objectOf(data["data"])["status"]));
      if (!reference || !state) return null;
      // las props opcionales sin valor NO se escriben (con `exactOptionalPropertyTypes` no admiten `undefined`).
      const txn = primeroOf(transaccion["id"]) || undefined;
      const medio = primeroOf(transaccion["payment_method"]) || undefined;
      const fh = primeroOf(transaccion["created_at"], transaccion["processed_at"]) || undefined;
      const reason = primeroOf(transaccion["status_detail"], transaccion["error_message"], transaccion["failure_reason"]) || undefined;
      return { referencia: reference, estado: state, ...(txn === undefined ? {} : { txn_id: txn }), ...(medio === undefined ? {} : { medio }), ...(fh === undefined ? {} : { fh_pago: fh }), ...(reason === undefined ? {} : { motivo: reason }) };
    },
  };
}
/** @deprecated Renombrado a `adapterWompi` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const adaptadorWompi = adapterWompi;


/** Adaptador de Stripe: la firma viaja en `stripe-signature` (`t=<ts>,v1=<HMAC-SHA256>` de `<ts>.<cuerpo>`). */
export function adapterStripe(cfg: ConfigProvider): ProviderPayment {
  const secret = cfg.llave ?? "";
  const url = cfg.url ?? URL_STRIPE;
  return {
    nombre: "stripe",
    habilitado: secret !== "",
    async createIntent(intento: IntentoPayment): Promise<ResultCreateIntento> {
      const body = new URLSearchParams({
        mode: "payment",
        client_reference_id: intento.referencia,
        "line_items[0][quantity]": "1",
        "line_items[0][price_data][currency]": intento.moneda.toLowerCase(),
        "line_items[0][price_data][unit_amount]": String(intento.monto),
        "line_items[0][price_data][product_data][name]": descriptionOf(intento),
      });
      const r = await fetch(url, { method: "POST", headers: { authorization: `Bearer ${secret}`, "content-type": "application/x-www-form-urlencoded" }, body: body });
      if (!r.ok) throw new HttpError(502, `Stripe respondio ${r.status}: no se pudo crear la sesion de pago`);
      const data = objectOf(await r.json());
      // las props opcionales sin valor NO se escriben (con `exactOptionalPropertyTypes` no admiten `undefined`).
      const urlPayment = textOf(data["url"]) || undefined;
      return { referencia: intento.referencia, ...(urlPayment === undefined ? {} : { url_pago: urlPayment }) };
    },
    async verificar(reference: string): Promise<StatePayment> {
      try {
        const r = await fetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(reference)}`, { headers: { authorization: `Bearer ${secret}` } });
        if (!r.ok) return "pendiente";
        const data = objectOf(await r.json());
        return stateOf(textOf(data["payment_status"])) ?? "pendiente";
      } catch {
        return "pendiente";
      }
    },
    async webhook(request: Request): Promise<ResultWebhook | null> {
      const body = await request.text();
      const parts = partsOf(request.headers.get("stripe-signature") ?? "");
      const timestamp = parts["t"]?.[0] ?? "";
      const firmas = parts["v1"] ?? [];
      if (!timestamp || !firmas.length) return null;
      const laSeconds = Number(timestamp);
      if (!Number.isFinite(laSeconds) || Math.abs(Math.floor(Date.now() / 1000) - laSeconds) > WINDOW_FIRMA_SECONDS) return null;
      const esperado = await hmacHex(secret, `${timestamp}.${body}`);
      if (!firmas.some((f) => mismaFirma(esperado, f))) return null;
      const event = parsea(body);
      const object = objectOf(objectOf(event["data"])["object"]);
      const reference = textOf(object["client_reference_id"]) || textOf(objectOf(object["metadata"])["referencia"]);
      const state = stateOf(textOf(object["payment_status"]));
      if (!reference || !state) return null;
      return { referencia: reference, estado: state };
    },
  };
}
/** @deprecated Renombrado a `adapterStripe` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const adaptadorStripe = adapterStripe;


/** Adaptador de MercadoPago: la firma viaja en `x-signature` (`ts=<ts>,v1=<HMAC-SHA256>` del manifiesto). */
export function mercadopagoAdapter(cfg: ConfigProvider): ProviderPayment {
  const llave = cfg.llave ?? "";
  const url = cfg.url ?? URL_MERCADOPAGO;
  const secret = secretMercadopago(llave);
  return {
    nombre: "mercadopago",
    habilitado: secret !== "",
    async createIntent(intento: IntentoPayment): Promise<ResultCreateIntento> {
      const body = { items: [{ title: descriptionOf(intento), quantity: 1, unit_price: intento.monto, currency_id: intento.moneda }], external_reference: intento.referencia, back_urls: { success: "", failure: "", pending: "" } };
      const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${llave}`, "x-idempotency-key": intento.referencia }, body: JSON.stringify(body) });
      if (!r.ok) throw new HttpError(502, `MercadoPago respondio ${r.status}: no se pudo crear la preferencia de pago`);
      const data = objectOf(await r.json());
      // las props opcionales sin valor NO se escriben (con `exactOptionalPropertyTypes` no admiten `undefined`).
      const urlPayment = textOf(data["init_point"]) || textOf(data["sandbox_init_point"]) || undefined;
      return { referencia: intento.referencia, ...(urlPayment === undefined ? {} : { url_pago: urlPayment }) };
    },
    async verificar(reference: string): Promise<StatePayment> {
      try {
        const r = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(reference)}`, { headers: { authorization: `Bearer ${llave}` } });
        if (!r.ok) return "pendiente";
        const data = objectOf(await r.json());
        return stateOf(textOf(data["status"])) ?? "pendiente";
      } catch {
        return "pendiente";
      }
    },
    async webhook(request: Request): Promise<ResultWebhook | null> {
      const body = await request.text();
      const parts = partsOf(request.headers.get("x-signature") ?? "");
      const timestamp = parts["ts"]?.[0] ?? "";
      const firmas = parts["v1"] ?? [];
      if (!timestamp || !firmas.length) return null;
      const datos = parsea(body);
      const data = objectOf(datos["data"]);
      const id = textOf(data["id"]);
      const requestId = request.headers.get("x-request-id") ?? "";
      const manifiesto = `id:${id};request-id:${requestId};ts:${timestamp};`;
      const esperado = await hmacHex(secret, manifiesto);
      if (!firmas.some((f) => mismaFirma(esperado, f))) return null;
      const reference = textOf(data["external_reference"]);
      const state = stateOf(textOf(data["status"]));
      if (!reference || !state) return null;
      return { referencia: reference, estado: state };
    },
  };
}

/** El secreto de la firma de MercadoPago: la parte alfanumerica de la llave, en minusculas. */
function secretMercadopago(llave: string): string {
  const guion = llave.indexOf("-");
  const part = guion >= 0 ? llave.slice(guion + 1) : llave;
  return part.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** Los adaptadores del plugin (uno por proveedor), segun la configuracion del consumidor. */
export function adaptersOf(cfg: PaymentsConfig): AdaptersPayments {
  const providers = cfg.proveedores ?? {};
  return {
    simulado: adapterSimulado(providers["simulado"] ?? {}),
    wompi: adapterWompi(providers["wompi"] ?? {}),
    stripe: adapterStripe(providers["stripe"] ?? {}),
    mercadopago: mercadopagoAdapter(providers["mercadopago"] ?? {}),
  };
}
/** @deprecated Renombrado a `adaptersOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const adaptadoresDe = adaptersOf;


/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `mercadopagoAdapter` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const adapterMercadopago = mercadopagoAdapter
/** @deprecated Renombrado a `adapterMercadopago` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const adaptadorMercadopago = adapterMercadopago;
;
