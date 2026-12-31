import { fechaCivilDesdeTexto } from "../../../../../src/primitivas/tiempo/fecha-civil";
import { fechaParaMostrar } from "../../../../../src/primitivas/tiempo/fecha-para-mostrar";
import { fechaYHoraParaMostrar } from "../../../../../src/primitivas/tiempo/instante-para-mostrar";
import { formatearCantidad } from "../../patrones/formato-fiscal";
import type { TablaArmada } from "../anulaciones/modelo-de-anulaciones";
import type { TextosDeCortesias } from "./textos-de-cortesias";

/** El modelo de vista de «Cortesías» de ventas. Puro: solo da formato; no cuenta ni filtra (los totales vienen del servidor). */
export type CortesiasDeVentas = Readonly<{
  porPersona: readonly Readonly<{ dia: string; persona: string | null; cortesias: number }>[];
  detalle: readonly Readonly<{
    cuando: string;
    persona: string | null;
    producto: string;
    cantidad: string;
    ticket: number;
  }>[];
}>;

const delDia = (dia: string): string => {
  const fecha = fechaCivilDesdeTexto(dia);
  return fecha.ok ? fechaParaMostrar(fecha.valor) : dia;
};

/** `null`: no hubo cortesías en el período. */
export function armarLasCortesiasDeVentas(
  datos: CortesiasDeVentas,
  t: TextosDeCortesias,
): Readonly<{ porPersona: TablaArmada; detalle: TablaArmada }> | null {
  if (datos.detalle.length === 0) return null;
  return {
    porPersona: {
      encabezados: [t.fecha, t.persona, t.cortesias],
      numericas: [false, false, true],
      filas: datos.porPersona.map((p) => [
        delDia(p.dia),
        p.persona ?? t.sinNombre,
        String(p.cortesias),
      ]),
    },
    detalle: {
      encabezados: [t.fechaYHora, t.persona, t.producto, t.cantidad, t.ticket],
      numericas: [false, false, false, true, false],
      filas: datos.detalle.map((c) => [
        fechaYHoraParaMostrar(c.cuando),
        c.persona ?? t.sinNombre,
        c.producto,
        formatearCantidad(c.cantidad),
        t.numeroDeTicket(c.ticket),
      ]),
    },
  };
}
