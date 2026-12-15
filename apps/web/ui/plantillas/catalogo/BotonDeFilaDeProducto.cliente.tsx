"use client";

import type { ReactNode } from "react";
import { useEnvioDeFormulario } from "../../patrones/EnvioDeFormulario.cliente";
import estilos from "./PantallasDeSecciones.module.css";

export type PropsDeBotonDeFilaDeProducto = Readonly<{
  /** El nombre con el que viaja el toque (`CAMPO_DE_QUITAR` o `CAMPO_DE_AGREGAR`); su valor es el id del producto tocado. */
  campo?: string | undefined;
  valor?: string | undefined;
  /** Si la persona no puede (sin permiso, o el producto falta completarlo): solo una ayuda, el guard decide (DEC-0346). */
  apagado: boolean;
  /** `enlace` para «Quitar» (texto suelto a la derecha de la fila); `fila` para un candidato (toda la fila es el botón); `boton` para «No ofrecer hoy» / «Volver a ofrecer» (botón secundario de la fila). */
  forma: "enlace" | "fila" | "boton";
  /** Una acción propia del botón (`formAction`): «No ofrecer hoy» manda a SU acción y no a la del formulario («Quitar»); el producto y el estado van por el cierre (con una función en `formAction` React no manda el `name` y `value` del botón). Sin ella, envía el formulario. */
  accion?: (() => void) | undefined;
  /** El `id` del botón: lo necesita quien lo nombra con `etiquetadoPor` (el nombre accesible incluye al propio botón). */
  id?: string | undefined;
  /** Los ids que nombran al botón para el lector de pantalla (`aria-labelledby`): «No ofrecer hoy» + el nombre del producto, sin armar un texto nuevo. */
  etiquetadoPor?: string | undefined;
  /** El nombre accesible, si el texto visible solo no alcanza para distinguir la fila («Quitar Cortado»). */
  etiqueta?: string | undefined;
  children: ReactNode;
}>;

/**
 * Un botón de envío que lleva el id del producto tocado en su `name`/`value` (no es un campo de entrada). Mientras la acción corre ignora el segundo toque (sin `disabled`, para no perder el foco),
 * así el doble toque no manda dos pedidos; lo que evita el duplicado de verdad es la regla de repetición del caso de uso (`editarProducto` repetido es éxito sin escribir). Hay uno por producto en
 * un solo formulario.
 */
export function BotonDeFilaDeProducto({
  campo,
  valor,
  apagado,
  forma,
  accion,
  id,
  etiquetadoPor,
  etiqueta,
  children,
}: PropsDeBotonDeFilaDeProducto) {
  const enviando = useEnvioDeFormulario();
  return (
    <button
      type="submit"
      id={id}
      className={
        estilos[forma === "enlace" ? "quitar" : forma === "boton" ? "ofrecer" : "candidato"]
      }
      aria-labelledby={etiquetadoPor}
      formAction={accion}
      name={campo}
      value={valor}
      aria-label={etiqueta}
      disabled={apagado}
      aria-disabled={enviando ? "true" : undefined}
      onClick={(evento) => {
        if (enviando) evento.preventDefault();
      }}
    >
      {children}
    </button>
  );
}
