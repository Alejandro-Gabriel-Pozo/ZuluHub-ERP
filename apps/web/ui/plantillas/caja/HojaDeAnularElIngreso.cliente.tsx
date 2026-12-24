"use client";

import { useState } from "react";
import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import type { ClaveDeTexto } from "../../../../../src/capacidades/vocabulario/catalogo";
import { claveDelNombreDeLaAccion } from "../../../../../src/capacidades/vocabulario/nombre-de-la-accion";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { Campo } from "../../componentes/Campo";
import { usePermisoDeDevolver } from "../../patrones/PermisoDeDevolver.cliente";
import { CuerpoDeFormularioDeCaja } from "./CuerpoDeFormularioDeCaja";
import { armarElPedidoDeAnulacionDeIngreso } from "./modelo-de-ingreso-de-dinero";
import estilos from "./PantallaDeCaja.module.css";
import { useEnvioDeCaja } from "./useEnvioDeCaja";

/**
 * La hoja «Anular» de un ingreso de dinero: el motivo (obligatorio) y el registro espejo del mismo día; nada se borra. El doble toque es una sola anulación (`useEnvioDeCaja`). Quién puede anular y
 * hasta cuándo lo decide el servidor al enviar.
 */
export function HojaDeAnularElIngreso({
  movimientoDeDineroId,
  anular,
  alAnular,
  alCancelar,
}: Readonly<{
  movimientoDeDineroId: string;
  anular: (pedido: unknown) => Promise<Respuesta<unknown>>;
  alAnular: () => void;
  alCancelar: () => void;
}>) {
  const [motivo, setMotivo] = useState("");
  // Lo decide el servidor (la página pone el permiso): quien no puede devolver lee a quién pedírselo (DEC-CAJ-145).
  const { permitida } = usePermisoDeDevolver();
  const { envio, enviarCon, rechazo, referenciaIncierta, ocupado } = useEnvioDeCaja<string>(
    (enviado, clave) =>
      anular(armarElPedidoDeAnulacionDeIngreso(clave, movimientoDeDineroId, enviado)),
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
      <p className={estilos["observacion"]}>
        {texto({}, "caja.ingreso.anular_solo_si")}{" "}
        {permitida
          ? texto({}, "caja.ingreso.anular_usa_devolver")
          : texto({}, "caja.ingreso.anular_pedi_permiso", {
              permiso: texto(
                {},
                claveDelNombreDeLaAccion("devoluciones.registrar") as ClaveDeTexto,
              ),
            })}
      </p>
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
