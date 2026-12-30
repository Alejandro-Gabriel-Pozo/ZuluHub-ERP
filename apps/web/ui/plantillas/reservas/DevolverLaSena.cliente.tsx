"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { Aviso } from "../../componentes/Aviso";
import { Boton } from "../../componentes/Boton.cliente";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { Selector } from "../../componentes/Selector";
import { Texto } from "../../primitivas/Texto";
import { HojaDeDevolverElIngreso } from "../caja/HojaDeDevolverElIngreso.cliente";
import type { MedioDelIngreso } from "../caja/modelo-de-ingreso-de-dinero";
import estilos from "./Reserva.module.css";

export type CajaParaDevolver = Readonly<{ cajaId: string; etiqueta: string }>;

export type TextosDeDevolverLaSena = Readonly<{
  caja: string;
  sinElegirCaja: string;
  sinCaja: string;
  abrirCaja: string;
  cancelar: string;
}>;

/**
 * «Devolver» toda o parte de una seña desde la cuenta de la estadía: la misma hoja con la que Caja devuelve un ingreso, más la caja de la que sale la plata. Se elige solo si hay más de una abierta.
 * La clave es una por intento (doble toque o reintento: UNA sola devolución); el permiso, el tope y el efectivo que no alcanza los decide el servidor.
 */
export function DevolverLaSena({
  cobroId,
  detalle,
  cajas,
  medios,
  textos,
  devolver,
  ofrecida,
  junto,
}: Readonly<{
  cobroId: string;
  /** La fecha y el importe de la seña, como se ven en la lista. */
  detalle: string;
  cajas: readonly CajaParaDevolver[];
  medios: readonly MedioDelIngreso[];
  textos: TextosDeDevolverLaSena;
  devolver: (pedido: unknown) => Promise<Respuesta<unknown>>;
  /** Si hoy se puede devolver. En `false` no hay botón, y una hoja ya abierta sigue mostrando por qué se rechazó. */
  ofrecida: boolean;
  /** Lo demás del renglón («Anular»): se esconde mientras la hoja está abierta. */
  junto?: ReactNode;
}>) {
  const router = useRouter();
  const [abierta, setAbierta] = useState(false);
  const [elegida, setElegida] = useState("");
  const cajaId = cajas.length === 1 ? (cajas[0] as CajaParaDevolver).cajaId : elegida;
  const cerrar = () => {
    setAbierta(false);
  };
  if (!abierta) {
    return (
      <>
        {ofrecida ? (
          <Boton
            variante="secundaria"
            alTocar={() => {
              setAbierta(true);
            }}
          >
            {texto({}, "ventas.ticket.devolver")}
          </Boton>
        ) : null}
        {junto}
      </>
    );
  }
  if (cajas.length === 0) {
    return (
      <div className={estilos["hoja"]}>
        <Aviso tono="aviso">{textos.sinCaja}</Aviso>
        <EnlaceDeAccion variante="secundaria" href="/caja">
          {textos.abrirCaja}
        </EnlaceDeAccion>
        <Boton variante="secundaria" alTocar={cerrar}>
          {textos.cancelar}
        </Boton>
      </div>
    );
  }
  return (
    <div className={estilos["hoja"]}>
      <Texto>{detalle}</Texto>
      <HojaDeDevolverElIngreso
        cajaId={cajaId}
        ingresoId={cobroId}
        medios={medios}
        devolver={devolver}
        alDevolver={() => {
          cerrar();
          router.refresh();
        }}
        alCancelar={cerrar}
        campoAntes={
          cajas.length === 1
            ? undefined
            : (ocupado) => (
                <Selector
                  dato="caja-de-cobro-a-cuenta"
                  etiqueta={textos.caja}
                  textoDeElegir={textos.sinElegirCaja}
                  valor={elegida}
                  alCambiar={setElegida}
                  opciones={cajas.map((c) => ({ valor: c.cajaId, etiqueta: c.etiqueta }))}
                  deshabilitado={ocupado}
                />
              )
        }
      />
    </div>
  );
}

/** «Devolver» a quien no tiene el permiso: apagado y diciendo a quién pedírselo (DEC-PAN-138), como en la lista de ingresos de Caja. */
export function DevolverSinPermiso({ motivo }: Readonly<{ motivo: string }>) {
  return (
    <div className={estilos["hoja"]}>
      <Boton variante="secundaria" deshabilitado motivo={motivo}>
        {texto({}, "ventas.ticket.devolver")}
      </Boton>
    </div>
  );
}
