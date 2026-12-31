"use client";

import { AreaDeTexto } from "../../../componentes/AreaDeTexto";
import { Aviso } from "../../../componentes/Aviso";
import { HojaDeAccionConMotivo } from "../../../patrones/HojaDeAccionConMotivo.cliente";
import { useDevolucionEnCaja, type TextosDeDevolucion } from "../pago/useDevolucionEnCaja.cliente";
import { CUENTA_INICIAL, type ResultadoDeCuenta } from "./resultado-de-cuenta";

export type PropsDeHojaDeAnularEnLaCuenta = Readonly<{
  /** `anularElPagoACuentaAccion` o `anularLaRetencionAccion` con el pago o la retención, la clave de este intento y la ruta ya ligados (`.bind`): no viajan en el formulario. */
  accion: (previo: ResultadoDeCuenta, datos: FormData) => Promise<ResultadoDeCuenta>;
  /** Con retenciones declaradas (anular un pago que las lleva, o una retención): el aviso de ARCA sale arriba del motivo. */
  conAviso: boolean;
  /** El verbo del botón y del título: por defecto «Anular»; «Deshacer aplicación» al deshacer lo aplicado de un anticipo. */
  verbo?: string;
  textos: Readonly<{
    anular: string;
    motivo: string;
    cancelar: string;
    cerrar: string;
    avisoRetencionDeclarada: string;
  }> &
    Partial<TextosDeDevolucion>;
  /** Ya no se ofrece: sin botón, pero una hoja abierta sigue a la vista con su rechazo. */
  sinAbrir?: boolean | undefined;
}>;

/**
 * «Anular» un pago a cuenta o una retención de la ficha del proveedor (maqueta `pago-a-cuenta-y-retenciones.html`, modal del motivo): el botón abre la hoja que pide el motivo, con «Cancelar» y «Anular»; «Anular» queda apagado hasta
 * escribir el motivo y no se vuelve a tocar mientras envía. La clave del intento la fija la página: un doble toque o un reintento es UNA sola anulación (el servidor devuelve «ya estaba» y se ve como éxito). Si lo anulado tiene
 * retenciones ya declaradas, avisa que hay que avisar a ARCA (el sistema no la presenta). Mostrar no es autorizar: el servidor decide permiso y alcance.
 */
export function HojaDeAnularEnLaCuenta({
  accion,
  conAviso,
  verbo,
  textos,
  sinAbrir,
}: PropsDeHojaDeAnularEnLaCuenta) {
  const devolucion = useDevolucionEnCaja({
    devolverElegirCaja: textos.devolverElegirCaja ?? "",
    devolverSinCajas: textos.devolverSinCajas ?? "",
    devolverOtraCaja: textos.devolverOtraCaja ?? "",
    cajaDondeEntra: textos.cajaDondeEntra ?? "",
    sinElegir: textos.sinElegir ?? "",
  });
  return (
    <HojaDeAccionConMotivo
      accion={accion}
      inicial={CUENTA_INICIAL}
      botonDeAbrir={verbo ?? textos.anular}
      botonDeConfirmar={verbo ?? textos.anular}
      titulo={verbo ?? textos.anular}
      textos={{ cancelar: textos.cancelar, cerrar: textos.cerrar }}
      sinAbrir={sinAbrir}
      enLugarDelError={devolucion.enLugarDelError}
      incompletoSegun={devolucion.incompleto}
      campo={({ valor, alCambiar }) => (
        <>
          {conAviso ? <Aviso tono="aviso">{textos.avisoRetencionDeclarada}</Aviso> : null}
          <AreaDeTexto
            dato="motivo-de-anulacion-de-pago-a-cuenta"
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
