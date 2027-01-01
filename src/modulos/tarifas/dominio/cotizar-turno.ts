import {
  importeATexto,
  importeCero,
  importeDesdeTexto,
  sumar,
} from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import {
  multiplicarPorPersonas,
  type PasoDeRedondeo,
} from "../../../primitivas/dinero/variacion-de-tarifa";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { fechaCivilDesdeTexto, type FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import { personasValidas, type PeriodoVigente, type RolDeConcepto } from "./cotizar";
import { precioDeLaUnidad, type OrigenDelPrecio, type ReglaAplicable } from "./precio-con-regla";

/**
 * Cotizar UN turno o salida (pieza 3 de Turnos; DEC-RES-191): mismas temporadas, reglas y feriados que la noche, sin escribir nada. Puro. La fecha es la civil de Argentina en la que EMPIEZA el
 * turno (la convierte quien llama). Nunca inventa un precio (D-13): si algo falta, dice por qué.
 *  - Cada concepto se cobra `POR_TURNO` (un total) o `POR_PERSONA` (precio × personas). Se piden todos; el incluido figura en cero. Sin ningún BASE: `SIN_CONCEPTO_BASE`.
 *  - SUPUESTOS (DEC-RES-192, hoja del dueño): el precio depende del concepto, no del profesional ni del recurso; sin precio distinto por hora del día.
 * Chequeo: `cotizar-turno.test.ts` (grupo de mutación DINERO_EXACTO).
 */
export type CobroDeTurno = "POR_TURNO" | "POR_PERSONA";
export type ClaveDeTurno = "TURNO" | "PERSONA";
const CLAVE_DEL_COBRO: Readonly<Record<CobroDeTurno, ClaveDeTurno>> = {
  POR_TURNO: "TURNO",
  POR_PERSONA: "PERSONA",
};

export type ConceptoDeTurno = Readonly<{
  productoId: string;
  rol: RolDeConcepto;
  cobro: CobroDeTurno;
  incluido: boolean;
}>;

export type ValorDeTurno = Readonly<{
  id: string;
  periodoId: string;
  productoId: string;
  clave: ClaveDeTurno;
  /** Texto decimal con dos decimales. */
  importe: string;
}>;

export type TarifaDeTurno = Readonly<{
  pausada: boolean;
  redondeo: PasoDeRedondeo;
  periodos: readonly PeriodoVigente[];
  conceptos: readonly ConceptoDeTurno[];
  valores: readonly ValorDeTurno[];
  reglas: readonly ReglaAplicable[];
}>;

export type PedidoDeTurno = Readonly<{
  /** `AAAA-MM-DD`. */
  fecha: string;
  personas: number;
  /** Las fechas de los feriados vigentes de la sucursal. */
  feriados: readonly string[];
}>;

export type RenglonDeTurno = Readonly<{
  fecha: FechaCivil;
  productoId: string;
  clave: ClaveDeTurno | "INCLUIDO";
  /** 1 en lo que es por turno; las personas en lo que es por persona. */
  cantidad: number;
  importeUnitario: string;
  importe: string;
  periodoId: string;
  /** `null` en lo incluido. */
  valorId: string | null;
  reglaId: string | null;
  origen: OrigenDelPrecio;
}>;

export type ErrorDeCotizarTurno =
  | "TARIFA_PAUSADA"
  | "FECHA_INVALIDA"
  | "PERSONAS_INVALIDAS"
  | "SIN_PERIODO"
  | "SIN_CONCEPTO_BASE"
  | "SIN_VALOR"
  | "REGLA_NEGATIVA";

export type CotizacionDeTurno = Readonly<{ renglones: readonly RenglonDeTurno[]; total: string }>;

/** El renglón de un concepto, o por qué no hay precio. */
function renglonDe(
  concepto: ConceptoDeTurno,
  tarifa: TarifaDeTurno,
  pedido: PedidoDeTurno,
  fecha: FechaCivil,
  periodoId: string,
): Resultado<RenglonDeTurno, "SIN_VALOR" | "REGLA_NEGATIVA"> {
  const cantidad = concepto.cobro === "POR_PERSONA" ? pedido.personas : 1;
  const comun = { fecha, productoId: concepto.productoId, cantidad, periodoId };
  if (concepto.incluido) {
    const cero = importeATexto(importeCero(ARS));
    return ok({
      ...comun,
      clave: "INCLUIDO",
      importeUnitario: cero,
      importe: cero,
      valorId: null,
      reglaId: null,
      origen: "BASE",
    });
  }
  const clave = CLAVE_DEL_COBRO[concepto.cobro];
  const valor = tarifa.valores.find(
    (v) => v.periodoId === periodoId && v.productoId === concepto.productoId && v.clave === clave,
  );
  if (valor === undefined) return err("SIN_VALOR");
  const precio = precioDeLaUnidad(
    tarifa.reglas,
    { ...valor, categoriaId: null, adultos: null, armadoId: null },
    fecha,
    pedido.feriados.includes(fecha),
    tarifa.redondeo,
  );
  if (precio === null) return err("REGLA_NEGATIVA");
  const total = multiplicarPorPersonas(precio.unitario, cantidad);
  // `cantidad` ya pasó `personasValidas`: un error acá es un estado imposible y no se cotiza con él.
  // Stryker disable next-line all: inalcanzable (1 o las personas ya validadas).
  if (!total.ok) throw new Error("cantidad de personas fuera de rango");
  return ok({
    ...comun,
    clave,
    importeUnitario: importeATexto(precio.unitario),
    importe: importeATexto(total.valor),
    valorId: valor.id,
    reglaId: precio.regla === null ? null : precio.regla.id,
    origen: precio.regla === null ? "BASE" : precio.regla.cuando,
  });
}

export function cotizarTurno(
  tarifa: TarifaDeTurno,
  pedido: PedidoDeTurno,
): Resultado<CotizacionDeTurno, ErrorDeCotizarTurno> {
  if (tarifa.pausada) return err("TARIFA_PAUSADA");
  if (!personasValidas(pedido.personas, 0)) return err("PERSONAS_INVALIDAS");
  const leida = fechaCivilDesdeTexto(pedido.fecha);
  if (!leida.ok) return err("FECHA_INVALIDA");
  const fecha = leida.valor;
  const periodo = tarifa.periodos.find((p) => p.desde <= fecha && fecha < p.hasta);
  if (periodo === undefined) return err("SIN_PERIODO");
  if (!tarifa.conceptos.some((c) => c.rol === "BASE")) return err("SIN_CONCEPTO_BASE");
  const renglones: RenglonDeTurno[] = [];
  for (const concepto of [...tarifa.conceptos].sort((a, b) =>
    a.productoId.localeCompare(b.productoId),
  )) {
    const renglon = renglonDe(concepto, tarifa, pedido, fecha, periodo.id);
    if (!renglon.ok) return renglon;
    renglones.push(renglon.valor);
  }
  const total = renglones.reduce(
    (suma, r) => sumar(suma, importeDesdeTexto(ARS, r.importe)),
    importeCero(ARS),
  );
  return ok({ renglones, total: importeATexto(total) });
}
