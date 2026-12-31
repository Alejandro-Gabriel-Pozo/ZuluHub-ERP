import type {
  CobroParaExportar,
  ConciliacionExportada,
  ConsultasDeCaja,
} from "../modulos/caja/publico";
import { importeAJson, sumar, type Importe } from "../primitivas/dinero/importe";
import { ARS } from "../primitivas/dinero/moneda";
import {
  celdaDecimal,
  celdaDeFecha,
  celdaDeTexto,
  type Celda,
  type HojaDePlanilla,
} from "../primitivas/planilla/celda";
import { fechaYHoraParaMostrar } from "../primitivas/tiempo/instante-para-mostrar";
import {
  encabezadosDeLosCobros,
  encabezadosDeLosMovimientos,
  encabezadosDelResumen,
  nombresDeLasHojas,
  textoDeSiONo,
  textoDelEstadoDeConteo,
  textoDelEstadoDeLaFactura,
  textoDelEstadoDelTicket,
  textoDelEstadoDeLaJornada,
  textoDelMedio,
  textoDelMovimiento,
} from "./caja-del-dia-exportacion-textos";
import { conCeros, nombreDelTipoParaElArchivo } from "./ventas-cargadas-exportacion-textos";

/**
 * Las hojas del Excel de la caja del día: el resumen por medio y cuenta (la conciliación del Cierre del día) y los ingresos, egresos, ajustes y anulaciones de la jornada. Puro: no lee ni
 * calcula importes; los que ya trae caja salen tal cual, para que coincidan con la pantalla. El importe de un movimiento va CON SIGNO (entra > 0, sale < 0) para que se pueda sumar.
 */
type ValorDe<F> = F extends (...a: never[]) => Promise<infer R>
  ? Extract<R, { ok: true }> extends { valor: infer V }
    ? V
    : never
  : never;
export type MovimientosParaExportar = ValorDe<ConsultasDeCaja["movimientosManualesDeLaJornada"]>;

export type DatosDeLaCajaDelDia = Readonly<{
  fechaDeNegocio: string;
  sucursal: string;
  conciliacion: ConciliacionExportada;
  movimientos: MovimientosParaExportar["movimientos"];
  cobros: readonly CobroParaExportar[];
  /** Quién registró, por id; una persona que no se puede ver queda con la celda vacía. */
  correos: ReadonlyMap<string, string>;
}>;

/** Un importe en pesos como celda; otra moneda es un defecto (v1 solo pesos). */
const pesos = (importe: Readonly<{ moneda: string; monto: string }> | null): Celda => {
  if (importe === null) return null;
  if (importe.moneda !== ARS) throw new RangeError("la caja del día solo muestra pesos");
  return celdaDecimal(importe.monto, 2);
};

/** Varios tickets o facturas de un mismo cobro van en la misma celda; sin ninguno, vacía. */
const juntos = (valores: readonly (string | null)[]): Celda => {
  const con = valores.filter((v): v is string => v !== null);
  return celdaDeTexto(con.length === 0 ? null : con.join(" + "));
};

/** Lo que suman los tickets del cobro; vacío sin tickets o si el total no puede salir (conteo ciego sin confirmar). */
const totalDe = (totales: readonly (Importe | null)[]): Celda => {
  const visibles = totales.filter((t): t is Importe => t !== null);
  if (visibles.length === 0 || visibles.length !== totales.length) return null;
  return pesos(importeAJson(visibles.reduce(sumar)));
};

function filaDelCobro(
  { cobro, importe, devuelto, caja, venta }: CobroParaExportar,
  datos: DatosDeLaCajaDelDia,
): readonly Celda[] {
  const tickets = venta?.tickets ?? [];
  const facturas = venta?.facturas ?? [];
  return [
    celdaDeFecha(datos.fechaDeNegocio),
    celdaDeTexto(datos.sucursal),
    celdaDeTexto(caja),
    celdaDeTexto(fechaYHoraParaMostrar(cobro.registradoEn.toISOString())),
    celdaDeTexto(textoDelMedio(cobro.vigente.medioTipo, cobro.vigente.medioNombre)),
    celdaDeTexto(cobro.vigente.cuentaNombre),
    importe === null ? null : pesos(importeAJson(importe)),
    celdaDeTexto(ARS),
    celdaDeTexto(textoDeSiONo(cobro.movimientoAnulado)),
    devuelto === null ? null : pesos(importeAJson(devuelto)),
    celdaDeTexto(textoDeSiONo(cobro.correcciones.length > 0)),
    juntos(tickets.map((t) => String(t.numero))),
    juntos(tickets.map((t) => textoDelEstadoDelTicket(t))),
    totalDe(tickets.map((t) => t.total)),
    juntos(facturas.map((f) => nombreDelTipoParaElArchivo(f.tipo))),
    juntos(facturas.map((f) => conCeros(f.puntoDeVentaNumero, 5))),
    juntos(facturas.map((f) => (f.numero === null ? null : f.numero.padStart(8, "0")))),
    juntos(facturas.map((f) => textoDelEstadoDeLaFactura(f))),
    celdaDeTexto(datos.correos.get(cobro.registradoPor) ?? null),
  ];
}

export function hojasDeLaCajaDelDia(datos: DatosDeLaCajaDelDia): readonly HojaDePlanilla[] {
  const nombres = nombresDeLasHojas();
  const fecha = celdaDeFecha(datos.fechaDeNegocio);
  const sucursal = celdaDeTexto(datos.sucursal);
  const estado = celdaDeTexto(textoDelEstadoDeLaJornada(datos.conciliacion.estadoDeLaJornada));
  return [
    {
      nombre: nombres.resumen,
      encabezados: encabezadosDelResumen(),
      filas: datos.conciliacion.lineas.map((l): readonly Celda[] => [
        fecha,
        sucursal,
        estado,
        celdaDeTexto(textoDelMedio(l.medioTipo, l.medioNombre)),
        celdaDeTexto(l.cuentaNombre),
        pesos(l.registrado),
        pesos(l.cobrado),
        pesos(l.devuelto),
        pesos(l.correcciones),
        pesos(l.declarado),
        pesos(l.diferencia),
        celdaDeTexto(textoDelEstadoDeConteo(l.estadoDeConteo)),
        celdaDeTexto(ARS),
      ]),
    },
    {
      nombre: nombres.movimientos,
      encabezados: encabezadosDeLosMovimientos(),
      filas: datos.movimientos.map((m): readonly Celda[] => [
        fecha,
        sucursal,
        celdaDeTexto(fechaYHoraParaMostrar(m.registradoEn)),
        celdaDeTexto(textoDelMovimiento(m.nombre)),
        celdaDeTexto(m.motivo),
        celdaDeTexto(textoDelMedio(m.medioTipo, m.medioNombre)),
        celdaDeTexto(m.cuentaNombre),
        pesos(m.importe),
        celdaDeTexto(ARS),
        celdaDeTexto(textoDeSiONo(m.anulado)),
        celdaDeTexto(datos.correos.get(m.registradoPor) ?? null),
      ]),
    },
    {
      nombre: nombres.cobros,
      encabezados: encabezadosDeLosCobros(),
      filas: datos.cobros.map((c) => filaDelCobro(c, datos)),
    },
  ];
}
