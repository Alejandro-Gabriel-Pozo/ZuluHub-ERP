import {
  importeATexto,
  importeCero,
  restar,
  sumar,
  type Importe,
} from "../../../primitivas/dinero/importe";
import { claseDeComprobante, type TipoDeComprobante } from "./comprobante-emitido";
import type { Ambiente } from "./comprobante-nuevo";
import type { EstadoDeComprobanteArca } from "./estados-de-comprobante";

/**
 * Lo ya acreditado de una factura (o nota de débito) por sus notas de crédito (decisiones D-11, D-12, D-15 y D-16 del
 * facturador): una cifra exacta y una etiqueta calculada. La factura original NO cambia de estado: la etiqueta se
 * deduce siempre de las notas, nunca se guarda. Una sola regla en un solo lugar: el detalle y el listado la llaman
 * con lo que leyeron y no vuelven a decidir qué nota cuenta.
 *
 * - Al EMITIR contra una factura hay tope (`excesoDeAcreditacion`, dueño 29/12/2026): autorizadas más en trámite no pasan el total. Lo ya guardado o traído de ARCA puede
 *   superarlo; entonces la etiqueta es `TOTAL`, sin aviso.
 * - Solo restan las notas de CRÉDITO. Una nota de débito que cita al comprobante no acredita nada.
 */

export const ETIQUETAS_DE_ACREDITACION = ["NINGUNA", "PARCIAL", "TOTAL"] as const;
export type EtiquetaDeAcreditacion = (typeof ETIQUETAS_DE_ACREDITACION)[number];

/**
 * Qué estado de una nota de crédito cuenta como acreditado. `Record` exhaustivo a propósito: un estado nuevo del
 * comprobante no compila hasta que alguien decida si cuenta (previene que una nota en un estado nuevo quede sin
 * contar, o contada, sin que nadie lo haya decidido).
 *
 *  - `AUTORIZADO` cuenta. Las pendientes cuentan (D-15, confirmada por el dueño): `PENDIENTE` y `EN_VALIDACION`
 *    («Validando») e `INCIERTO` («Confirmando»); si ARCA la rechaza (`RECHAZADO`) deja de contar.
 *  - `DESCARTADO` no cuenta: nunca existió para ARCA.
 *  - `CONFLICTO` («Número usado por otro sistema») cuenta mientras no se la descarte (D-30, dueño 28/10/2026): todavía
 *    puede emitirse, porque reintentar la devuelve a `PENDIENTE`.
 */
export const CUENTA_COMO_ACREDITADA: Readonly<Record<EstadoDeComprobanteArca, boolean>> = {
  PENDIENTE: true,
  EN_VALIDACION: true,
  AUTORIZADO: true,
  INCIERTO: true,
  CONFLICTO: true,
  RECHAZADO: false,
  DESCARTADO: false,
};

/**
 * Qué estado de una nota de crédito cuenta como acreditado FIRME: la pregunta de «¿ese comprobante sigue valiendo?»
 * (`vigenciaDeComprobantes`, D-F-1; decisión de diseño DD-2 de E1). Solo cuenta `AUTORIZADO`. Es una tabla aparte de
 * `CUENTA_COMO_ACREDITADA` a propósito: aquella cuenta también las notas pendientes para no MOSTRAR de menos (D-15), pero para decidir que
 * la factura dejó de valer, y que quien factura pueda emitir otra, una nota todavía sin autorizar no alcanza: si ARCA la rechazara, la
 * factura original seguiría valiendo y se habría emitido una segunda (doble facturación). `Record` exhaustivo, igual que la otra: un
 * estado nuevo del comprobante no compila hasta que alguien decida si cuenta. Chequeo: `acreditacion.test.ts` y
 * `facturacion-vigencia.test.ts` (una nota en vuelo no deja la factura no vigente).
 */
export const CUENTA_COMO_ACREDITADA_FIRME: Readonly<Record<EstadoDeComprobanteArca, boolean>> = {
  PENDIENTE: false,
  EN_VALIDACION: false,
  AUTORIZADO: true,
  INCIERTO: false,
  CONFLICTO: false,
  RECHAZADO: false,
  DESCARTADO: false,
};

/** Una nota que cita al comprobante, como la leen la consulta y el listado (o varias del mismo estado ya sumadas). */
export type NotaParaAcreditar = Readonly<{
  tipo: TipoDeComprobante;
  estado: EstadoDeComprobanteArca;
  total: Importe;
}>;

/** Cuál de las dos tablas decide qué estado de una nota de crédito cuenta (`CUENTA_COMO_ACREDITADA` o `CUENTA_COMO_ACREDITADA_FIRME`). */
export type CuentaDeAcreditacion = Readonly<Record<EstadoDeComprobanteArca, boolean>>;

/** Lo acreditado: la suma exacta de las notas de crédito que cuentan según `cuenta` (cero si ninguna). */
export function acreditadoPor(
  notas: readonly NotaParaAcreditar[],
  total: Importe,
  cuenta: CuentaDeAcreditacion,
): Importe {
  let acreditado = importeCero(total.moneda);
  for (const nota of notas) {
    if (claseDeComprobante(nota.tipo) === "NOTA_CREDITO" && cuenta[nota.estado]) {
      acreditado = sumar(acreditado, nota.total);
    }
  }
  return acreditado;
}

/**
 * `NINGUNA` si no se acreditó nada, `TOTAL` si lo acreditado iguala o supera el total de la factura, y `PARCIAL`
 * entre medio.
 */
export function etiquetaDeAcreditacion(
  total: Importe,
  acreditado: Importe,
): EtiquetaDeAcreditacion {
  if (acreditado.unidades <= 0n) return "NINGUNA";
  return restar(total, acreditado).unidades <= 0n ? "TOTAL" : "PARCIAL";
}

export type Acreditacion = Readonly<{ acreditado: Importe; etiqueta: EtiquetaDeAcreditacion }>;

/**
 * Lo acreditado y su etiqueta para un comprobante de ese `tipo` y `total`, dadas las notas que lo citan. Una nota de
 * crédito en sí no se acredita (no admite notas encima: `ASOCIADO_NO_ASOCIABLE`): devuelve `null`.
 */
export function acreditacionDe(
  tipo: TipoDeComprobante,
  total: Importe,
  notas: readonly NotaParaAcreditar[],
  cuenta: CuentaDeAcreditacion,
): Acreditacion | null {
  if (claseDeComprobante(tipo) === "NOTA_CREDITO") return null;
  const acreditado = acreditadoPor(notas, total, cuenta);
  return { acreditado, etiqueta: etiquetaDeAcreditacion(total, acreditado) };
}

export const MOTIVOS_DE_NO_VIGENCIA = [
  "DESCARTADO",
  "RECHAZADO",
  "ACREDITADO_TOTAL",
  "DE_OTRO_AMBIENTE",
] as const;
export type MotivoDeNoVigencia = (typeof MOTIVOS_DE_NO_VIGENCIA)[number];

/**
 * Por qué un comprobante dejó de valer, o `null` si sigue vigente (D-F-1): `DESCARTADO` y `RECHAZADO` salen del estado; un comprobante
 * `AUTORIZADO` deja de valer si lo acreditan por completo notas de crédito AUTORIZADAS (`CUENTA_COMO_ACREDITADA_FIRME`, DD-2). Los
 * demás estados (`PENDIENTE`, `EN_VALIDACION`, `INCIERTO` y `CONFLICTO`) son vigentes: están en camino a ARCA y no se factura dos veces.
 * Una nota PARCIAL no lo deja de valer (decisión 175). Una nota de crédito no se acredita (`acreditacionDe` da `null`): vigente.
 * `DE_OTRO_AMBIENTE` (VFCP-1): un comprobante emitido en un ambiente que su punto de venta ya dejó (pruebas de ARCA, sin valor fiscal, con el
 * punto de venta hoy en producción) no vale: no hace «facturado» a un documento. De producción no se vuelve
 * (`punto_de_venta_ambiente_no_vuelve`, que además exige que no haya comprobantes de producción), así que un comprobante de producción nunca
 * queda de otro ambiente. Previene: un documento de pruebas «facturado» para siempre, sin factura real. Chequeo: `acreditacion.test.ts` y
 * `test/integracion/ventas-facturar-ambiente.test.ts`.
 */
export function motivoDeNoVigencia(
  comprobante: Readonly<{
    tipo: TipoDeComprobante;
    estado: EstadoDeComprobanteArca;
    total: Importe;
    /** El ambiente en el que se emitió y el que tiene HOY su punto de venta. */
    ambiente: Ambiente;
    ambienteDelPuntoDeVenta: Ambiente;
  }>,
  notas: readonly NotaParaAcreditar[],
): MotivoDeNoVigencia | null {
  if (comprobante.estado === "DESCARTADO") return "DESCARTADO";
  if (comprobante.estado === "RECHAZADO") return "RECHAZADO";
  if (comprobante.ambiente !== comprobante.ambienteDelPuntoDeVenta) return "DE_OTRO_AMBIENTE";
  const acreditacion = acreditacionDe(
    comprobante.tipo,
    comprobante.total,
    notas,
    CUENTA_COMO_ACREDITADA_FIRME,
  );
  return acreditacion?.etiqueta === "TOTAL" ? "ACREDITADO_TOTAL" : null;
}

/**
 * C2 (dueño, 17/12/2026): lo que Caja necesita saber de las facturas de un documento de origen para decidir si se puede devolver dinero: si el documento está FACTURADO y cuánto tienen acreditado
 * en firme (notas de crédito AUTORIZADAS, `CUENTA_COMO_ACREDITADA_FIRME`). Una factura cuenta como facturada salvo que haya dejado de existir para ARCA (`DESCARTADO`, `RECHAZADO`) o sea de
 * otro ambiente (`motivoDeNoVigencia`: una sola regla en un solo lugar); una factura ya acreditada por completo SIGUE siendo facturada (su plata se devuelve con sus notas). Una nota
 * pendiente (`PENDIENTE`, `EN_VALIDACION`, `INCIERTO`, `CONFLICTO`) NO alcanza: si ARCA la rechazara, la plata ya habría salido sin respaldo. Solo la moneda del total de cada factura.
 */
export type FacturacionDeUnDocumento = Readonly<{ facturado: boolean; acreditadoFirme: Importe }>;

export function facturacionDeFacturas(
  facturas: readonly Readonly<{
    tipo: TipoDeComprobante;
    estado: EstadoDeComprobanteArca;
    total: Importe;
    ambiente: Ambiente;
    ambienteDelPuntoDeVenta: Ambiente;
    notas: readonly NotaParaAcreditar[];
  }>[],
  moneda: Importe["moneda"],
): FacturacionDeUnDocumento {
  let facturado = false;
  let acreditadoFirme = importeCero(moneda);
  for (const f of facturas) {
    const motivo = motivoDeNoVigencia(f, f.notas);
    if (motivo === "DESCARTADO" || motivo === "RECHAZADO" || motivo === "DE_OTRO_AMBIENTE")
      continue;
    facturado = true;
    acreditadoFirme = sumar(
      acreditadoFirme,
      acreditadoPor(f.notas, f.total, CUENTA_COMO_ACREDITADA_FIRME),
    );
  }
  return { facturado, acreditadoFirme };
}

/** Los importes por los que se acredita un comprobante: el total y cada alícuota (sin alícuotas en la letra C). */
export type ImportesAAcreditar = Readonly<{
  total: Importe;
  alicuotas: readonly Readonly<{ alicuota: string; total: Importe }>[];
}>;

/** Una nota que cita al comprobante, con su desglose por alícuota. */
export type NotaConDesglose = NotaParaAcreditar & ImportesAAcreditar;

/**
 * Lo que falta acreditar, por el total y por alícuota: lo facturado menos las notas de CRÉDITO que cuentan según `cuenta`, sin negativos. Sobre una
 * factura cuentan las autorizadas y las en trámite (dueño, 29/12/2026); sobre una nota de débito, solo las autorizadas. Es una propuesta: se puede
 * cambiar (el tope lo impone `excesoDeAcreditacion`). `null` cuando no hay nada distinto que proponer (sin notas que cuenten, o sin resto).
 */
export function faltaAcreditar(
  comprobante: ImportesAAcreditar,
  notas: readonly NotaConDesglose[],
  cuenta: CuentaDeAcreditacion,
): ImportesAAcreditar | null {
  const cero = importeCero(comprobante.total.moneda);
  const cuentan = notas.filter(
    (n) => claseDeComprobante(n.tipo) === "NOTA_CREDITO" && cuenta[n.estado],
  );
  const menos = (facturado: Importe, acreditados: readonly Importe[]): Importe => {
    const resto = acreditados.reduce((queda, a) => restar(queda, a), facturado);
    return resto.unidades < 0n ? cero : resto;
  };
  const total = menos(
    comprobante.total,
    cuentan.map((n) => n.total),
  );
  if (cuentan.length === 0 || total.unidades === 0n) return null;
  return {
    total,
    alicuotas: comprobante.alicuotas.map((a) => ({
      alicuota: a.alicuota,
      total: menos(
        a.total,
        cuentan.flatMap((n) =>
          n.alicuotas.filter((x) => x.alicuota === a.alicuota).map((x) => x.total),
        ),
      ),
    })),
  };
}

/**
 * Por qué no entra una nota de crédito (textos decimales): `enTramite` es lo que todavía no autorizó ARCA, o `null` si no hay nada; `falta`, lo que
 * queda por acreditar contando lo autorizado y lo en trámite.
 */
export type NotaQueSupera = Readonly<{
  codigo: "NOTA_SUPERA_LO_FACTURADO";
  enTramite: string | null;
  falta: string;
}>;

/**
 * El tope de las notas de crédito (dueño, 29/12/2026): las autorizadas y las en trámite (`CUENTA_COMO_ACREDITADA`), más la `nueva`, no pasan el total de
 * la factura (sobre una nota de débito no hay tope: nadie lo pidió). Una rechazada o descartada libera su importe sola porque se calcula al leer. No cambia qué habilita devolver plata (solo las firmes).
 */
export function excesoDeAcreditacion(
  facturado: Importe,
  notas: readonly NotaParaAcreditar[],
  nueva: Importe,
): NotaQueSupera | null {
  const contadas = acreditadoPor(notas, facturado, CUENTA_COMO_ACREDITADA);
  if (sumar(contadas, nueva).unidades <= facturado.unidades) return null;
  const firmes = acreditadoPor(notas, facturado, CUENTA_COMO_ACREDITADA_FIRME);
  const enTramite = restar(contadas, firmes);
  return {
    codigo: "NOTA_SUPERA_LO_FACTURADO",
    enTramite: enTramite.unidades === 0n ? null : importeATexto(enTramite),
    falta: importeATexto(
      contadas.unidades < facturado.unidades
        ? restar(facturado, contadas)
        : importeCero(facturado.moneda),
    ),
  };
}

/**
 * Lo en trámite cuando entre autorizadas y en trámite ya no queda nada por acreditar de una factura (dueño, 29/12/2026: no se pide otra, se dice
 * que está en trámite); `null` si queda resto, no hay nada en trámite o no es una factura. Texto decimal.
 */
export function enTramiteQueCubre(
  tipo: TipoDeComprobante,
  facturado: Importe,
  notas: readonly NotaParaAcreditar[],
): string | null {
  if (claseDeComprobante(tipo) !== "FACTURA") return null;
  const contadas = acreditadoPor(notas, facturado, CUENTA_COMO_ACREDITADA);
  if (contadas.unidades < facturado.unidades) return null;
  const firmes = acreditadoPor(notas, facturado, CUENTA_COMO_ACREDITADA_FIRME);
  const enTramite = restar(contadas, firmes);
  return enTramite.unidades === 0n ? null : importeATexto(enTramite);
}
