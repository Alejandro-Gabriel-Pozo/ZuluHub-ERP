"use client";

import { useCallback, useState } from "react";
import { Aviso } from "../../componentes/Aviso";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { Texto } from "../../primitivas/Texto";
import { ConLoPendiente } from "../cobrar/LoPendiente.cliente";
import { VistaDelCobroRecuperado } from "../cobrar/CobroRecuperado.cliente";
import { NoSePudoRevisar } from "../cobrar/NoSePudoRevisar";
import { useOlvidarLaHabitacionElegida } from "../cobrar/useVentaSinCobro.cliente";
import { ProveedorDeLaConsultaDeLaVenta } from "../cobrar/useRevisarSiEntro.cliente";
import { useCobroRegistrado, type PreguntarPorLaVenta } from "../cobrar/useCobroRegistrado.cliente";
import {
  PantallaDeVentaRapida,
  type PropsDePantallaDeVentaRapida,
} from "./PantallaDeVentaRapida.cliente";
import estilos from "./VentaRapida.module.css";
import { RUTA_DE_TICKETS_DEL_DIA } from "./rutas-de-venta";

/**
 * La venta rápida que sobrevive a una recarga (DEC-VEN-165): si el último cobro mandado desde esta pestaña quedó registrado, muestra su resultado; «Nueva venta» vuelve al mostrador. La pantalla de venta
 * queda montada debajo (oculta): si la respuesta llega cuando ya se empezó otra cuenta, no se pierde.
 */
export function VentaRapidaConRecuperacion({
  quien,
  esRecarga,
  preguntar,
  esperasMs,
  ...venta
}: PropsDePantallaDeVentaRapida &
  Readonly<{
    /** La persona y la sucursal: lo que se recuerda es suyo y de ese mostrador, no de quien use la pestaña después. */
    quien: string;
    preguntar: PreguntarPorLaVenta;
    esperasMs?: readonly number[] | undefined;
    esRecarga?: (() => boolean) | undefined;
  }>) {
  const { recuperado, noFigura, sinRespuesta, registro, descartar, reintentar } =
    useCobroRegistrado(`${quien}:mostrador`, preguntar, {
      ...(esperasMs === undefined ? {} : { esperasMs }),
      ...(esRecarga === undefined ? {} : { esRecarga }),
    });
  const { cobro } = venta;
  const olvidarLaHabitacion = useOlvidarLaHabitacionElegida();
  // Lo sin confirmar que entra por «Sin confirmar» (o solo) vacía el mostrador: la venta ya está hecha.
  const [mostrador, setMostrador] = useState(0);
  const alEntrar = useCallback(() => {
    setMostrador((n) => n + 1);
    reintentar();
  }, [reintentar]);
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
            alTerminar={() => {
              olvidarLaHabitacion();
              descartar();
            }}
            deMesa={false}
          />
        </div>
      )}
      {!sinRespuesta || recuperado !== null || cobro === undefined ? null : (
        <div className={estilos["sobreLaVenta"]}>
          <NoSePudoRevisar textos={cobro.textos} alReintentar={reintentar} />
        </div>
      )}
      {!noFigura || sinRespuesta || cobro === undefined ? null : (
        <div className={estilos["sobreLaVenta"]}>
          <Aviso
            tono="aviso"
            accion={
              <EnlaceDeAccion href={RUTA_DE_TICKETS_DEL_DIA} variante="secundaria">
                {cobro.textos.ticketsDelDia}
              </EnlaceDeAccion>
            }
          >
            <Texto>{cobro.textos.ultimoNoFigura}</Texto>
          </Aviso>
        </div>
      )}
      <div hidden={recuperado !== null}>
        {cobro === undefined ? (
          <PantallaDeVentaRapida {...venta} cobro={cobro} />
        ) : (
          <ConLoPendiente
            llave={registro.llave}
            textos={cobro.textos}
            preguntar={preguntar}
            alEntrar={alEntrar}
          >
            <ProveedorDeLaConsultaDeLaVenta preguntar={preguntar}>
              <PantallaDeVentaRapida key={mostrador} {...venta} cobro={{ ...cobro, registro }} />
            </ProveedorDeLaConsultaDeLaVenta>
          </ConLoPendiente>
        )}
      </div>
    </>
  );
}
