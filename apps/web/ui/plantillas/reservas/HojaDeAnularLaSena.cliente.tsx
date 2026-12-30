"use client";

import { Aviso } from "../../componentes/Aviso";
import { Campo } from "../../componentes/Campo";
import { Texto } from "../../primitivas/Texto";
import {
  HojaDeAccionConMotivo,
  type ResultadoDeHoja,
} from "../../patrones/HojaDeAccionConMotivo.cliente";

export type TextosDeAnularLaSena = Readonly<{
  anular: string;
  soloSi: string;
  motivo: string;
  cancelar: string;
  cerrar: string;
  sinConexion: string;
}>;

/**
 * «Anular» una seña mal cargada (DEC-RES-125 y 126), desde la cuenta de la estadía: recuerda para qué es, pide el motivo y no se vuelve a tocar mientras envía. La clave del intento la fija la
 * página: un doble toque o un reintento es UNA sola anulación. La caja abierta, los permisos y el estado del cobro los decide el servidor.
 */
export function HojaDeAnularLaSena({
  accion,
  textos,
  detalle,
  ofrecida,
}: Readonly<{
  accion: (previo: ResultadoDeHoja, datos: FormData) => Promise<ResultadoDeHoja>;
  textos: TextosDeAnularLaSena;
  /** La fecha y el importe de la seña que se anula, como se ven en la lista. */
  detalle: string;
  /** Si hoy se puede anular. En `false` no hay botón, y una hoja ya abierta sigue mostrando por qué se rechazó. */
  ofrecida: boolean;
}>) {
  return (
    <HojaDeAccionConMotivo
      accion={accion}
      inicial={{ estado: "INICIAL" }}
      botonDeAbrir={textos.anular}
      botonDeConfirmar={textos.anular}
      varianteDeAbrir="secundaria"
      sinAbrir={!ofrecida}
      titulo={textos.anular}
      textos={{ cancelar: textos.cancelar, cerrar: textos.cerrar }}
      sinConexion={textos.sinConexion}
      campo={({ valor, alCambiar }) => (
        <>
          <Texto>{detalle}</Texto>
          <Aviso tono="aviso">{textos.soloSi}</Aviso>
          <Campo
            dato="motivo-de-anulacion-de-movimiento-de-caja"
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
