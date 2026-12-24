"use client";

import type { ErrorPublico } from "../../../../../../src/capacidades/experiencia/respuesta";
import { AreaDeTexto } from "../../../componentes/AreaDeTexto";
import { Aviso } from "../../../componentes/Aviso";
import { Texto } from "../../../primitivas/Texto";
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
  /** Lo que se avisa antes de confirmar (productos que conservan el costo de esta factura); sin él, nada. */
  aviso?: string | undefined;
}>;

/** «Anular una factura de proveedor» mal cargada (el botón lleva el nombre entero: en la misma ficha puede haber otro para anular un pedido de pago): pide el motivo; nada se borra. Se muestra a quien mira la factura: si no puede o no corresponde (conciliación, pago o nota vigente), lo dice el servidor. */
export function HojaDeAnularFactura({ accion, textos, aviso }: Props) {
  return (
    <HojaDeAccionConMotivo
      accion={accion}
      inicial={{ estado: "INICIAL" }}
      botonDeAbrir={textos.titulo}
      botonDeConfirmar={textos.anular}
      titulo={textos.titulo}
      textos={{ cancelar: textos.cancelar, cerrar: textos.cerrar }}
      campo={({ valor, alCambiar }) => (
        <>
          {aviso === undefined ? null : (
            <Aviso tono="aviso">
              <Texto>{aviso}</Texto>
            </Aviso>
          )}
          <AreaDeTexto
            dato="motivo-de-anulacion-de-compra"
            etiqueta={textos.motivo}
            nombre="motivo"
            valor={valor}
            alCambiar={alCambiar}
          />
        </>
      )}
    />
  );
}
