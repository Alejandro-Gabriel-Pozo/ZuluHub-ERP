"use client";

import { Boton } from "../../componentes/Boton.cliente";
import { useSinConfirmar } from "../../patrones/pendientes-de-confirmar";
import { useEnLinea } from "../../patrones/useEnLinea";
import { rotuloDeSinConfirmar } from "../../patrones/rotulo-de-sin-confirmar";
import estilos from "./PantallaDeLaMesa.module.css";

export type PropsDeAccionesDeLaMesa = Readonly<{
  textos: Readonly<{
    cobrar: string;
    enviarAntesDeCobrar: string;
    pedirAntesDeCobrar: string;
    liberar: string;
    cambiarDeMesa: string;
  }>;
  /** Una acción está en vuelo: ninguna otra sale. */
  ocupado: boolean;
  /** «Cobrar» se ofrece solo a quien puede (ayuda: el servidor decide). */
  puedeCobrar: boolean;
  /** «Cobrar» queda apagado mientras haya platos para enviar o que esperan, sin platos o sin un total en pesos. */
  cobrarApagado: boolean;
  /** Hay platos «Para enviar»: junto a «Cobrar» apagado se lee qué hacer (DEC-SAL-017). Los otros motivos (sin platos, sin total en pesos) siguen sin texto. */
  faltaEnviar: boolean;
  /** Hay platos en espera: si no falta enviar, se lee que hay que pedirlos o sacarlos (DEC-SAL-020). */
  faltaPedir: boolean;
  /** La cuenta que se cobra: con algo suyo sin confirmar, «Cobrar» es «Sin confirmar» y vuelve a la hoja (DEC-VEN-171). */
  cuentaId: string | null;
  alCobrar: () => void;
  /** «Liberar mesa» solo en una mesa sin platos. */
  sinPlatos: boolean;
  alLiberar: () => void;
  /** «Cambiar de mesa» solo a quien puede. */
  puedeCambiarDeMesa: boolean;
  alCambiarDeMesa: () => void;
}>;

/** Las acciones de la mesa con cuenta (SAL-B y SAL-D): «Cobrar», «Liberar mesa» y «Cambiar de mesa». Sin textos propios: todos llegan resueltos. */
export function AccionesDeLaMesa({
  textos,
  ocupado,
  puedeCobrar,
  cobrarApagado,
  faltaEnviar,
  faltaPedir,
  cuentaId,
  alCobrar,
  sinPlatos,
  alLiberar,
  puedeCambiarDeMesa,
  alCambiarDeMesa,
}: PropsDeAccionesDeLaMesa) {
  const sinConfirmar = useSinConfirmar(cuentaId);
  // Volver a la hoja es ir a otra página: sin conexión daría la del navegador y se perdería lo sin confirmar, igual que «Volver» (DEC-VEN-171).
  const enLinea = useEnLinea();
  return (
    <div className={estilos["acciones"]}>
      {puedeCobrar ? (
        <Boton
          deshabilitado={ocupado || (sinConfirmar ? !enLinea : cobrarApagado)}
          motivo={
            sinConfirmar
              ? undefined
              : faltaEnviar
                ? textos.enviarAntesDeCobrar
                : faltaPedir
                  ? textos.pedirAntesDeCobrar
                  : undefined
          }
          alTocar={alCobrar}
        >
          {sinConfirmar ? rotuloDeSinConfirmar() : textos.cobrar}
        </Boton>
      ) : null}
      {sinPlatos ? (
        <Boton variante="secundaria" deshabilitado={ocupado} alTocar={alLiberar}>
          {textos.liberar}
        </Boton>
      ) : null}
      {puedeCambiarDeMesa ? (
        <Boton variante="secundaria" deshabilitado={ocupado} alTocar={alCambiarDeMesa}>
          {textos.cambiarDeMesa}
        </Boton>
      ) : null}
    </div>
  );
}
