import { fechaYHoraParaMostrar } from "../../../../../src/primitivas/tiempo/instante-para-mostrar";
import { formatearCantidad, formatearImporte } from "../../patrones/formato-fiscal";
import type { TextosDeAnulaciones } from "./textos-de-anulaciones";

/**
 * El modelo de vista de «Anulaciones»: cómo se escribe cada fila. Puro: sin React ni servidor. Lo que llega es lo que entrega el servidor (`anulaciones-web.ts`): importes como texto decimal con moneda (nunca `number`) e instantes ISO
 * en UTC (acá se muestran en hora de Argentina). No suma ni filtra: los totales vienen del servidor.
 */

type Importe = Readonly<{ moneda: string; monto: string }>;
type Tipo = "PRODUCTO" | "CUENTA" | "TICKET";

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
    tipo: Tipo;
    persona: string | null;
    anulaciones: number;
    importe: Importe;
  }>[];
  porProducto: readonly Readonly<{
    tipo: Tipo;
    producto: string;
    cantidad: string;
    importe: Importe;
  }>[];
}>;

export type TablaArmada = Readonly<{
  encabezados: readonly string[];
  numericas: readonly boolean[];
  filas: readonly (readonly string[])[];
}>;

/** Los totales de UN tipo de anulación, con su rótulo («Producto», «Cuenta» o «Ticket»). */
export type TotalesDeUnTipo = Readonly<{ rotulo: string; tabla: TablaArmada }>;

export type AnulacionesArmadas = Readonly<{
  porPersona: readonly TotalesDeUnTipo[];
  porProducto: readonly TotalesDeUnTipo[];
  detalle: TablaArmada;
}>;

const TIPOS = ["PRODUCTO", "CUENTA", "TICKET"] as const;

/** `null`: no hubo anulaciones en el período. */
export function armarLasAnulaciones(
  informe: InformeDeAnulacionesParaLaPantalla,
  t: TextosDeAnulaciones,
): AnulacionesArmadas | null {
  if (informe.detalle.length === 0) return null;
  const rotulos: Readonly<Record<Tipo, string>> = {
    PRODUCTO: t.producto,
    CUENTA: t.cuenta,
    TICKET: t.ticket,
  };
  // Un total por tipo y nunca uno que los junte (DEC-IDE-016). Un tipo sin filas no se dibuja.
  const porTipo = <F extends Readonly<{ tipo: Tipo }>>(
    filas: readonly F[],
    encabezados: readonly string[],
    celdas: (fila: F) => readonly string[],
  ): readonly TotalesDeUnTipo[] =>
    TIPOS.flatMap((tipo) => {
      const propias = filas.filter((f) => f.tipo === tipo);
      return propias.length === 0
        ? []
        : [
            {
              rotulo: rotulos[tipo],
              tabla: { encabezados, numericas: [false, true, true], filas: propias.map(celdas) },
            },
          ];
    });
  return {
    porPersona: porTipo(informe.porPersona, [t.persona, t.cantidad, t.importe], (p) => [
      p.persona ?? t.sinNombre,
      String(p.anulaciones),
      formatearImporte(p.importe.monto),
    ]),
    porProducto: porTipo(informe.porProducto, [t.producto, t.cantidad, t.importe], (p) => [
      p.producto,
      formatearCantidad(p.cantidad),
      formatearImporte(p.importe.monto),
    ]),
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
        a.tipo === "PRODUCTO" ? (a.producto ?? "") : rotulos[a.tipo],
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
