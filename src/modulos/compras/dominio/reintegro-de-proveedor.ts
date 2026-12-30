import { uuidV5DeLista } from "../../../primitivas/identificadores/uuid-determinista";
import { CLASE_DEL_AJUSTE_DE_SALDO, ORIGEN_DEL_AJUSTE_DE_SALDO } from "./ajuste-de-saldo";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { CLASE_DE_LA_NOTA_DE_CREDITO, ORIGEN_DE_LA_NOTA } from "./cargo-de-factura";
import { leerImporte, textoDeImporte } from "./decimal";
import { huellaDeComando } from "./huella";
import { esUuid } from "./identificadores";
import { CLASE_DEL_CREDITO_A_FAVOR, ORIGEN_DEL_PAGO_A_CUENTA } from "./pago-a-cuenta";
import {
  leerPagoConMedios,
  leerSalidaDeCaja,
  type ErrorDeLosMedios,
  type ErrorDePago,
  type ErrorDeSalidaDeCaja,
  type LineaDePago,
  type SalidaDeCaja,
} from "./pago";
import { motivoDeAnulacionDesdeTexto } from "./registrar-compra";

/**
 * EL REINTEGRO DE UN PROVEEDOR (Compras CP-4a; decisiones del dueño del 04/12/2026): el proveedor DEVUELVE plata y un saldo a favor suyo baja. Cómo queda en el libro de saldos: UN asiento `REINTEGRO_DE_PROVEEDOR` (+, origen
 * `compras.reintegro`, el id del reintegro) por el total, imputado contra cada crédito elegido (el crédito resta, el reintegro suma: lo que se le debe al proveedor vuelve a subir lo que él devolvió). Todo o nada. Puro: sin reloj ni
 * azar, todo en centavos enteros (`bigint`), nunca `number`.
 *
 * Qué crédito se puede reintegrar es UNA sola regla, `esCreditoReintegrable` (lista cerrada; lo que no figura, no): el anticipo y el excedente de un pago (`CREDITO_A_FAVOR` de un pago a cuenta), lo que sobra de una nota de
 * crédito (`NOTA_DE_CREDITO_DE_COMPRA`) y el saldo a favor de un ajuste manual (`AJUSTE_DE_SALDO` «Debemos menos»; dueño 29/12/2026, DEC-COM-279). NO lo son: lo que viene de una retención (`RETENCION_PRACTICADA`: no es plata que
 * devuelva el proveedor; decidido por el dueño el 04/12/2026) ni lo que no tiene saldo abierto (eso lo dice el libro). Que un ajuste sea a favor (importe negativo) lo comprueba quien lo lee del libro.
 *
 * El efectivo entra a una caja abierta (CP-4b): con una línea en efectivo el pedido trae la caja y el motivo del movimiento (la misma lectura que la salida de caja de un pago: `leerSalidaDeCaja`, una sola regla); sin efectivo no
 * puede traerlos. La plata que entra a la caja es SOLO la de la línea en efectivo (`importeEnEfectivo`), no el total.
 */
export const ORIGEN_DEL_REINTEGRO = "compras.reintegro";
export const CLASE_DEL_REINTEGRO = "REINTEGRO_DE_PROVEEDOR";
export const ORDEN_DEL_REINTEGRO = 1;
/** El texto del espejo: un código, no un texto que vea el cliente (el motivo de la anulación queda en el reintegro). */
export const DETALLE_DE_LA_ANULACION_DEL_REINTEGRO = "ANULACION-DE-REINTEGRO";

/** Cuántos créditos admite un solo reintegro (el libro admite hasta 1000 imputaciones por operación; acá, mucho menos). */
export const MAXIMO_DE_CREDITOS_POR_REINTEGRO = 20;

/** El tope de un asiento del libro en centavos (999.999.999,99): un reintegro no lo pasa (la base lo exige igual). */
const TOPE_DEL_IMPORTE_DEL_LIBRO = 99_999_999_999n;

// Los espacios de nombres son fijos: cambiar uno reescribiría la identidad de lo ya asentado.
const ESPACIO_DEL_ASIENTO_DEL_REINTEGRO = "3b7c5cf0-2b26-4c8a-a376-c033796f5170";
const ESPACIO_DE_LA_IMPUTACION_DEL_REINTEGRO = "c69ee0b2-97f9-4764-a386-06670f498b68";
const ESPACIO_DEL_ESPEJO_DEL_REINTEGRO = "ab7fee53-24c1-484d-bcad-30dc67c2cab8";

/** La clave del libro del asiento de un reintegro: derivada del reintegro, así que reintentar repite la misma y el libro devuelve lo hecho. */
export const claveDelAsientoDelReintegro = (reintegroId: string): string =>
  uuidV5DeLista(ESPACIO_DEL_ASIENTO_DEL_REINTEGRO, [reintegroId]);
/** La clave de la imputación del crédito número `numero` (1, 2, 3… en el orden del pedido) contra el asiento del reintegro. */
export const claveDeLaImputacionDelReintegro = (reintegroId: string, numero: number): string =>
  uuidV5DeLista(ESPACIO_DE_LA_IMPUTACION_DEL_REINTEGRO, [reintegroId, String(numero)]);
/** La clave del espejo del asiento de un reintegro. */
export const claveDelEspejoDelReintegro = (reintegroId: string): string =>
  uuidV5DeLista(ESPACIO_DEL_ESPEJO_DEL_REINTEGRO, [reintegroId]);

/** De dónde sale un crédito: un pago a cuenta (su anticipo o su excedente), una nota de crédito o un ajuste manual a favor. */
export const TIPOS_DE_CREDITO = ["PAGO_A_CUENTA", "NOTA_DE_CREDITO", "AJUSTE_DE_SALDO"] as const;
export type TipoDeCredito = (typeof TIPOS_DE_CREDITO)[number];

const ORIGEN_DEL_LIBRO_POR_TIPO: Readonly<Record<TipoDeCredito, string>> = {
  PAGO_A_CUENTA: ORIGEN_DEL_PAGO_A_CUENTA,
  NOTA_DE_CREDITO: ORIGEN_DE_LA_NOTA,
  AJUSTE_DE_SALDO: ORIGEN_DEL_AJUSTE_DE_SALDO,
};

/** El origen que el libro guarda para un tipo de crédito. */
export const origenDelLibroDelCredito = (tipo: TipoDeCredito): string =>
  ORIGEN_DEL_LIBRO_POR_TIPO[tipo];

/** El tipo de crédito de un origen del libro, o `null` si ese origen no es reintegrable (lista cerrada). */
export const tipoDeCreditoDelOrigen = (origenTipo: string): TipoDeCredito | null =>
  TIPOS_DE_CREDITO.find((t) => ORIGEN_DEL_LIBRO_POR_TIPO[t] === origenTipo) ?? null;

/**
 * UNA sola regla de qué crédito se puede reintegrar (lista cerrada: lo que no figura, no). La usan la lectura de lo reintegrable y el caso de uso, así que no pueden discrepar.
 * Un pago a cuenta solo reintegra su `CREDITO_A_FAVOR` (anticipo o excedente): su `PAGO_A_PROVEEDOR` ya pagó facturas y su `RETENCION_PRACTICADA` no es plata del proveedor. Una nota, solo su `NOTA_DE_CREDITO_DE_COMPRA`.
 */
export function esCreditoReintegrable(
  credito: Readonly<{ origenTipo: string; clase: string }>,
): boolean {
  if (credito.origenTipo === ORIGEN_DEL_PAGO_A_CUENTA) {
    return credito.clase === CLASE_DEL_CREDITO_A_FAVOR;
  }
  if (credito.origenTipo === ORIGEN_DE_LA_NOTA) {
    return credito.clase === CLASE_DE_LA_NOTA_DE_CREDITO;
  }
  if (credito.origenTipo === ORIGEN_DEL_AJUSTE_DE_SALDO) {
    return credito.clase === CLASE_DEL_AJUSTE_DE_SALDO;
  }
  return false;
}

export type CreditoPedido = Readonly<{
  tipo: TipoDeCredito;
  /** El pago a cuenta o la nota de crédito de donde sale el crédito. */
  id: string;
  /** Qué asiento de ese origen (en un pago a cuenta, 1 = el anticipo o lo pagado y 2 = el excedente). */
  orden: number;
  /** En centavos, mayor que cero. */
  importe: bigint;
}>;

export type ErrorDeReintegro =
  ErrorDePago | ErrorDeLosMedios | ErrorDeSalidaDeCaja | "MOTIVO_REQUERIDO" | "REINTEGRO_INVALIDO";

export type ReintegroPedido = Readonly<{
  /** `YYYY-MM-DD`, no futura. */
  fechaDeCobro: string;
  /** Los medios, ordenados como la lista de medios: la huella no depende del orden en que llegaron. */
  medios: readonly LineaDePago[];
  /** La caja abierta a la que entra la línea en efectivo y el motivo del movimiento de caja; `null` si no hay efectivo (y solo entonces). */
  ingresoDeCaja: SalidaDeCaja | null;
  /** Lo reintegrado en centavos: la suma de los medios y la de los créditos. */
  total: bigint;
  /** Los créditos que se reintegran, ordenados por tipo, id y orden. */
  creditos: readonly CreditoPedido[];
  motivo: string;
}>;

const comoObjeto = (valor: unknown): Record<string, unknown> =>
  typeof valor === "object" && valor !== null && !Array.isArray(valor)
    ? (valor as Record<string, unknown>)
    : {};

/** La identidad de un crédito del pedido y, a la vez, su lugar en el orden: tipo, id y orden (con ceros, hasta 1000), así el orden de los textos es el de tipo, id y número. */
const claveDelCredito = (c: CreditoPedido): string =>
  `${c.tipo}/${c.id}/${String(c.orden).padStart(4, "0")}`;

function leerCredito(valor: unknown): CreditoPedido | null {
  const c = comoObjeto(valor);
  const tipo = TIPOS_DE_CREDITO.find((t) => t === c["tipo"]);
  // Lo que no es del tipo esperado se reduce a un valor que la lista de permitidos rechaza abajo (texto vacío, 0, importe cero).
  const id = typeof c["id"] === "string" ? c["id"] : "";
  const orden = typeof c["orden"] === "number" ? c["orden"] : 0;
  const importe = typeof c["importe"] === "string" ? (leerImporte(c["importe"]) ?? 0n) : 0n;
  if (
    tipo === undefined ||
    !esUuid(id) ||
    !Number.isInteger(orden) ||
    orden < 1 ||
    orden > 1000 ||
    importe <= 0n
  ) {
    return null;
  }
  return { tipo, id: id.toLowerCase(), orden, importe };
}

/**
 * Lee el pedido de un reintegro con lista de permitidos: la fecha civil no futura, los medios (cada uno con su importe, sin efectivo, uno de cada tipo; su suma es lo reintegrado y cabe en un asiento), los créditos (de 1 a
 * `MAXIMO_DE_CREDITOS_POR_REINTEGRO`, sin repetir, cada uno con su importe positivo; su suma es EXACTAMENTE lo reintegrado) y el motivo (obligatorio, una línea). Todo lo demás se rechaza. La entrada no trae un solo
 * `medio` «por el total»: no hay total que lo diga.
 */
export function leerReintegro(
  valor: unknown,
  ahora: Date,
): Resultado<ReintegroPedido, ErrorDeReintegro> {
  const p = comoObjeto(valor);
  if (p["medios"] === undefined || p["medio"] !== undefined) return err("MEDIO_INVALIDO");
  const pago = leerPagoConMedios({ fechaDePago: p["fecha"], medios: p["medios"] }, ahora);
  if (!pago.ok) return pago;
  // Los medios que llegan ya traen su importe (`leerPagoConMedios` lo exige): su suma es lo reintegrado.
  const lineas = pago.valor.medios.map((m) => ({ medio: m.medio, importe: m.importe ?? "" }));
  const suma = lineas.reduce((acumulado, l) => acumulado + (leerImporte(l.importe) ?? 0n), 0n);
  if (suma > TOPE_DEL_IMPORTE_DEL_LIBRO) return err("MEDIO_INVALIDO");
  const hayEfectivo = lineas.some((l) => l.medio === "EFECTIVO");
  const ingresoDeCaja = leerSalidaDeCaja(p["ingresoDeCaja"], hayEfectivo ? "EFECTIVO" : "OTRO");
  if (!ingresoDeCaja.ok) return ingresoDeCaja;
  // Con efectivo la caja es obligatoria: sin ella la plata no tendría adónde entrar.
  if (hayEfectivo && ingresoDeCaja.valor === null) return err("SALIDA_DE_CAJA_INVALIDA");
  const crudos = p["creditos"];
  // Sin créditos, o con más que el máximo, no hay pedido (cero créditos tampoco suma lo reintegrado: lo rechaza la suma de abajo).
  if (!Array.isArray(crudos) || crudos.length > MAXIMO_DE_CREDITOS_POR_REINTEGRO) {
    return err("REINTEGRO_INVALIDO");
  }
  // Un mapa por identidad del crédito: repetir uno achica el mapa, y las claves ordenadas dan el orden del pedido.
  const porClave = new Map<string, CreditoPedido>();
  for (const crudo of crudos as readonly unknown[]) {
    const credito = leerCredito(crudo);
    if (credito === null) return err("REINTEGRO_INVALIDO");
    porClave.set(claveDelCredito(credito), credito);
  }
  if (porClave.size !== crudos.length) return err("REINTEGRO_INVALIDO");
  // El orden por defecto compara el texto de cada par: la clave va primero y es lo único que decide (no se repite).
  const creditos = [...porClave].sort().map(([, credito]) => credito);
  if (creditos.reduce((a, c) => a + c.importe, 0n) !== suma) return err("REINTEGRO_INVALIDO");
  const motivo = motivoDeAnulacionDesdeTexto(p["motivo"]);
  if (!motivo.ok) return motivo;
  return ok({
    fechaDeCobro: pago.valor.fechaDePago,
    medios: lineas,
    ingresoDeCaja: ingresoDeCaja.valor,
    total: suma,
    creditos,
    motivo: motivo.valor,
  });
}

/**
 * La huella del pedido de un reintegro: el proveedor, la fecha, el total, el motivo, cada medio con su importe y cada crédito con el suyo (el orden en que llegaron no cambia la huella). Con la clave decide si un reintento es
 * el mismo pedido o una clave reutilizada. Nada de la hora ni de quién lo pide entra: un reintento daría otra huella.
 */
export function huellaDelReintegro(proveedorId: string, pedido: ReintegroPedido): string {
  return huellaDeComando(
    "registrar_reintegro_de_proveedor",
    [
      proveedorId,
      pedido.fechaDeCobro,
      textoDeImporte(pedido.total),
      pedido.motivo,
      // La caja entra a la huella solo con efectivo: un reintegro sin efectivo conserva la huella que ya tiene guardada.
      ...(pedido.ingresoDeCaja === null
        ? []
        : [pedido.ingresoDeCaja.cajaId, pedido.ingresoDeCaja.motivo]),
    ],
    [
      ...pedido.medios.map((m) => ["medio", m.medio, m.importe]),
      ...pedido.creditos.map((c) => ["credito", c.tipo, c.id, c.orden, textoDeImporte(c.importe)]),
    ],
  );
}

/** Lo que entra a la caja: SOLO la línea en efectivo, en centavos (`0n` sin efectivo). */
export const importeEnEfectivo = (pedido: Pick<ReintegroPedido, "medios">): bigint =>
  pedido.medios.reduce(
    (a, m) => (m.medio === "EFECTIVO" ? a + (leerImporte(m.importe) ?? 0n) : a),
    0n,
  );

/** La huella del pedido de anular un reintegro: cuál y con qué motivo. */
export function huellaDeAnularReintegro(reintegroId: string, motivo: string): string {
  return huellaDeComando("anular_reintegro_de_proveedor", [reintegroId, motivo], []);
}
