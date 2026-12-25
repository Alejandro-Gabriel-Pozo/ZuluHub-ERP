import { fechaYHoraParaMostrar } from "../../../../../src/primitivas/tiempo/instante-para-mostrar";
import { formatearCantidad, formatearImporte } from "../../patrones/formato-fiscal";
import type { TextosDeAnulaciones } from "./textos-de-anulaciones";

/**
 * El modelo de vista de «Anulaciones»: cómo se escribe cada fila. Puro: sin React ni servidor. Lo que llega es lo que entrega el servidor (`anulaciones-web.ts`): importes como texto decimal con moneda (nunca `number`) e instantes ISO
 * en UTC (acá se muestran en hora de Argentina). No suma ni filtra: los totales vienen del servidor.
 */

type Importe = Readonly<{ moneda: string; monto: string }>;

export type InformeDeAnulacionesParaLaPantalla = Readonly<{
  detalle: readonly Readonly<{
    tipo: "PRODUCTO" | "CUENTA" | "TICKET";
    persona: string | null;
    cuando: string;
    producto: string | null;
    cantidad: string | null;
    importe: Importe;
    motivo: string;
    mesa: number | null;
    ticket: number | null;
    enviada: boolean | null;
  }>[];
  porPersona: readonly Readonly<{
    persona: string | null;
    anulaciones: number;
    importe: Importe;
  }>[];
  porProducto: readonly Readonly<{ producto: string; cantidad: string; importe: Importe }>[];
}>;

export type TablaArmada = Readonly<{
  encabezados: readonly string[];
  numericas: readonly boolean[];
  filas: readonly (readonly string[])[];
}>;

export type AnulacionesArmadas = Readonly<{
  porPersona: TablaArmada;
  porProducto: TablaArmada;
  detalle: TablaArmada;
}>;

/** `null`: no hubo anulaciones en el período. */
export function armarLasAnulaciones(
  informe: InformeDeAnulacionesParaLaPantalla,
  t: TextosDeAnulaciones,
): AnulacionesArmadas | null {
  if (informe.detalle.length === 0) return null;
  return {
    porPersona: {
      encabezados: [t.persona, t.cantidad, t.importe],
      numericas: [false, true, true],
      filas: informe.porPersona.map((p) => [
        p.persona ?? t.sinNombre,
        String(p.anulaciones),
        formatearImporte(p.importe.monto),
      ]),
    },
    porProducto: {
      encabezados: [t.producto, t.cantidad, t.importe],
      numericas: [false, true, true],
      filas: informe.porProducto.map((p) => [
        p.producto,
        formatearCantidad(p.cantidad),
        formatearImporte(p.importe.monto),
      ]),
    },
    detalle: {
      encabezados: [
        t.fechaYHora,
        t.persona,
        t.producto,
        t.cantidad,
        t.importe,
        t.motivo,
        t.mesaOTicket,
        t.estado,
      ],
      numericas: [false, false, false, true, true, false, false, false],
      filas: informe.detalle.map((a) => [
        fechaYHoraParaMostrar(a.cuando),
        a.persona ?? t.sinNombre,
        a.tipo === "CUENTA" ? t.cuenta : a.tipo === "TICKET" ? t.ticket : (a.producto ?? ""),
        a.cantidad === null ? "" : formatearCantidad(a.cantidad),
        formatearImporte(a.importe.monto),
        a.motivo,
        // Un ticket anulado se busca por su número; lo demás, por la mesa (sin mesa, queda vacío).
        a.ticket !== null
          ? t.numeroDeTicket(a.ticket)
          : a.mesa !== null
            ? t.numeroDeMesa(a.mesa)
            : "",
        a.enviada === null ? "" : a.enviada ? t.enviado : t.sinEnviar,
      ]),
    },
  };
}
