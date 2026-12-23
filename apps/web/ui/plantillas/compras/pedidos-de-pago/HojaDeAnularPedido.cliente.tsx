"use client";

import type { ErrorPublico } from "../../../../../../src/capacidades/experiencia/respuesta";

import { AreaDeTexto } from "../../../componentes/AreaDeTexto";
import { HojaDeAccionConMotivo } from "../../../patrones/HojaDeAccionConMotivo.cliente";

export type ResultadoDeAnularPedido =
  | Readonly<{ estado: "INICIAL" }>
  | Readonly<{ estado: "HECHO"; ruta: string }>
  | Readonly<{ estado: "ERROR"; error: ErrorPublico }>;

export type AccionDeAnularPedido = (
  previo: ResultadoDeAnularPedido,
  datos: FormData,
) => Promise<ResultadoDeAnularPedido>;

export type PropsDeHojaDeAnularPedido = Readonly<{
  /** `anularPedidoAccion` con la factura y el pedido ya ligados (`.bind`): los ids no viajan en el formulario. */
  accion: AccionDeAnularPedido;
  textos: Readonly<{
    anular: string;
    /** El nombre entero del botón, donde hay más de un «Anular» a la vista (el historial de la factura). Sin él dice «Anular». */
    abrir?: string;
    motivo: string;
    cancelar: string;
    cerrar: string;
  }>;
}>;

/**
 * «Anular» un pedido de pago cuyo correo no salió: deja libre la factura para volver a pedirla. La hoja pide el motivo; repetir es seguro en el servidor (la misma anulación no escribe dos veces). Mostrar no es autorizar.
 */
export function HojaDeAnularPedido({ accion, textos }: PropsDeHojaDeAnularPedido) {
  return (
    <HojaDeAccionConMotivo
      accion={accion}
      inicial={{ estado: "INICIAL" }}
      botonDeAbrir={textos.abrir ?? textos.anular}
      botonDeConfirmar={textos.anular}
      titulo={textos.anular}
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
