"use client";

import { useState } from "react";
import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { Insignia } from "../../componentes/Insignia";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import { useEnvioDelPedido } from "../cobrar/useEnvioDelPedido.cliente";
import estilos from "./CuentaCorriente.module.css";
import type { TextosDeSaldoAFavor } from "./textos-de-saldo-a-favor";

type Hecho = Readonly<{ yaExistia: boolean }>;

export type PropsDeFormularioDeAnularCobranzaACuenta = Readonly<{
  /** El ingreso de Caja de la cobranza (de la fila de la ficha); el servidor valida que sea de la empresa y de un cobro a cuenta. */
  ingresoId: string;
  textos: TextosDeSaldoAFavor;
  conexion: Readonly<{ sinConexion: string; verificando: string; enviando: string }>;
  /** `cuenta_corriente.anular_cobranza_a_cuenta`: sin él, «Anular cobranza» sale apagado. Ayuda: el servidor decide. */
  puedeAnular: boolean;
  anular: (pedido: unknown) => Promise<Respuesta<Hecho>>;
  hrefDeLaFicha: string;
  esperaEntreVerificacionesMs?: number | undefined;
}>;

/**
 * «Anular cobranza a cuenta» (T1b-2b; maqueta T1b-2, C): el motivo es obligatorio. La plata sale de la caja por los mismos medios y las deudas vuelven a quedar abiertas (lo hace el servidor, todo o
 * nada). Si el saldo a favor de la cobranza ya se aplicó o la caja no tiene ese efectivo, el servidor rechaza con el genérico. La clave de idempotencia es una por intento: un doble clic anula una vez.
 */
export function FormularioDeAnularCobranzaACuenta({
  ingresoId,
  textos,
  conexion,
  puedeAnular,
  anular,
  hrefDeLaFicha,
  esperaEntreVerificacionesMs,
}: PropsDeFormularioDeAnularCobranzaACuenta) {
  const [motivo, setMotivo] = useState("");
  const { envio, enviar, inesperado } = useEnvioDelPedido<Hecho>({
    mandar: anular,
    textos: conexion,
    esperaEntreVerificacionesMs,
  });
  const hecho = envio.estado.tipo === "hecho";
  const congelado = envio.enCurso || envio.estado.tipo === "incierto" || hecho;
  const puede = puedeAnular && motivo.trim() !== "";

  if (hecho) {
    return (
      <div className={estilos["cuerpo"]} role="status">
        <div className={estilos["encabezado"]}>
          <Insignia tono="exito">{textos.anulado}</Insignia>
        </div>
        <div className={estilos["acciones"]}>
          <EnlaceDeAccion href={hrefDeLaFicha}>{textos.verCuenta}</EnlaceDeAccion>
        </div>
      </div>
    );
  }

  return (
    <div className={estilos["cuerpo"]}>
      <Campo
        dato="motivo-de-anulacion-de-cobranza-a-cuenta"
        etiqueta={textos.motivo}
        nombre="motivo"
        valor={motivo}
        alCambiar={setMotivo}
        autoComplete="off"
        deshabilitado={congelado}
      />
      {envio.estado.tipo === "rechazado" ? <ErrorDeRespuesta error={envio.estado.rechazo} /> : null}
      {inesperado === null ? null : <ErrorDeRespuesta error={inesperado} />}
      <div className={estilos["acciones"]}>
        <EnlaceDeAccion href={hrefDeLaFicha} variante="secundaria">
          {textos.verCuenta}
        </EnlaceDeAccion>
        <Boton
          variante="peligro"
          deshabilitado={!puede || envio.bloqueado}
          motivo={envio.motivoQueNoPuede}
          enviando={envio.enCurso}
          textoEnviando={conexion.enviando}
          alTocar={() => {
            if (puede) enviar({ ingresoId, motivo: motivo.trim() });
          }}
        >
          {textos.anular}
        </Boton>
      </div>
    </div>
  );
}
