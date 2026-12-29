import { texto } from "../../../../src/capacidades/vocabulario/vocabulario";
import { Aviso } from "../componentes/Aviso";
import { Texto } from "../primitivas/Texto";
import { useEnLinea } from "./useEnLinea";

/** Las operaciones de dinero cuyo envío puede quedar sin confirmar, cada una con sus textos (dueño, 28/12/2026; DEC-VEN-168). */
export type OperacionEnviada =
  "cobro" | "devolucion" | "anulacion_de_devolucion" | "venta_a_cuenta" | "cargo_a_habitacion";

export function textosDelEnvio(operacion: OperacionEnviada) {
  return {
    verificando: texto({}, `ventas.envio.${operacion}_verificando`),
    noFigura: texto({}, `ventas.envio.${operacion}_no_figura`),
    noEntregar: texto({}, "ventas.envio.no_entregues_la_plata"),
  };
}

/**
 * Lo que se dice en la hoja mientras un envío no está confirmado y HAY conexión: primero «Verificando…», y cuando se agotan los reintentos «Todavía no figura… Volvé a tocar…». Sin conexión lo dice la
 * franja. Va junto al botón, para que se vea en un teléfono.
 */
export function AvisoDeEnvio({
  operacion,
  envio,
  enEfectivo = false,
}: Readonly<{
  operacion: OperacionEnviada;
  envio: Readonly<{ estado: Readonly<{ tipo: string }>; sinRespuesta: boolean }>;
  /** La devolución sale en efectivo: además, que no se entregue la plata todavía. */
  enEfectivo?: boolean;
}>) {
  const enLinea = useEnLinea();
  if (!enLinea || envio.estado.tipo !== "incierto") return null;
  const t = textosDelEnvio(operacion);
  return (
    <Aviso tono="aviso">
      <Texto>
        {envio.sinRespuesta ? t.noFigura : t.verificando}
        {enEfectivo ? ` ${t.noEntregar}` : null}
      </Texto>
    </Aviso>
  );
}
