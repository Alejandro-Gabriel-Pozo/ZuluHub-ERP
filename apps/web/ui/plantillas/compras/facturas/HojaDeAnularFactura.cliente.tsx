"use client";

import type { ErrorPublico } from "../../../../../../src/capacidades/experiencia/respuesta";
import { AreaDeTexto } from "../../../componentes/AreaDeTexto";
import { HojaDeAccionConMotivo } from "../../../patrones/HojaDeAccionConMotivo.cliente";

export type ResultadoDeAnularFactura =
  | Readonly<{ estado: "INICIAL" }>
  | Readonly<{ estado: "HECHO"; ruta: string }>
  | Readonly<{ estado: "ERROR"; error: ErrorPublico }>;

type Props = Readonly<{
  /** La acción con la factura ya ligada (`.bind`): el id no viaja en el formulario. */
  accion: (previo: ResultadoDeAnularFactura, datos: FormData) => Promise<ResultadoDeAnularFactura>;
  textos: Readonly<{
    anular: string;
    titulo: string;
    motivo: string;
    cancelar: string;
    cerrar: string;
  }>;
}>;

/** «Anular una factura de proveedor» mal cargada (el botón lleva el nombre entero: en la misma ficha puede haber otro para anular un pedido de pago): pide el motivo; nada se borra. Se muestra a quien mira la factura: si no puede o no corresponde (conciliación, pago o nota vigente), lo dice el servidor. */
export function HojaDeAnularFactura({ accion, textos }: Props) {
  return (
    <HojaDeAccionConMotivo
      accion={accion}
      inicial={{ estado: "INICIAL" }}
      botonDeAbrir={textos.titulo}
      botonDeConfirmar={textos.anular}
      titulo={textos.titulo}
      textos={{ cancelar: textos.cancelar, cerrar: textos.cerrar }}
      campo={({ valor, alCambiar }) => (
        <AreaDeTexto
          dato="motivo-de-anulacion-de-compra"
          etiqueta={textos.motivo}
          nombre="motivo"
          valor={valor}
          alCambiar={alCambiar}
        />
      )}
    />
  );
}
