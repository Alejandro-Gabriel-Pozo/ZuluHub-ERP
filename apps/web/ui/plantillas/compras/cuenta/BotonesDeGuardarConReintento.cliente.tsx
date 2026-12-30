"use client";

import { Boton } from "../../../componentes/Boton.cliente";
import type { AvisoDeEfectivoNegativo } from "../../caja/efectivo-negativo";
import type { FormularioConReintento } from "../../../patrones/useFormularioConReintento";
import type { TextosDeCuenta } from "./textos-de-cuenta";

export type PropsDeBotonesDeGuardarConReintento = Readonly<{
  /** Lo necesario para guardar está cargado. */
  listo: boolean;
  /** El envío (`useFormularioConReintento`): en vuelo, incierto (el pago pudo registrarse o no: solo se reintenta el MISMO pedido), con o sin conexión. */
  envio: Pick<FormularioConReintento<unknown>, "enviando" | "incierto" | "enLinea" | "reintentar">;
  /** Ya salió bien y la pantalla está navegando a la ficha. */
  navegando: boolean;
  alCancelar: () => void;
  /** El aviso de la caja en negativo: con él activo, los botones son «Corregir» y «Registrar igual». */
  aviso?: Pick<
    AvisoDeEfectivoNegativo,
    "activo" | "corregir" | "textoDeCorregir" | "textoDeRegistrarIgual"
  >;
  textos: Pick<
    TextosDeCuenta,
    "cancelar" | "guardar" | "reintentar" | "verificando" | "noSePuedeEnviar"
  >;
}>;

/**
 * Los tres botones del pie del panel de pago: «Cancelar», «Reintentar» (solo con el envío incierto: manda el mismo pedido con la misma clave) y «Guardar» (apagado sin conexión o mientras se verifica, con su motivo). Los textos son los ya aprobados
 * de conexión y de error. Previene: guardar OTRO pedido con la clave de uno que quizá ya se registró, y un «Guardar» que se pierde sin red.
 */
export function BotonesDeGuardarConReintento({
  listo,
  envio,
  navegando,
  alCancelar,
  textos,
  aviso,
}: PropsDeBotonesDeGuardarConReintento) {
  const { incierto, enLinea } = envio;
  return (
    <>
      <Boton variante="secundaria" alTocar={aviso?.activo ? aviso.corregir : alCancelar}>
        {aviso?.activo ? aviso.textoDeCorregir : textos.cancelar}
      </Boton>
      {incierto ? (
        <Boton
          variante="secundaria"
          alTocar={envio.reintentar}
          deshabilitado={envio.enviando || !enLinea}
        >
          {textos.reintentar}
        </Boton>
      ) : null}
      <Boton
        tipo="submit"
        enviando={envio.enviando || navegando}
        deshabilitado={!listo || incierto || !enLinea}
        motivo={!enLinea ? textos.noSePuedeEnviar : incierto ? textos.verificando : undefined}
      >
        {aviso?.activo ? aviso.textoDeRegistrarIgual : textos.guardar}
      </Boton>
    </>
  );
}
