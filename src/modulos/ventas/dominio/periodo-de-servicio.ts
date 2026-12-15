import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { fechaCivilDesdeTexto, type FechaCivil } from "../../../primitivas/tiempo/fecha-civil";

/**
 * EL PERÍODO DE SERVICIO Y EL ENCUADRE DEL RENGLÓN (brief PR-FIS-servicios-con-periodo v1.1, §3.1, §3.3 y §3.10; PR-1 de Ventas).
 *
 * Ventas guarda en el renglón dos datos que NO interpreta: el período `desde`–`hasta` (fechas CIVILES de Argentina, tal como las trae quien
 * crea el renglón: nunca se convierte un instante) y el `encuadre` (qué se alquila: texto opaco con solo su FORMA; la lista cerrada de valores
 * vive en el dominio de quien lo decide, así que agregar un valor nuevo no toca Ventas). Van JUNTOS o NINGUNO. Un ticket nunca mezcla: todos sus
 * renglones traen el mismo encuadre con período, o ninguno trae (el ticket de siempre).
 * Previene: una estadía facturada como productos, o un ticket que mezcla alojamiento y consumos (que fiscal no puede declarar con un solo
 * período), y un encuadre inventado por el navegador. Chequeo: `periodo-de-servicio.test.ts` y `test/integracion/ventas-periodo-y-encuadre.test.ts`.
 * La base lo repite en `linea_periodo_ck` (0165); `test/integracion/ventas-periodo-y-encuadre.test.ts` falla si las dos reglas difieren.
 */

/** Solo la forma del encuadre: mayúsculas y guion bajo, de 1 a 20 (la misma de `unidad_de_venta`). La base la copia en `linea_periodo_ck`. */
export const FORMA_DEL_ENCUADRE = /^[A-Z_]{1,20}$/;

/** El rango de fechas que admite la base (`ticket_fecha_ck`, `linea_periodo_ck`): ni el año 0001 ni el 9999. */
export const PRIMER_DIA_DEL_PERIODO = "2000-01-01";
export const ULTIMO_DIA_DEL_PERIODO = "2200-12-31";

export type PeriodoDeServicio = Readonly<{ desde: FechaCivil; hasta: FechaCivil }>;

/** La marca que lleva un renglón: período y encuadre juntos. */
export type MarcaDeServicio = Readonly<{ periodo: PeriodoDeServicio; encuadre: string }>;

/** Lo que dice un renglón guardado o a guardar: sin marca (`null`) es un renglón de siempre. */
export type MarcaOpcional = MarcaDeServicio | null;

export type ErrorDePeriodo = "PERIODO_INVALIDO" | "ENCUADRE_INVALIDO";

/**
 * Valida lo que manda quien crea el renglón: fechas reales del calendario (30/02 no existe), dentro del rango, `desde <= hasta` (un día solo es
 * `desde = hasta`) y un encuadre con la forma permitida. Las fechas son texto `AAAA-MM-DD`: el orden de los textos es el orden de los días.
 */
export function marcaDeServicioDesdeTexto(
  entrada: Readonly<{ desde: string; hasta: string; encuadre: string }>,
): Resultado<MarcaDeServicio, ErrorDePeriodo> {
  if (!FORMA_DEL_ENCUADRE.test(entrada.encuadre)) return err("ENCUADRE_INVALIDO");
  const desde = fechaCivilDesdeTexto(entrada.desde);
  const hasta = fechaCivilDesdeTexto(entrada.hasta);
  if (!desde.ok || !hasta.ok) return err("PERIODO_INVALIDO");
  if (
    desde.valor < PRIMER_DIA_DEL_PERIODO ||
    hasta.valor > ULTIMO_DIA_DEL_PERIODO ||
    desde.valor > hasta.valor
  ) {
    return err("PERIODO_INVALIDO");
  }
  return ok({ periodo: { desde: desde.valor, hasta: hasta.valor }, encuadre: entrada.encuadre });
}

export type ErrorDeMezcla = "TICKET_MIXTO_CON_PERIODO";

/** Lo que importa de un renglón para saber si se mezcla: su marca (o ninguna). */
export type RenglonConMarca = Readonly<{ encuadre: string | null }>;

/**
 * ¿Entra este renglón (con o sin marca) a un ticket que ya tiene estos renglones vigentes? Solo si todos comparten el encuadre (o todos son de
 * siempre): con y sin período, o con encuadres distintos, es `TICKET_MIXTO_CON_PERIODO` (S4 y E6 del brief). Período y encuadre van juntos
 * (la base lo impone), así que el encuadre dice si el renglón tiene marca.
 */
export function exigirSinMezcla(
  vigentes: readonly RenglonConMarca[],
  nuevo: MarcaOpcional,
): Resultado<null, ErrorDeMezcla> {
  const delNuevo = nuevo === null ? null : nuevo.encuadre;
  return vigentes.every((r) => r.encuadre === delNuevo)
    ? ok(null)
    : err("TICKET_MIXTO_CON_PERIODO");
}

/** Un renglón del ticket a facturar, con lo que hace falta para decidir su período. */
export type RenglonConPeriodo = Readonly<{
  periodo: PeriodoDeServicio | null;
  encuadre: string | null;
}>;

/** El período de la factura: el menor `desde`, el mayor `hasta` y el encuadre único de todos los renglones. */
export type PeriodoDeLaFactura = Readonly<{
  desde: FechaCivil;
  hasta: FechaCivil;
  encuadre: string;
}>;

/**
 * El período de la factura de un ticket (S1 del brief): si NINGÚN renglón trae período, `null` (la factura de siempre); si TODOS lo traen con
 * el mismo encuadre, `desde` es el menor y `hasta` el mayor (una estadía partida por un cambio de habitación cubre todo el rango); cualquier
 * otra combinación (con y sin período, o encuadres distintos) es `TICKET_MIXTO_CON_PERIODO`: no se emite y jamás cae a «productos» por las dudas.
 * Función pura: sin reloj ni base. Los renglones de un ticket sin renglones no tienen período.
 */
export function periodoDeLaFactura(
  renglones: readonly RenglonConPeriodo[],
): Resultado<PeriodoDeLaFactura | null, ErrorDeMezcla> {
  const con = renglones.filter((r) => r.periodo !== null || r.encuadre !== null);
  if (con.length === 0) return ok(null);
  let desde: FechaCivil | null = null;
  let hasta: FechaCivil | null = null;
  const encuadre = con[0]?.encuadre ?? null;
  for (const r of renglones) {
    // Con y sin período, o con encuadres distintos: la base no deja período sin encuadre, así que cualquier hueco es de un renglón sin marca.
    if (r.periodo === null || r.encuadre === null || r.encuadre !== encuadre) {
      return err("TICKET_MIXTO_CON_PERIODO");
    }
    if (desde === null || r.periodo.desde < desde) desde = r.periodo.desde;
    if (hasta === null || r.periodo.hasta > hasta) hasta = r.periodo.hasta;
  }
  if (desde === null || hasta === null || encuadre === null) return ok(null);
  return ok({ desde, hasta, encuadre });
}
