import { importeCero, restar, sumar, type Importe } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { esUuidCanonico } from "../../../primitivas/identificadores/marca";
import { MAXIMO_DE_LINEAS_DE_UNA_DEVOLUCION, type LineaDeDevolucion } from "./devolucion";

/**
 * El resto de una cobranza por par (medio, cuenta) para anular un ticket cobrado (VFCP-9, DEC-VEN-100): `resto(par) = cobrado vigente del par − devuelto vigente por ese par`.
 * Todo puro y en centavos exactos (`Importe`, ADR-006). Lo que se devuelve lo calcula el servidor contra la base; nada de lo que mande la pantalla entra acá.
 */

/** Un importe de un par (medio, cuenta); la cuenta es `null` cuando el medio no la usa. */
export type ImporteDeUnPar = Readonly<{
  medioDePagoId: string;
  cuentaDeCobroId: string | null;
  importe: Importe;
}>;

/** Lo mínimo que se lee de un cobro para saber con qué par vale: el original y la última corrección de medio, si hay. */
export type CobroParaAgrupar = Readonly<{
  medioDePagoId: string;
  cuentaDeCobroId: string | null;
  importe: Importe;
  correcciones: readonly Readonly<{ medioDespuesId: string; cuentaDespuesId: string | null }>[];
}>;

/** La clave estable de un par (la misma para el cobrado y el devuelto). */
function llaveDelPar(medioDePagoId: string, cuentaDeCobroId: string | null): string {
  return JSON.stringify([medioDePagoId, cuentaDeCobroId]);
}

/** Suma por par, en el orden en que aparece cada par por primera vez. */
function agruparPorPar(filas: readonly ImporteDeUnPar[]): ImporteDeUnPar[] {
  const porPar = new Map<string, ImporteDeUnPar>();
  for (const f of filas) {
    const llave = llaveDelPar(f.medioDePagoId, f.cuentaDeCobroId);
    const previo = porPar.get(llave);
    porPar.set(llave, {
      medioDePagoId: f.medioDePagoId,
      cuentaDeCobroId: f.cuentaDeCobroId,
      importe: previo === undefined ? f.importe : sumar(previo.importe, f.importe),
    });
  }
  return [...porPar.values()];
}

/**
 * Lo cobrado por par (medio, cuenta) VIGENTE: con las correcciones de medio ya aplicadas (la última manda). Es la única regla de «con qué medio se cobró»: la consulta de lo devoluble
 * y el cálculo del resto la comparten.
 */
export function cobradoPorPar(cobros: readonly CobroParaAgrupar[]): ImporteDeUnPar[] {
  return agruparPorPar(
    cobros.map((c) => {
      const ultima = c.correcciones[c.correcciones.length - 1];
      return {
        medioDePagoId: ultima?.medioDespuesId ?? c.medioDePagoId,
        cuentaDeCobroId: ultima === undefined ? c.cuentaDeCobroId : ultima.cuentaDespuesId,
        importe: c.importe,
      };
    }),
  );
}

export type ErrorDeResto =
  /** Una devolución previa vigente salió por un par con el que NO se cobró, o el resto de un par da negativo (VFCP-9). */
  | "DEVOLUCION_PREVIA_POR_OTRO_MEDIO"
  /** Más pares con resto que líneas que admite una devolución: no se devuelve a medias. */
  | "LINEAS_INVALIDAS"
  /** Σ de los restos no es lo que la base dice que queda por devolver: algo no cierra y no se anula nada. */
  | "RESTO_INCONSISTENTE"
  /** El cambio de medio pedido no parte de un par con resto, se repite o su destino no tiene forma de id (DEC-VEN-120). */
  | "CAMBIO_DE_MEDIO_INVALIDO";

/**
 * Las líneas de la devolución al anular: los pares con `resto > 0`, cada una por su resto, ordenadas por (medio, cuenta) para que el resultado no dependa del orden de las filas.
 * Falla cerrado en dos casos (VFCP-9) —una devolución previa vigente por un par que no se usó para cobrar, o un resto negativo— y si la suma no coincide con lo que la base
 * dice que queda (`devolvible`, el tope de DM-1). Sin nada por devolver devuelve cero líneas: se anula sin mover caja.
 */
export function decidirRestoPorPar(
  entrada: Readonly<{
    cobrado: readonly ImporteDeUnPar[];
    /** Lo devuelto VIGENTE (sin las devoluciones anuladas), con el par de cada línea. */
    devuelto: readonly ImporteDeUnPar[];
    /** Lo que la base dice que queda por devolver de la cobranza. */
    devolvible: Importe;
  }>,
): Resultado<Readonly<{ lineas: readonly LineaDeDevolucion[]; total: Importe }>, ErrorDeResto> {
  // Nada por devolver (lo devuelto, por el medio que sea, ya cubre lo cobrado): no hay resto que repartir ni medio que discutir, así que no se mira de qué medio salió lo devuelto (VFCP-9: «ya devuelto
  // todo» se anula sin mover caja; el caso ambiguo solo existe si todavía queda algo por devolver).
  if (entrada.devolvible.unidades <= 0n) return ok({ lineas: [], total: importeCero(ARS) });
  const cobrado = agruparPorPar(entrada.cobrado);
  const devuelto = agruparPorPar(entrada.devuelto);
  const cobradoPorLlave = new Map(
    cobrado.map((c) => [llaveDelPar(c.medioDePagoId, c.cuentaDeCobroId), c] as const),
  );
  for (const d of devuelto) {
    if (d.importe.unidades <= 0n) continue;
    if (!cobradoPorLlave.has(llaveDelPar(d.medioDePagoId, d.cuentaDeCobroId))) {
      return err("DEVOLUCION_PREVIA_POR_OTRO_MEDIO");
    }
  }
  const devueltoPorLlave = new Map(
    devuelto.map((d) => [llaveDelPar(d.medioDePagoId, d.cuentaDeCobroId), d.importe] as const),
  );
  const lineas: LineaDeDevolucion[] = [];
  let total = importeCero(ARS);
  for (const c of cobrado) {
    const yaDevuelto =
      devueltoPorLlave.get(llaveDelPar(c.medioDePagoId, c.cuentaDeCobroId)) ?? importeCero(ARS);
    const resto = c.importe.unidades - yaDevuelto.unidades;
    if (resto < 0n) return err("DEVOLUCION_PREVIA_POR_OTRO_MEDIO");
    if (resto === 0n) continue;
    const importe = restar(c.importe, yaDevuelto);
    lineas.push({
      medioDePagoId: c.medioDePagoId,
      cuentaDeCobroId: c.cuentaDeCobroId,
      importe,
    });
    total = sumar(total, importe);
  }
  if (total.unidades !== entrada.devolvible.unidades) return err("RESTO_INCONSISTENTE");
  if (lineas.length > MAXIMO_DE_LINEAS_DE_UNA_DEVOLUCION) return err("LINEAS_INVALIDAS");
  lineas.sort((a, b) =>
    (a.medioDePagoId + "|" + (a.cuentaDeCobroId ?? "")).localeCompare(
      b.medioDePagoId + "|" + (b.cuentaDeCobroId ?? ""),
    ),
  );
  return ok({ lineas, total });
}

/** Un par (medio, cuenta); la cuenta es `null` cuando el medio no la usa. */
export type ParDeCobro = Readonly<{ medioDePagoId: string; cuentaDeCobroId: string | null }>;

/** «Lo que se devolvería por `de`, devolvelo por `a`» (DEC-VEN-120). Nunca trae importes: los calcula el servidor. */
export type CambioDeMedio = Readonly<{ de: ParDeCobro; a: ParDeCobro }>;

const llaveDe = (p: ParDeCobro) => llaveDelPar(p.medioDePagoId, p.cuentaDeCobroId);
const parValido = (p: ParDeCobro) =>
  esUuidCanonico(p.medioDePagoId) &&
  (p.cuentaDeCobroId === null || esUuidCanonico(p.cuentaDeCobroId));

/**
 * Las líneas de la devolución con los medios cambiados (DEC-VEN-120): cada cambio parte de un par que TIENE resto y aparece una sola vez; dos líneas que terminan en el mismo par se suman
 * (la base no admite dos líneas iguales). El total no cambia nunca. Que el medio de destino esté activo y la cuenta sea de la sucursal de la caja lo valida quien escribe el egreso.
 */
export function aplicarCambiosDeMedio(
  lineas: readonly LineaDeDevolucion[],
  cambios: readonly CambioDeMedio[],
): Resultado<readonly LineaDeDevolucion[], "CAMBIO_DE_MEDIO_INVALIDO"> {
  if (cambios.length === 0) return ok(lineas);
  const conResto = new Set(lineas.map(llaveDe));
  const destino = new Map<string, ParDeCobro>();
  for (const c of cambios) {
    const llave = llaveDe(c.de);
    if (!conResto.has(llave) || destino.has(llave) || !parValido(c.a)) {
      return err("CAMBIO_DE_MEDIO_INVALIDO");
    }
    destino.set(llave, c.a);
  }
  const cambiadas = agruparPorPar(
    lineas.map((l) => ({ ...(destino.get(llaveDe(l)) ?? l), importe: l.importe })),
  );
  return ok(
    cambiadas.map((l) => ({
      medioDePagoId: l.medioDePagoId,
      cuentaDeCobroId: l.cuentaDeCobroId,
      importe: l.importe,
    })),
  );
}
