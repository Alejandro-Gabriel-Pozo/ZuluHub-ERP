"use client";

import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { Boton } from "../../componentes/Boton.cliente";
import { VistaDelCobroRecuperado } from "../cobrar/CobroRecuperado.cliente";
import type { PapelDeTicket } from "../cobrar/PapelDelTicket.cliente";
import type { CobroPreparado, TicketAnulado, VentaCobrada } from "../cobrar/modelo-de-cobro";
import type { TextosDeCobrar } from "../cobrar/textos-de-cobrar";
import { useCobroRegistrado, type PreguntarPorLaVenta } from "../cobrar/useCobroRegistrado.cliente";
import { RUTA_DEL_SALON, rutaDeLaCuentaDeMesa } from "./rutas-del-salon";

type Accion<R> = (pedido: unknown) => Promise<Respuesta<R>>;

/**
 * La pantalla de cobro de una mesa recargada cuando ya no hay nada que cobrar (DEC-VEN-165): si el cobro mandado desde esta pestaña quedó registrado, muestra su resultado; si no, `sinCobro` (lo de siempre).
 */
export function CobroRegistradoDeLaMesa({
  quien,
  esRecarga,
  mesaId,
  cuentaPedida,
  quedanCuentas,
  volverALasCuentas,
  preparado,
  textos,
  preguntar,
  cobrar,
  anular,
  imprimir,
  sinCobro,
  esperasMs,
}: Readonly<{
  /** La persona: lo que se recuerda es suyo. */
  quien: string;
  esRecarga?: (() => boolean) | undefined;
  mesaId: string;
  /** La cuenta de la dirección (`?cuenta=`), si la hay: solo se recupera esa. */
  cuentaPedida: string | undefined;
  /** Quedan cuentas de la mesa sin cobrar: «Volver» lleva a ellas. */
  quedanCuentas: boolean;
  volverALasCuentas: string;
  preparado: CobroPreparado;
  textos: TextosDeCobrar;
  preguntar: PreguntarPorLaVenta;
  cobrar: Accion<VentaCobrada>;
  anular: Accion<TicketAnulado>;
  imprimir: Accion<PapelDeTicket>;
  sinCobro: ReactNode;
  esperasMs?: readonly number[] | undefined;
}>) {
  const router = useRouter();
  const { recuperado, buscando, sinRespuesta, registro, reintentar } = useCobroRegistrado(
    `${quien}:mesa:${mesaId}`,
    preguntar,
    {
      soloLaCuenta: cuentaPedida,
      ...(esperasMs === undefined ? {} : { esperasMs }),
      ...(esRecarga === undefined ? {} : { esRecarga }),
    },
  );
  if (recuperado === null) {
    if (buscando) return null;
    // La consulta falló (red inestable): se puede volver a preguntar.
    if (!sinRespuesta) return sinCobro;
    return (
      <>
        {sinCobro}
        <Boton variante="secundaria" alTocar={reintentar}>
          {texto({}, "estado.reintentar")}
        </Boton>
      </>
    );
  }
  const { mesa } = recuperado.venta;
  return (
    <VistaDelCobroRecuperado
      recuperado={recuperado}
      registro={registro}
      preparado={preparado}
      textos={textos}
      cobrar={cobrar}
      anular={anular}
      imprimir={imprimir}
      deMesa
      deLaDivision={
        mesa?.forma === "PARTE"
          ? {
              rotuloDeVolver: quedanCuentas ? volverALasCuentas : textos.volver,
              mesaCobrada: null,
              conPlatoCompartido: mesa.conPlatoCompartido,
            }
          : undefined
      }
      alTerminar={() => {
        router.push(quedanCuentas ? rutaDeLaCuentaDeMesa(mesaId) : RUTA_DEL_SALON);
      }}
    />
  );
}
