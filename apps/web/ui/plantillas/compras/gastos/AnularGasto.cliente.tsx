"use client";

import { AreaDeTexto } from "../../../componentes/AreaDeTexto";
import {
  HojaDeAccionConMotivo,
  type ResultadoDeHoja,
} from "../../../patrones/HojaDeAccionConMotivo.cliente";

const INICIAL: ResultadoDeHoja = { estado: "INICIAL" };

export type PropsDeAnularGasto = Readonly<{
  /** `anularGastoAccion` con el gasto ya ligado (`.bind`): el id no viaja en el formulario. */
  accion: (previo: ResultadoDeHoja, datos: FormData) => Promise<ResultadoDeHoja>;
  textos: Readonly<{ anular: string; motivo: string; cancelar: string; cerrar: string }>;
}>;

/**
 * «Anular» un gasto (Compras GS-3): un botón abre una hoja que pide el motivo (obligatorio). Anular deja el gasto «Anulado» con quién, cuándo y por qué y el cargo se espeja en el libro del proveedor: nada se
 * borra. Con un pago vigente no se anula (primero se anula el pago) y el servidor dice por qué. Se apaga mientras envía y repetirlo es seguro en el servidor (uno ya anulado no escribe). Solo para gerente y
 * administrador con alcance sobre el gasto; mostrar no es autorizar: el servidor decide si se puede.
 */
export function AnularGasto({ accion, textos }: PropsDeAnularGasto) {
  return (
    <HojaDeAccionConMotivo
      accion={accion}
      inicial={INICIAL}
      botonDeAbrir={textos.anular}
      botonDeConfirmar={textos.anular}
      titulo={textos.anular}
      textos={{ cancelar: textos.cancelar, cerrar: textos.cerrar }}
      campo={({ valor, alCambiar }) => (
        <AreaDeTexto
          dato="motivo-de-anulacion-del-gasto"
          etiqueta={textos.motivo}
          nombre="motivo"
          valor={valor}
          alCambiar={alCambiar}
        />
      )}
    />
  );
}
