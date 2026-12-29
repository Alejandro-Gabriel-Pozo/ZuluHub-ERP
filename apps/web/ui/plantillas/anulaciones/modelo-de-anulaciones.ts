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
    quePaso: "VOLVIO_O_NO_SE_PREPARO" | "SE_PERDIO" | "SIN_DATO" | null;
    cuentaMostrada: boolean;
    aCuentaCorriente: boolean;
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
  detalle: readonly TotalesDeUnTipo[];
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
  // Todo va separado por tipo y nunca junto (DEC-IDE-016). Un tipo sin filas no se dibuja.
  const porTipo = <F extends Readonly<{ tipo: Tipo }>>(
    filas: readonly F[],
    tabla: (tipo: Tipo, propias: readonly F[]) => TablaArmada,
  ): readonly TotalesDeUnTipo[] =>
    TIPOS.flatMap((tipo) => {
      const propias = filas.filter((f) => f.tipo === tipo);
      return propias.length === 0 ? [] : [{ rotulo: rotulos[tipo], tabla: tabla(tipo, propias) }];
    });
  const queFue = {
    VOLVIO_O_NO_SE_PREPARO: t.volvio,
    SE_PERDIO: t.sePerdio,
    SIN_DATO: t.sinDato,
  } as const;
  // Un ticket anulado se busca por su número; lo demás, por la mesa (sin mesa, queda vacío). Al lado, las marcas para revisar (DEC-PAN-148).
  const lugar = (a: InformeDeAnulacionesParaLaPantalla["detalle"][number]): string =>
    a.ticket !== null ? t.numeroDeTicket(a.ticket) : a.mesa !== null ? t.numeroDeMesa(a.mesa) : "";
  const mesaOTicket = (a: InformeDeAnulacionesParaLaPantalla["detalle"][number]): string =>
    [
      lugar(a),
      a.cuentaMostrada ? t.cuentaMostrada : "",
      a.aCuentaCorriente ? t.aCuentaCorriente : "",
    ]
      .filter((parte) => parte !== "")
      .join(" · ");
  return {
    porPersona: porTipo(informe.porPersona, (_tipo, filas) => ({
      encabezados: [t.persona, t.anulaciones, t.importe],
      numericas: [false, true, true],
      filas: filas.map((p) => [
        p.persona ?? t.sinNombre,
        String(p.anulaciones),
        formatearImporte(p.importe.monto),
      ]),
    })),
    porProducto: porTipo(informe.porProducto, (_tipo, filas) => ({
      encabezados: [t.producto, t.cantidad, t.importe],
      numericas: [false, true, true],
      filas: filas.map((p) => [
        p.producto,
        formatearCantidad(p.cantidad),
        formatearImporte(p.importe.monto),
      ]),
    })),
    // Solo un producto anulado tiene nombre, cantidad y estado: en cuentas y tickets esas columnas no van.
    detalle: porTipo(informe.detalle, (tipo, filas) => {
      const esProducto = tipo === "PRODUCTO";
      return {
        encabezados: [
          t.fechaYHora,
          t.persona,
          ...(esProducto ? [t.producto, t.cantidad] : []),
          t.importe,
          t.motivo,
          t.mesaOTicket,
          ...(esProducto ? [t.estado, t.quePaso] : []),
        ],
        numericas: [
          false,
          false,
          ...(esProducto ? [false, true] : []),
          true,
          false,
          false,
          ...(esProducto ? [false, false] : []),
        ],
        filas: filas.map((a) => [
          fechaYHoraParaMostrar(a.cuando),
          a.persona ?? t.sinNombre,
          ...(esProducto
            ? [a.producto ?? "", a.cantidad === null ? "" : formatearCantidad(a.cantidad)]
            : []),
          formatearImporte(a.importe.monto),
          a.motivo,
          mesaOTicket(a),
          ...(esProducto
            ? [
                a.enviada === true ? t.enviado : t.sinEnviar,
                a.quePaso === null ? "" : queFue[a.quePaso],
              ]
            : []),
        ]),
      };
    }),
  };
}
