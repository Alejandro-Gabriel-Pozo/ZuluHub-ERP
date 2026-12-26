"use client";

import { useEffect, useRef, useState } from "react";
import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { Aviso } from "../../componentes/Aviso";
import { Boton } from "../../componentes/Boton.cliente";
import { formatearImporte } from "../../patrones/formato-fiscal";
import estilos from "./CuentaCorriente.module.css";
import { SIN_DATO } from "./modelo-de-cuenta-corriente";
import { avisoDeCobroReciente, type TextosDeCobrarDeuda } from "./textos-de-cobrar-deuda";
import type { RecienCobrado } from "./tipos-de-cobrar-deuda";

/**
 * El paso previo de «Cobrar» (DEC-CCL-034): pregunta al servidor si a este cliente se le cobró recién; si sí, lo avisa y espera «Sí, cobrar» o «No, volver»; si no (o si no se pudo preguntar), cobra.
 * Avisa, no traba: el cobro lo siguen protegiendo el tope, la deuda releída y la clave del intento.
 */
export function useAvisoDeCobroReciente(p: {
  clienteId: string;
  cobroReciente: (pedido: unknown) => Promise<Respuesta<RecienCobrado>>;
  enviar: (pedido: Readonly<Record<string, unknown>>) => void;
}) {
  const [pendiente, setPendiente] = useState<Readonly<{
    pedido: Readonly<Record<string, unknown>>;
    cobro: NonNullable<RecienCobrado["cobro"]>;
  }> | null>(null);
  const [preguntando, setPreguntando] = useState(false);
  const enVuelo = useRef(false);

  const cobrar = (pedido: Readonly<Record<string, unknown>>) => {
    if (enVuelo.current) return;
    enVuelo.current = true;
    setPreguntando(true);
    void p
      .cobroReciente({ clienteId: p.clienteId })
      .then(
        (r) => (r.ok ? r.dato.cobro : null),
        () => null,
      )
      .then((cobro) => {
        enVuelo.current = false;
        setPreguntando(false);
        if (cobro === null) p.enviar(pedido);
        else setPendiente({ pedido, cobro });
      });
  };

  return {
    cobrar,
    preguntando,
    pendiente,
    confirmar: () => {
      if (pendiente === null) return;
      setPendiente(null);
      p.enviar(pendiente.pedido);
    },
    volver: () => {
      setPendiente(null);
    },
  };
}

export function AvisoDeCobroReciente({
  aviso,
  nombre,
  textos,
}: Readonly<{
  aviso: ReturnType<typeof useAvisoDeCobroReciente>;
  nombre: string | null;
  textos: TextosDeCobrarDeuda;
}>) {
  // El foco va al aviso al aparecer, para que se lea y el teclado siga ahí.
  const referencia = useRef<HTMLDivElement>(null);
  const abierto = aviso.pendiente !== null;
  useEffect(() => {
    if (abierto) referencia.current?.focus();
  }, [abierto]);
  if (aviso.pendiente === null) return null;
  const { importe, minutos } = aviso.pendiente.cobro;
  return (
    <div ref={referencia} tabIndex={-1} className={estilos["cuerpo"]}>
      <Aviso tono="aviso">
        {avisoDeCobroReciente(nombre ?? SIN_DATO, formatearImporte(importe.monto), minutos)}
      </Aviso>
      <div className={estilos["acciones"]}>
        <Boton variante="secundaria" alTocar={aviso.volver}>
          {textos.noVolver}
        </Boton>
        <Boton alTocar={aviso.confirmar}>{textos.siCobrar}</Boton>
      </div>
    </div>
  );
}
