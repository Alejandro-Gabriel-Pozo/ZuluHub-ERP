"use client";

import { useState } from "react";
import { Boton } from "../../componentes/Boton.cliente";
import { ConfirmarVentaACero } from "../venta/ConfirmarVentaACero.cliente";
import type { TextosDeCobrar } from "./textos-de-cobrar";

/**
 * «Cobrar» de la hoja de cobro. Una cuenta que ya existe (la mesa) con total $ 0 no tiene nada que cobrar: se cierra igual, después del aviso de la venta a $ 0 (dueño, DEC-VEN-192). El envío es el mismo
 * del cobro (su clave no cambia al repetir), así que un doble toque o un reintento no cierran dos veces ni descuentan stock dos veces.
 */
export function BotonDeCobrar({
  totalACero,
  textos,
  deshabilitado,
  motivo,
  enviando,
  sinConexion,
  alCobrar,
}: Readonly<{
  /** El total (texto decimal) cuando hay que avisar que se cierra en cero; `null` si hay algo que cobrar. */
  totalACero: string | null;
  textos: TextosDeCobrar;
  deshabilitado: boolean;
  motivo: string | undefined;
  enviando: boolean;
  /** El motivo si no hay conexión: «Confirmar» del aviso queda apagado, como en la venta rápida. */
  sinConexion: string | undefined;
  alCobrar: () => void;
}>) {
  const [avisando, setAvisando] = useState(false);
  return (
    <>
      <Boton
        ancho="completo"
        deshabilitado={deshabilitado}
        motivo={motivo}
        enviando={enviando}
        textoEnviando={textos.enviando}
        alTocar={
          totalACero === null
            ? alCobrar
            : () => {
                setAvisando(true);
              }
        }
      >
        {textos.cobrar}
      </Boton>
      {avisando && totalACero !== null ? (
        <ConfirmarVentaACero
          total={totalACero}
          lineasACero={[]}
          textos={textos}
          alConfirmar={() => {
            setAvisando(false);
            alCobrar();
          }}
          alCancelar={() => {
            setAvisando(false);
          }}
          ocupado={enviando}
          bloqueado={sinConexion !== undefined}
          motivo={sinConexion}
        />
      ) : null}
    </>
  );
}
