"use client";

import { useState } from "react";
import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { Boton } from "../../componentes/Boton.cliente";
import { Insignia } from "../../componentes/Insignia";
import { formatearImporte } from "../../patrones/formato-fiscal";
import { HojaDeAnularElIngreso } from "./HojaDeAnularElIngreso.cliente";
import { mediosDelIngresoListado, type IngresoListado } from "./modelo-de-ingreso-de-dinero";
import estilos from "./PantallaDeCaja.module.css";

/**
 * Los ingresos de la sesión abierta, cada uno con «Anular» (el anulado queda visible, marcado): así se puede anular aunque se haya salido de la pantalla. Quién puede y si todavía se puede lo decide el
 * servidor al enviar. Sin ingresos no se dibuja nada.
 */
export function ListaDeIngresos({
  ingresos,
  anular,
  alAnular,
}: Readonly<{
  ingresos: readonly IngresoListado[];
  anular: (pedido: unknown) => Promise<Respuesta<unknown>>;
  alAnular: () => void;
}>) {
  const [anulando, setAnulando] = useState<string | null>(null);
  if (ingresos.length === 0) return null;
  return (
    <ul aria-label={texto({}, "caja.ingreso.titulo")}>
      {ingresos.map((ingreso) => (
        <li key={ingreso.id} className={estilos["tarjeta"]}>
          <div className={estilos["renglon"]}>
            <span className={estilos["suave"]}>{mediosDelIngresoListado(ingreso)}</span>
            <span className={estilos["importe"]}>{formatearImporte(ingreso.importe.monto)}</span>
          </div>
          <div className={estilos["suave"]}>
            {[ingreso.concepto, ingreso.quienPago].filter(Boolean).join(" · ")}
          </div>
          {ingreso.quienPago === null ? (
            <Insignia tono="aviso">{texto({}, "caja.salida.sin_identificar")}</Insignia>
          ) : null}
          {ingreso.anulado ? (
            <Insignia tono="aviso">{texto({}, "caja.estado.anulado")}</Insignia>
          ) : anulando === ingreso.id ? (
            <HojaDeAnularElIngreso
              movimientoDeDineroId={ingreso.id}
              anular={anular}
              alAnular={() => {
                setAnulando(null);
                alAnular();
              }}
              alCancelar={() => {
                setAnulando(null);
              }}
            />
          ) : (
            <div className={estilos["botones"]}>
              <Boton
                variante="secundaria"
                alTocar={() => {
                  setAnulando(ingreso.id);
                }}
              >
                {texto({}, "ventas.ticket.anular")}
              </Boton>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
