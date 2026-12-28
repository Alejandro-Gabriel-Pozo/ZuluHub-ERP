"use client";

import { VistaDelCobroRecuperado } from "../cobrar/CobroRecuperado.cliente";
import { useCobroRegistrado, type PreguntarPorLaVenta } from "../cobrar/useCobroRegistrado.cliente";
import {
  PantallaDeVentaRapida,
  type PropsDePantallaDeVentaRapida,
} from "./PantallaDeVentaRapida.cliente";
import estilos from "./VentaRapida.module.css";

/**
 * La venta rápida que sobrevive a una recarga (DEC-VEN-165): si el último cobro mandado desde esta pestaña quedó registrado, muestra su resultado; «Nueva venta» vuelve al mostrador. La pantalla de venta
 * queda montada debajo (oculta): si la respuesta llega cuando ya se empezó otra cuenta, no se pierde.
 */
export function VentaRapidaConRecuperacion({
  preguntar,
  esperasMs,
  ...venta
}: PropsDePantallaDeVentaRapida &
  Readonly<{ preguntar: PreguntarPorLaVenta; esperasMs?: readonly number[] | undefined }>) {
  const { recuperado, registro, descartar } = useCobroRegistrado("mostrador", preguntar, {
    ...(esperasMs === undefined ? {} : { esperasMs }),
  });
  const { cobro } = venta;
  return (
    <>
      {recuperado === null || cobro === undefined ? null : (
        <div className={estilos["pantalla"]}>
          <VistaDelCobroRecuperado
            recuperado={recuperado}
            registro={registro}
            preparado={cobro.preparado}
            textos={cobro.textos}
            cobrar={cobro.cobrar}
            anular={cobro.anular}
            imprimir={cobro.imprimir}
            alTerminar={descartar}
            deMesa={false}
          />
        </div>
      )}
      <div hidden={recuperado !== null}>
        <PantallaDeVentaRapida
          {...venta}
          cobro={cobro === undefined ? undefined : { ...cobro, registro }}
        />
      </div>
    </>
  );
}
