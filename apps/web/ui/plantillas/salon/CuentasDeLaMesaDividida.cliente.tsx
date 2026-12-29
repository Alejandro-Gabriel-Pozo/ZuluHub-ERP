"use client";

import type { ReactNode } from "react";
import { Boton } from "../../componentes/Boton.cliente";
import type { CuentaHijaArmada } from "./modelo-de-dividir";
import { useCuentasSinConfirmar } from "../../patrones/pendientes-de-confirmar";
import { useEnLinea } from "../../patrones/useEnLinea";
import { rotuloDeSinConfirmar } from "../../patrones/rotulo-de-sin-confirmar";
import estilos from "./PantallaDeLaMesa.module.css";
import type { TextosDeDividir } from "./textos-de-dividir";

export type PropsDeCuentasDeLaMesaDividida = Readonly<{
  cuentas: readonly CuentaHijaArmada[];
  textos: Pick<TextosDeDividir, "pendiente" | "cobrada" | "cobrar">;
  /** «Cobrar» se ofrece solo a quien puede (ayuda: el servidor decide). */
  puedeCobrar: boolean;
  /** La línea que se lee junto a «Cobrar» apagado cuando falta enviar (DEC-SAL-017). */
  enviarAntesDeCobrar: string;
  /** La que se lee cuando lo único que falta son los platos en espera (DEC-SAL-020). */
  pedirAntesDeCobrar: string;
  /** La cuenta que se está operando: sus platos se ven abajo, con sus acciones, y acá no se repiten. */
  elegida: string | null;
  ocupado: boolean;
  alCobrar: (cuenta: CuentaHijaArmada) => void;
  /** «Imprimir cuenta» de esa cuenta, junto a «Cobrar» (lo arma quien usa la lista). */
  imprimir: (cuenta: CuentaHijaArmada) => ReactNode;
}>;

const faltaEnviar = (c: CuentaHijaArmada): boolean => !c.cobrada && c.hayParaEnviar;

/**
 * Las cuentas de una mesa dividida (SAL-E2, S9): «Cuenta N · importe · Pendiente» o «Cobrada», y «Cobrar» en cada una que está lista (sin cobrar y con todos sus platos enviados); con platos «Para enviar», apagado y con lo que hay que hacer; solo en espera, apagado con que hay que pedirlos o sacarlos. Cada cuenta se
 * cobra sola, con su ticket; al cobrar la última la mesa queda libre. Sin textos propios: todos llegan resueltos.
 */
export function CuentasDeLaMesaDividida({
  cuentas,
  textos,
  puedeCobrar,
  enviarAntesDeCobrar,
  pedirAntesDeCobrar,
  elegida,
  ocupado,
  alCobrar,
  imprimir,
}: PropsDeCuentasDeLaMesaDividida) {
  const pendientes = useCuentasSinConfirmar();
  // «Sin confirmar» va a otra página: sin conexión se apaga, igual que «Volver» (DEC-VEN-171).
  const enLinea = useEnLinea();
  return (
    <ul className={estilos["cuentas"]}>
      {cuentas.map((c) => (
        <li key={c.cuentaId} className={estilos["plato"]}>
          <span className={estilos["datos"]}>
            {c.titulo}
            {c.importe === null ? "" : ` · ${c.importe}`}
            {` · ${c.cobrada ? textos.cobrada : textos.pendiente}`}
          </span>
          {puedeCobrar && (c.cobrable || faltaEnviar(c) || (!c.cobrada && c.hayEnEspera)) ? (
            <Boton
              deshabilitado={ocupado || (pendientes.has(c.cuentaId) ? !enLinea : !c.cobrable)}
              motivo={
                pendientes.has(c.cuentaId)
                  ? undefined
                  : faltaEnviar(c)
                    ? enviarAntesDeCobrar
                    : !c.cobrada && c.hayEnEspera
                      ? pedirAntesDeCobrar
                      : undefined
              }
              alTocar={() => {
                alCobrar(c);
              }}
            >
              {pendientes.has(c.cuentaId) ? rotuloDeSinConfirmar() : textos.cobrar}
            </Boton>
          ) : null}
          {c.cobrada || c.platos.length === 0 ? null : imprimir(c)}
          {c.platos.length === 0 || c.cuentaId === elegida ? null : (
            <ul className={`${estilos["cuentas"]} ${estilos["detalle"]}`}>
              {c.platos.map((p) => (
                <li key={p.id} className={estilos["datos"]}>
                  <span>
                    {p.nombre}
                    {p.importe === null ? "" : ` · ${p.importe}`}
                  </span>
                  {p.nota === "" ? null : <span className={estilos["nota"]}>{p.nota}</span>}
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ul>
  );
}
