"use client";

import { AreaDeTexto } from "../../../componentes/AreaDeTexto";
import { EnlaceDeAccion } from "../../../componentes/EnlaceDeAccion";
import { HojaDeAccionConMotivo } from "../../../patrones/HojaDeAccionConMotivo.cliente";
import { ANULAR_INICIAL, type ResultadoDeAnular } from "./resultado-de-correccion";

export type PropsDeHojaDeAnularCompra = Readonly<{
  /** `anularCompraAccion` con la compra ya ligada (`.bind`): el id no viaja en el formulario. */
  accion: (previo: ResultadoDeAnular, datos: FormData) => Promise<ResultadoDeAnular>;
  /** Adónde lleva «Corregir» junto al aviso de una compra ya consumida; `null` si no hay línea que corregir. */
  corregirLaPrimera: string | null;
  textos: Readonly<{
    anular: string;
    motivo: string;
    cancelar: string;
    cerrar: string;
    corregir: string;
  }>;
}>;

/**
 * «Anular» la compra (maqueta `compra-corregir-anular.html`, `vHoja`): el botón al pie de la ficha abre una hoja que pide el motivo, con «Cancelar» y «Anular». «Anular» queda apagado hasta escribir
 * el motivo y no se vuelve a tocar mientras envía. Repetir la anulación es seguro en el servidor (una compra ya anulada la rechaza sin escribir). Si salió bien recarga la ficha, que ya se ve «Anulada»; si no,
 * el error ya traducido (el genérico) queda en la hoja y la ficha de atrás se vuelve a leer (otra persona pudo anularla antes); si la compra ya se consumió, se avisa que el stock queda en negativo, con «Corregir» al lado, y el siguiente «Anular» confirma (pasado medio segundo; cerrar la hoja olvida el aviso).
 * Mostrar no es autorizar: el servidor decide si se puede.
 */
export function HojaDeAnularCompra({
  accion,
  corregirLaPrimera,
  textos,
}: PropsDeHojaDeAnularCompra) {
  return (
    <HojaDeAccionConMotivo
      accion={(previo: ResultadoDeAnular, datos: FormData) => {
        // Con el aviso de stock negativo a la vista, el siguiente «Anular» es la confirmación.
        if (previo.estado === "ERROR" && previo.consumida) datos.set("confirmaStockNegativo", "si");
        return accion(previo, datos);
      }}
      inicial={ANULAR_INICIAL}
      esUnAvisoQueConfirma={(resultado) => resultado.consumida}
      botonDeAbrir={textos.anular}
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
      accionDelError={(resultado) =>
        resultado.consumida && corregirLaPrimera !== null ? (
          <EnlaceDeAccion href={corregirLaPrimera} variante="secundaria">
            {textos.corregir}
          </EnlaceDeAccion>
        ) : undefined
      }
    />
  );
}
