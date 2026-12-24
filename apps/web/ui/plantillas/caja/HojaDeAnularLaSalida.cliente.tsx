"use client";

import { useState } from "react";
import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { Campo } from "../../componentes/Campo";
import { CuerpoDeFormularioDeCaja } from "./CuerpoDeFormularioDeCaja";
import { armarElPedidoDeAnulacionDeSalida } from "./modelo-de-salida-de-dinero";
import { useEnvioDeCaja } from "./useEnvioDeCaja";

export type PropsDeHojaDeAnularLaSalida = Readonly<{
  movimientoId: string;
  /** La acción del servidor `anularMovimientoDeCajaAccion`: recibe el pedido con la clave del intento. */
  anular: (pedido: unknown) => Promise<Respuesta<unknown>>;
  alAnular: () => void;
  alCancelar: () => void;
}>;

/**
 * La hoja «Anular» de una salida de dinero (maqueta M2, estado «Anular (hoja)»): el motivo (obligatorio) y el registro espejo del mismo día. Nada se borra: la salida queda y se marca «Anulado». El envío es
 * idempotente por intento (ver `useEnvioDeCaja`): el doble toque en «Anular» es una sola anulación. Quién puede anular y hasta cuándo lo decide el servidor al enviar; su rechazo se muestra como viene.
 */
export function HojaDeAnularLaSalida({
  movimientoId,
  anular,
  alAnular,
  alCancelar,
}: PropsDeHojaDeAnularLaSalida) {
  const [motivo, setMotivo] = useState("");
  const { envio, enviarCon, rechazo, referenciaIncierta, ocupado } = useEnvioDeCaja<string>(
    (enviado, clave) => anular(armarElPedidoDeAnulacionDeSalida(clave, movimientoId, enviado)),
    alAnular,
  );
  return (
    <CuerpoDeFormularioDeCaja
      alEnviar={() => {
        enviarCon(motivo);
      }}
      textoDeEnviar={texto({}, "ventas.ticket.anular")}
      puedeEnviar={motivo.trim() !== "" && !envio.bloqueado}
      textoDeCancelar={texto({}, "caja.accion.cancelar")}
      alCancelar={alCancelar}
      ocupado={ocupado}
      enCurso={envio.enCurso}
      incierto={envio.estado.tipo === "incierto"}
      referenciaIncierta={referenciaIncierta}
      rechazo={rechazo}
      motivoQueNoPuede={envio.motivoQueNoPuede}
      enfocarAlAbrir
    >
      <Campo
        dato="motivo-de-anulacion-de-movimiento-de-caja"
        etiqueta={texto({}, "ventas.ticket.motivo")}
        valor={motivo}
        alCambiar={setMotivo}
        deshabilitado={ocupado}
      />
    </CuerpoDeFormularioDeCaja>
  );
}
