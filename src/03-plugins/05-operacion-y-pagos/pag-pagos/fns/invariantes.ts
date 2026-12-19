/**
 * invariantes.ts — los CASOS BASE de inconsistencia del plugin de pagos (el catálogo de invariantes de DER).
 *
 * Cada función mira UN caso sobre las filas que le dan y devuelve las VIOLACIONES: el detector NO repara,
 * solo observa y reporta. Las filas las trae el inspector (`agents/scripts/auditoria/invariantes.ts`), que las lee de la
 * base de datos de la app; aquí no hay SQL ni escritura (nunca se toca un saldo, una numeración ni un historial).
 *
 * - `pago-en-mapa`: todo estado de `pag_intentos` es del catálogo Y tiene su par en `MAPA_ESTADO_PAGO` (sin estado huérfano).
 * - `pago-transicion-legal`: todo `(estadoAnterior, estado)` de `pag_eventos` está en la tabla canónica `TRANSICIONES_PAGO`.
 * - `pago-aprobado-con-fecha`: `aprobado` ⇒ `fh_pago` y `txn_id`; `pendiente`/`en_verificacion` ⇒ `fh_pago` nulo.
 * - `pago-aprobado-sin-pedido`: `aprobado` ⇒ referencia a un tiquete que existe.
 * - `pago-abierto-obsoleto`: intento abierto (`pendiente`/`en_verificacion`) con más de 72 h sin moverse.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/pagos.md
 */
import type { ViolacionInvariante } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { EventoPago, IntentoPago } from "../schemas.ts";
import { ESTADOS_PAGO, HORAS_VIGENCIA_PAGO, MAPA_ESTADO_PAGO, TRANSICIONES_PAGO } from "../schemas.ts";

/** El caso: el estado del pago es del catálogo y tiene su par en el mapa canónico. */
const CASO_EN_MAPA = "pago-en-mapa";

/** El caso: la transición de estado del pago está en la tabla canónica. */
const CASO_TRANSICION = "pago-transicion-legal";

/** El caso: el pago aprobado tiene su fecha y su transacción; el abierto no tiene fecha. */
const CASO_FECHA = "pago-aprobado-con-fecha";

/** El caso: el pago aprobado referencia un tiquete que existe. */
const CASO_PEDIDO = "pago-aprobado-sin-pedido";

/** El caso: el intento abierto no lleva más de 72 h sin moverse. */
const CASO_OBSOLETO = "pago-abierto-obsoleto";

/** Los estados del catálogo (el conjunto con el que se valida un estado). */
const ESTADOS_CATALOGO: ReadonlySet<string> = new Set<string>(ESTADOS_PAGO);

/** Los estados que el mapa canónico conoce (los valores de `MAPA_ESTADO_PAGO`). */
const ESTADOS_CON_PAREJA: ReadonlySet<string> = new Set<string>(Object.values(MAPA_ESTADO_PAGO));

/** Los estados en los que un intento está ABIERTO (aún se puede verificar o rechazar). */
const ESTADOS_ABIERTOS: ReadonlySet<string> = new Set<string>(["pendiente", "en_verificacion"]);

/** Una hora en milisegundos (la vigencia del intento se cuenta en horas). */
const MS_HORA = 3_600_000;

/**
 * `pago-en-mapa`: todo `pag_intentos.estado` es del catálogo Y existe su par en `MAPA_ESTADO_PAGO` (sin estado huérfano).
 *
 * @param intentos Las filas de `pag_intentos`.
 * @returns Las violaciones encontradas (vacío si el estado está sano).
 */
export function pagoEnMapa(intentos: IntentoPago[]): ViolacionInvariante[] {
  const salida: ViolacionInvariante[] = [];
  for (const intento of intentos) {
    const estado = intento.estado;
    if (!ESTADOS_CATALOGO.has(estado)) {
      salida.push({ caso: CASO_EN_MAPA, objeto: intento.ipago, detalle: `estado '${estado}' fuera del catálogo de estados` });
      continue;
    }
    if (!ESTADOS_CON_PAREJA.has(estado)) {
      salida.push({ caso: CASO_EN_MAPA, objeto: intento.ipago, detalle: `estado '${estado}' sin par en el mapa canónico` });
    }
  }
  return salida;
}

/**
 * `pago-transicion-legal`: para cada `pag_eventos`, `(estadoAnterior, estado)` ∈ `TRANSICIONES_PAGO`.
 *
 * @param eventos Las filas de `pag_eventos` (el alta no cuenta: no tiene estado anterior).
 * @returns Las violaciones encontradas (vacío si el historial está sano).
 */
export function pagoTransicionLegal(eventos: EventoPago[]): ViolacionInvariante[] {
  const salida: ViolacionInvariante[] = [];
  for (const evento of eventos) {
    const anterior = evento.estadoAnterior;
    const estado = evento.estado;
    if (!anterior || !estado) continue;
    const permitidas = TRANSICIONES_PAGO[anterior] ?? [];
    if (!permitidas.includes(estado)) {
      salida.push({ caso: CASO_TRANSICION, objeto: `${evento.ipago}#${evento.id}`, detalle: `transición '${anterior}' → '${estado}' no permitida` });
    }
  }
  return salida;
}

/**
 * `pago-aprobado-con-fecha`: `estado='aprobado'` ⇒ `fh_pago`/`txn_id` no nulos; `estado ∈ (pendiente, en_verificacion)` ⇒ `fh_pago` nulo.
 *
 * La acción segura es REPORTAR Y MARCAR: el campo derivado `fh_pago` se puede limpiar (nunca un saldo ni un historial).
 *
 * @param intentos Las filas de `pag_intentos`.
 * @returns Las violaciones encontradas (vacío si las fechas están sanas).
 */
export function pagoAprobadoConFecha(intentos: IntentoPago[]): ViolacionInvariante[] {
  const salida: ViolacionInvariante[] = [];
  for (const intento of intentos) {
    const estado = intento.estado;
    if (estado === "aprobado") {
      if (!intento.fh_pago) {
        salida.push({ caso: CASO_FECHA, objeto: intento.ipago, detalle: "pago aprobado sin fecha de pago (fh_pago)" });
      }
      if (!intento.txn_id) {
        salida.push({ caso: CASO_FECHA, objeto: intento.ipago, detalle: "pago aprobado sin id de transacción (txn_id)" });
      }
      continue;
    }
    if (ESTADOS_ABIERTOS.has(estado) && intento.fh_pago) {
      salida.push({ caso: CASO_FECHA, objeto: intento.ipago, detalle: `intento '${estado}' con fecha de pago (fh_pago) que no debe tener` });
    }
  }
  return salida;
}

/**
 * `pago-aprobado-sin-pedido`: `pag_intentos.estado='aprobado'` ⇒ referencia a un tiquete que EXISTE.
 *
 * La entidad dueña es la que declara la app; en DER, el tiquete transversal (`ops_tks`). Si la app no usa
 * tiquetes, el caso no es evaluable (y no se reporta nada).
 *
 * @param intentos Las filas de `pag_intentos`.
 * @param tiquetes Los ids de los tiquetes que existen (de `ops_tks`).
 * @returns Las violaciones encontradas (vacío si los pagos están anclados).
 */
export function pagoAprobadoSinPedido(intentos: IntentoPago[], tiquetes: { id: string }[]): ViolacionInvariante[] {
  const salida: ViolacionInvariante[] = [];
  const existentes = new Set(tiquetes.map((tiquete) => tiquete.id));
  for (const intento of intentos) {
    if (intento.estado !== "aprobado") continue;
    const tiquete = intento.itiquete;
    if (!tiquete) {
      salida.push({ caso: CASO_PEDIDO, objeto: intento.ipago, detalle: "pago aprobado sin tiquete (itiquete nulo)" });
      continue;
    }
    if (!existentes.has(tiquete)) {
      salida.push({ caso: CASO_PEDIDO, objeto: intento.ipago, detalle: `pago aprobado con tiquete inexistente '${tiquete}'` });
    }
  }
  return salida;
}

/**
 * `pago-abierto-obsoleto`: `pag_intentos` en `pendiente`/`en_verificacion` con más de 72 h sin moverse.
 *
 * @param intentos Las filas de `pag_intentos`.
 * @param ahoraMs El reloj (epoch en milisegundos): lo inyecta el que llama, para poder probar la ventana.
 * @returns Las violaciones encontradas (vacío si no hay intentos rezagados).
 */
export function pagoAbiertoObsoleto(intentos: IntentoPago[], ahoraMs: number): ViolacionInvariante[] {
  const salida: ViolacionInvariante[] = [];
  const limite = ahoraMs - HORAS_VIGENCIA_PAGO * MS_HORA;
  for (const intento of intentos) {
    if (!ESTADOS_ABIERTOS.has(intento.estado)) continue;
    const movido = intento.fhact ?? intento.fhcre;
    const ms = new Date(movido).getTime();
    if (Number.isNaN(ms) || ms >= limite) continue;
    salida.push({ caso: CASO_OBSOLETO, objeto: intento.ipago, detalle: `intento '${intento.estado}' sin movimiento desde ${movido} (más de ${HORAS_VIGENCIA_PAGO} h)` });
  }
  return salida;
}
