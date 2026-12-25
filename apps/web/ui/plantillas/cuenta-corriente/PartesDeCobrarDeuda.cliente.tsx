"use client";

import { useId, type ReactNode } from "react";
import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { Insignia } from "../../componentes/Insignia";
import { formatearImporte } from "../../patrones/formato-fiscal";
import estilos from "./CuentaCorriente.module.css";
import {
  nombreDeLaDeuda,
  type HojaDeCobrarDeuda,
  type RepartoMostrado,
} from "./modelo-de-cobrar-deuda";
import { SIN_DATO } from "./modelo-de-cuenta-corriente";
import { RUTA_DE_COBRAR_DEUDA } from "./rutas-de-cuenta-corriente";
import type { TextosDeCobrarDeuda } from "./textos-de-cobrar-deuda";
import type { CobroEncontrado, DeudaCobrada, ElCobro } from "./tipos-de-cobrar-deuda";
import { useCobroDeDeuda } from "./useCobroDeDeuda.cliente";

/** El envío de la pantalla: el cobro y la pregunta «¿entró?», con la clave que se conserva. */
export function useEnvioDeLaDeuda(p: {
  intentoDe: string;
  clienteId: string;
  cobrar: (pedido: unknown) => Promise<Respuesta<DeudaCobrada>>;
  buscarElCobro: (pedido: unknown) => Promise<Respuesta<ElCobro>>;
  esperaEntreVerificacionesMs: number | undefined;
}) {
  const envio = useCobroDeDeuda<DeudaCobrada | CobroEncontrado>({
    intentoDe: p.intentoDe,
    mandar: p.cobrar,
    preguntar: async (claveIdempotencia) => {
      const r = await p.buscarElCobro({ claveIdempotencia, clienteId: p.clienteId });
      if (!r.ok) return r;
      return {
        ok: true,
        dato: r.dato.entro ? { entro: true, valor: r.dato } : { entro: false },
      };
    },
    esperaEntreVerificacionesMs: p.esperaEntreVerificacionesMs,
  });
  const deudaCambio =
    envio.estado.tipo === "rechazado" && envio.estado.rechazo.codigo === "VENTAS_DEUDA_CAMBIO";
  return { envio, deudaCambio };
}

export function Recibo({
  textos,
  children,
}: Readonly<{ textos: TextosDeCobrarDeuda; children: ReactNode }>) {
  return (
    <div className={estilos["cuerpo"]} role="status">
      <div className={estilos["encabezado"]}>
        <Insignia tono="exito">{textos.registrado}</Insignia>
      </div>
      {children}
      <div className={estilos["acciones"]}>
        <EnlaceDeAccion href={RUTA_DE_COBRAR_DEUDA}>{textos.titulo}</EnlaceDeAccion>
      </div>
    </div>
  );
}

/** «Cómo se reparte»: lo que el servidor dijo que irá a cada deuda, antes de confirmar. */
export function VistaDelReparto({
  hoja,
  vista,
  textos,
}: Readonly<{ hoja: HojaDeCobrarDeuda; vista: RepartoMostrado; textos: TextosDeCobrarDeuda }>) {
  const idDelTitulo = useId();
  const deudas = new Map(hoja.deudas.map((d) => [d.cargoId, d]));
  return (
    <section>
      <h2 id={idDelTitulo}>{textos.reparto}</h2>
      {/* La tabla se desliza sola (no la página): la zona recibe el foco para moverla con el teclado y se nombra con su título. */}
      <div
        className={estilos["contenedorDeTabla"]}
        role="region"
        aria-labelledby={idDelTitulo}
        tabIndex={0}
      >
        <table className={estilos["tabla"]}>
          <thead>
            <tr>
              <th scope="col">{textos.movimiento}</th>
              <th scope="col" className={estilos["numerica"]}>
                {textos.falta}
              </th>
              <th scope="col" className={estilos["numerica"]}>
                {textos.seImputa}
              </th>
            </tr>
          </thead>
          <tbody>
            {vista.imputaciones.map((i) => {
              const deuda = deudas.get(i.cargoId);
              return (
                <tr key={i.cargoId}>
                  <td>{deuda === undefined ? SIN_DATO : nombreDeLaDeuda(deuda, textos)}</td>
                  <td className={estilos["numerica"]}>
                    {deuda === undefined ? SIN_DATO : formatearImporte(deuda.falta.monto)}
                  </td>
                  <td className={estilos["numerica"]}>{formatearImporte(i.importe.monto)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
