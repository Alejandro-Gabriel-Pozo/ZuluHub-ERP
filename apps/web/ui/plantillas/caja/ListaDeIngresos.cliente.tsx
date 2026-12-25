"use client";

import { useId, useState } from "react";
import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { Boton } from "../../componentes/Boton.cliente";
import { Insignia } from "../../componentes/Insignia";
import { formatearImporte } from "../../patrones/formato-fiscal";
import { HojaDeAnularElIngreso } from "./HojaDeAnularElIngreso.cliente";
import { HojaDeDevolverElIngreso } from "./HojaDeDevolverElIngreso.cliente";
import {
  mediosDelIngresoListado,
  tieneDevoluciones,
  tieneEfectivo,
  type IngresoListado,
  type MedioDelIngreso,
} from "./modelo-de-ingreso-de-dinero";
import { usePermisoDeDevolver } from "../../patrones/PermisoDeDevolver.cliente";
import estilos from "./PantallaDeCaja.module.css";
import { useFocoAlCerrarLaHoja } from "./useFocoAlCerrarLaHoja";

/**
 * Los ingresos de la sesión abierta, cada uno con «Devolver» y «Anular» (el anulado queda visible, marcado, sin ninguno de los dos), y lo devuelto cuando hubo. Quién puede y si todavía se puede lo decide
 * el servidor al enviar. Sin ingresos no se dibuja nada.
 */
export function ListaDeIngresos({
  cajaId,
  medios,
  ingresos,
  anular,
  devolver,
  alCambiar,
  motivoYaEscritoEn,
}: Readonly<{
  cajaId: string;
  medios: readonly MedioDelIngreso[];
  ingresos: readonly IngresoListado[];
  anular: (pedido: unknown) => Promise<Respuesta<unknown>>;
  devolver: (pedido: unknown) => Promise<Respuesta<unknown>>;
  /** Se anuló o se devolvió: quien la usa vuelve a leer. */
  alCambiar: () => void;
  /** El id del motivo que ya se escribió arriba (el resultado recién registrado): la lista no lo repite y sus botones se describen con él. */
  motivoYaEscritoEn?: string | undefined;
}>) {
  const [abierta, setAbierta] = useState<Readonly<{
    id: string;
    hoja: "anular" | "devolver";
  }> | null>(null);
  const permisoDeDevolver = usePermisoDeDevolver();
  const foco = useFocoAlCerrarLaHoja();
  const idPropio = useId();
  const idDelMotivo = motivoYaEscritoEn ?? idPropio;
  if (ingresos.length === 0) return null;
  const cerrar = () => {
    setAbierta(null);
  };
  const hecho = () => {
    cerrar();
    alCambiar();
  };
  // El motivo se escribe una vez, al pie de la tarjeta del primer ingreso sin anular y sin hoja abierta (pegado a la hoja se leía como de ella; arriba de la lista se leía como si fuera del formulario); con varias cajas solo se ve el de la primera (la hoja de estilo).
  const motivo = permisoDeDevolver.motivo;
  const primero = ingresos.find((i) => !i.anulado && i.id !== abierta?.id)?.id;
  return (
    <ul className={estilos["lista"]} aria-label={texto({}, "caja.ingreso.titulo")}>
      {ingresos.map((ingreso) => (
        <li
          key={ingreso.id}
          ref={foco.tarjeta(ingreso.id)}
          tabIndex={-1}
          className={estilos["tarjeta"]}
        >
          <div className={estilos["renglon"]}>
            <span className={estilos["suave"]}>{mediosDelIngresoListado(ingreso)}</span>
            <span className={estilos["importe"]}>{formatearImporte(ingreso.importe.monto)}</span>
          </div>
          <div className={estilos["suave"]}>
            {[ingreso.concepto, ingreso.quienPago].filter(Boolean).join(" · ")}
          </div>
          {tieneDevoluciones(ingreso) ? (
            <div className={estilos["renglon"]}>
              <span className={estilos["suave"]}>{texto({}, "caja.movimiento.devolucion")}</span>
              <span className={estilos["importe"]}>{formatearImporte(ingreso.devuelto.monto)}</span>
            </div>
          ) : null}
          {ingreso.quienPago === null ? (
            <Insignia tono="aviso">{texto({}, "caja.salida.sin_identificar")}</Insignia>
          ) : null}
          {ingreso.anulado ? (
            <Insignia tono="aviso">{texto({}, "caja.estado.anulado")}</Insignia>
          ) : abierta?.id !== ingreso.id ? (
            <div className={estilos["botones"]}>
              <Boton
                variante="secundaria"
                deshabilitado={!permisoDeDevolver.permitida}
                descritoPor={motivo === null ? undefined : idDelMotivo}
                alTocar={() => {
                  setAbierta({ id: ingreso.id, hoja: "devolver" });
                }}
              >
                {texto({}, "ventas.ticket.devolver")}
              </Boton>
              <Boton
                variante="secundaria"
                // Anular un ingreso en efectivo pide el mismo permiso que devolver (DEC-CAJ-143).
                deshabilitado={!permisoDeDevolver.permitida && tieneEfectivo(ingreso)}
                descritoPor={motivo !== null && tieneEfectivo(ingreso) ? idDelMotivo : undefined}
                alTocar={() => {
                  setAbierta({ id: ingreso.id, hoja: "anular" });
                }}
              >
                {texto({}, "ventas.ticket.anular")}
              </Boton>
            </div>
          ) : abierta.hoja === "anular" ? (
            <HojaDeAnularElIngreso
              movimientoDeDineroId={ingreso.id}
              anular={anular}
              alAnular={() => {
                foco.alConfirmar(ingreso.id);
                hecho();
              }}
              alCancelar={() => {
                foco.alCancelar(ingreso.id, "anular");
                cerrar();
              }}
            />
          ) : (
            <HojaDeDevolverElIngreso
              cajaId={cajaId}
              ingresoId={ingreso.id}
              medios={medios}
              devolver={devolver}
              alDevolver={() => {
                foco.alConfirmar(ingreso.id);
                hecho();
              }}
              alCancelar={() => {
                foco.alCancelar(ingreso.id, "devolver");
                cerrar();
              }}
            />
          )}
          {motivo !== null && motivoYaEscritoEn === undefined && ingreso.id === primero ? (
            <p id={idDelMotivo} className={estilos["motivoDelPermiso"]} data-motivo-del-permiso>
              {motivo}
            </p>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
