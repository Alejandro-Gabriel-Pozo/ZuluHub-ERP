"use client";

import { Aviso } from "../../componentes/Aviso";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { useHayCargaALaHabitacion } from "../cobrar/useVentaSinCobro.cliente";
import type { CobroPreparado } from "../cobrar/modelo-de-cobro";
import type { TextosDeCobrar } from "../cobrar/textos-de-cobrar";
import estilos from "./VentaRapida.module.css";

/**
 * El aviso de la caja en la barra de la venta (maqueta `franjaCaja`, DDD:294), encima de «Ver cuenta»: sin caja abierta, «Abrí la caja para cobrar» con «Abrir caja» solo para quien puede abrirla (DEC-0502);
 * sin ninguna caja creada, «Todavía no hay una caja en esta sucursal.» (texto aprobado en DEC-CAJ-105); con la caja contándose, que hay que cancelar el cierre para seguir; sin permiso o con el día en cierre, el genérico. Con la caja lista no hay aviso. «Cobrar» queda apagado en los dos casos (lo decide la pantalla de venta).
 */
export function FranjaDeCaja({
  preparado,
  cobro,
  ventaRapida = false,
}: Readonly<{
  preparado: CobroPreparado;
  cobro: Readonly<{ textos: TextosDeCobrar; rutaParaAbrirLaCaja: string | null }>;
  /** El mostrador: sin caja no hay forma de cargar a una habitación desde acá (la mesa sí puede; es a propósito, DEC-RES-113) y se dice por dónde. */
  ventaRapida?: boolean | undefined;
}>) {
  const hayHabitaciones = useHayCargaALaHabitacion();
  if (preparado.estado === "LISTO" || preparado.estado === "ELEGIR_CAJA") return null;
  return (
    <div className={estilos["franjaDeCaja"]}>
      {preparado.estado === "ABRIR_LA_CAJA" ? (
        <Aviso
          tono="aviso"
          {...(cobro.rutaParaAbrirLaCaja === null
            ? {}
            : {
                accion: (
                  <EnlaceDeAccion href={cobro.rutaParaAbrirLaCaja} variante="secundaria">
                    {cobro.textos.abrirCaja}
                  </EnlaceDeAccion>
                ),
              })}
        >
          {ventaRapida && hayHabitaciones
            ? cobro.textos.abrirLaCajaConHabitaciones
            : cobro.textos.abrirLaCaja}
        </Aviso>
      ) : preparado.estado === "SIN_CAJA_CREADA" ? (
        <Aviso tono="aviso">{cobro.textos.sinCaja}</Aviso>
      ) : (
        <Aviso tono="peligro">
          {preparado.estado === "NO_PERMITIDO" && preparado.cajaEnCierre === true
            ? cobro.textos.cajaEnCierre
            : cobro.textos.noPermitido}
        </Aviso>
      )}
    </div>
  );
}
