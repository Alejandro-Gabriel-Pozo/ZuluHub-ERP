"use client";

import { useState } from "react";
import { Boton } from "../../componentes/Boton.cliente";
import { Insignia } from "../../componentes/Insignia";
import { BotonDeEnvio } from "../../patrones/BotonDeEnvio.cliente";
import {
  FormularioDeAccion,
  type AccionDeFormulario,
} from "../../patrones/FormularioDeAccion.cliente";
import { useEsperaTrasElAviso } from "../../patrones/useEsperaTrasElAviso";
import type { EstadoDeProductoArmado } from "./modelo-de-estado-de-producto";

export type PropsDeEstadoDeLaFichaDeProducto = Readonly<{
  estado: EstadoDeProductoArmado;
  /** `cambiarElEstadoDelProductoAccion` con el producto y el estado que se quiere ya ligados (`bind`): ni el id ni el estado viajan en un campo. */
  accion: AccionDeFormulario;
}>;

/**
 * «Desactivar» / «Reactivar» un producto, de su ficha: la marca «Desactivado» si lo está y el botón que pide el estado contrario. No valida nada: las condiciones (existencia, conteo abierto) y el
 * permiso los decide el servidor, y su motivo sale debajo del botón con el patrón común. Mientras envía no se puede volver a tocar; repetirlo no duplica ni deshace (la acción fija un estado, no
 * alterna). Sin permiso el botón sale apagado. El botón contrario aparece en el mismo lugar, así que justo después de un cambio los toques no cuentan (decisión 171): un toque de más no lo deshace.
 */
export function EstadoDeLaFichaDeProducto({ estado, accion }: PropsDeEstadoDeLaFichaDeProducto) {
  const [visto, setVisto] = useState<{ pide: boolean; cambio: object | null }>({
    pide: estado.activoPedido,
    cambio: null,
  });
  if (visto.pide !== estado.activoPedido) {
    setVisto({ pide: estado.activoPedido, cambio: { pide: estado.activoPedido } });
  }
  const recienCambiado = useEsperaTrasElAviso(visto.cambio);
  return (
    <div
      onClickCapture={(evento) => {
        if (!recienCambiado()) return;
        evento.preventDefault();
        evento.stopPropagation();
      }}
    >
      <FormularioDeAccion
        // Con otro estado, otra acción: la clave renueva el formulario (y descarta el error de la acción anterior).
        key={String(estado.activoPedido)}
        accion={accion}
      >
        {estado.marca === null ? null : <Insignia tono="aviso">{estado.marca}</Insignia>}
        {estado.puede ? (
          <BotonDeEnvio variante="secundaria">{estado.boton}</BotonDeEnvio>
        ) : (
          <Boton variante="secundaria" deshabilitado>
            {estado.boton}
          </Boton>
        )}
      </FormularioDeAccion>
    </div>
  );
}
