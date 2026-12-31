"use client";

import { AreaDeTexto } from "../../../componentes/AreaDeTexto";
import { EnlaceDeAccion } from "../../../componentes/EnlaceDeAccion";
import { Texto } from "../../../primitivas/Texto";
import { HojaDeAccionConMotivo } from "../../../patrones/HojaDeAccionConMotivo.cliente";
import { ANULAR_PAGO_INICIAL, type ResultadoDeAnularPago } from "./resultado-de-pago";

export type PropsDeHojaDeAnularPago = Readonly<{
  /** `anularElPagoAccion` con el pago y la compra ya ligados (`.bind`): el id no viaja en el formulario. */
  accion: (previo: ResultadoDeAnularPago, datos: FormData) => Promise<ResultadoDeAnularPago>;
  textos: Readonly<{ anular: string; motivo: string; cancelar: string; cerrar: string }>;
  /** Lo que acompaña a un rechazo concreto (su código): el enlace a lo que hay que deshacer antes, o el permiso que falta para hacerlo (DEC-COM-283). */
  salida?:
    | Readonly<{ codigo: string } & ({ href: string; texto: string } | { aviso: string })>
    | undefined;
}>;

/**
 * «Anular» el pago de una factura (maqueta `compra-pago.html`, estado «Anular el pago»): el botón de la tarjeta del pago abre una hoja que pide el motivo, con «Cancelar» y «Anular». «Anular» queda apagado hasta
 * escribir el motivo y no se vuelve a tocar mientras envía. Repetir la anulación es seguro en el servidor (un pago ya anulado se rechaza sin escribir ni devolver el efectivo otra vez). Si salió bien recarga la ficha,
 * que ya muestra «Anulado»; si no, el error ya traducido (el genérico) queda en la hoja y la ficha de atrás se vuelve a leer (otra persona pudo anularlo antes, o la caja ya no está abierta). Mostrar no es autorizar.
 */
export function HojaDeAnularPago({ accion, textos, salida }: PropsDeHojaDeAnularPago) {
  return (
    <HojaDeAccionConMotivo
      accion={accion}
      inicial={ANULAR_PAGO_INICIAL}
      botonDeAbrir={textos.anular}
      botonDeConfirmar={textos.anular}
      titulo={textos.anular}
      textos={{ cancelar: textos.cancelar, cerrar: textos.cerrar }}
      accionDelError={(r) =>
        salida === undefined || r.error.codigo !== salida.codigo ? undefined : "href" in salida ? (
          <EnlaceDeAccion href={salida.href} variante="secundaria">
            {salida.texto}
          </EnlaceDeAccion>
        ) : (
          <Texto>{salida.aviso}</Texto>
        )
      }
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
