"use client";

import { Aviso } from "../../componentes/Aviso";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { useHayCargaALaHabitacion } from "../cobrar/useVentaSinCobro.cliente";
import type { CobroPreparado } from "../cobrar/modelo-de-cobro";
import type { TextosDeCobrar } from "../cobrar/textos-de-cobrar";
import { esImporteEnCero } from "./modelo-de-la-cuenta";
import estilos from "./VentaRapida.module.css";

/** Por qué no se puede cobrar: lo que el servidor sabe decir; si no, el genérico. */
function motivoDe(preparado: CobroPreparado, textos: TextosDeCobrar): string {
  const motivo = preparado.estado === "NO_PERMITIDO" ? preparado.motivo : undefined;
  if (motivo === "CAJA_EN_CIERRE") return textos.cajaEnCierre;
  if (motivo === "DIA_EN_CIERRE") return textos.diaEnCierre;
  return motivo === "DIA_CERRADO" ? textos.diaCerrado : textos.noPermitido;
}

/** Sin caja abierta no entra plata, pero cargar a la habitación no la mueve: en un hotel se entra igual a la vista de cobro, SOLO a cargar, como desde la mesa (dueño, 01/01/2027, DEC-RES-203). Con total cero no hay nada que cargar: «Cobrar» queda apagado. */
export function useSoloACargar(preparado: CobroPreparado | undefined, total = "0"): boolean {
  const hayHabitaciones = useHayCargaALaHabitacion();
  const sinCaja = preparado?.estado === "ABRIR_LA_CAJA" || preparado?.estado === "SIN_CAJA_CREADA";
  return hayHabitaciones && sinCaja && !esImporteEnCero(total);
}

/**
 * El aviso de la caja en la barra de la venta (maqueta `franjaCaja`, DDD:294), encima de «Ver cuenta»: sin caja abierta, «Abrí la caja para cobrar» con «Abrir caja» solo para quien puede abrirla (DEC-0502);
 * sin ninguna caja creada, «Todavía no hay una caja en esta sucursal.» (texto aprobado en DEC-CAJ-105); con la caja o el día en cierre, o el día cerrado, su motivo; sin permiso o con otro impedimento, el genérico. Con la caja lista no hay aviso. «Cobrar» queda apagado en los dos casos (lo decide la pantalla de venta).
 */
export function FranjaDeCaja({
  preparado,
  cobro,
}: Readonly<{
  preparado: CobroPreparado;
  cobro: Readonly<{ textos: TextosDeCobrar; rutaParaAbrirLaCaja: string | null }>;
}>) {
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
          {cobro.textos.abrirLaCaja}
        </Aviso>
      ) : preparado.estado === "SIN_CAJA_CREADA" ? (
        <Aviso tono="aviso">{cobro.textos.sinCaja}</Aviso>
      ) : (
        <Aviso tono="peligro">{motivoDe(preparado, cobro.textos)}</Aviso>
      )}
    </div>
  );
}
