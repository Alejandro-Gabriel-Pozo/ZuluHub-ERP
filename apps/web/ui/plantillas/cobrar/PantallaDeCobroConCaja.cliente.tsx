"use client";

import { useState, type ComponentProps } from "react";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { Aviso } from "../../componentes/Aviso";
import { Selector } from "../../componentes/Selector";
import { formatearFecha } from "../../patrones/formato-fiscal";
import { PantallaDeCobro } from "./PantallaDeCobro.cliente";

/**
 * La hoja de cobro con la caja resuelta (dueño, 29/12/2026, DEC-CAJ-175): con dos abiertas se elige acá; si la de la elegida es de una jornada anterior, se avisa antes de cobrar en qué caja entra la plata.
 * Cambiar de caja arma la hoja de nuevo (sus medios son otros). Mientras un cobro está en camino o sin respuesta no se puede cambiar: el reintento tiene que ser el mismo pedido.
 */
export function PantallaDeCobroConCaja(props: ComponentProps<typeof PantallaDeCobro>) {
  const { preparado, cobrar, aviso } = props;
  const [elegida, setElegida] = useState("");
  const [enCamino, setEnCamino] = useState(false);
  const cajas = preparado.estado === "ELEGIR_CAJA" ? preparado.cajas : [];
  const caja = cajas.find((c) => c.cajaId === elegida);
  const deOtraJornada =
    preparado.estado === "LISTO"
      ? preparado.deOtraJornada
      : caja === undefined || caja.fechaAnterior === null
        ? undefined
        : { nombre: caja.nombre, fecha: caja.fechaAnterior };
  return (
    <PantallaDeCobro
      {...props}
      key={elegida}
      preparado={
        caja === undefined
          ? preparado
          : { estado: "LISTO", cajaId: caja.cajaId, opciones: caja.opciones }
      }
      cobrar={async (pedido) => {
        setEnCamino(true);
        // Si lanza (red cortada) queda en camino: la caja no se cambia hasta saber cómo terminó.
        const respuesta = await cobrar(pedido);
        setEnCamino(false);
        return respuesta;
      }}
      aviso={
        <>
          {cajas.length === 0 ? null : (
            <Selector
              dato="caja-del-cobro"
              etiqueta={texto({}, "caja.pantalla.titulo")}
              nombre="cajaDelCobro"
              valor={elegida}
              alCambiar={setElegida}
              textoDeElegir={texto({}, "catalogo.dato.sin_elegir")}
              opciones={cajas.map((c) => ({ valor: c.cajaId, etiqueta: c.nombre }))}
              deshabilitado={enCamino}
            />
          )}
          {deOtraJornada === undefined ? null : (
            <Aviso tono="aviso">
              {texto({}, "ventas.cobro.caja_de_otra_jornada", {
                caja: deOtraJornada.nombre,
                fecha: formatearFecha(deOtraJornada.fecha),
              })}
            </Aviso>
          )}
          {aviso}
        </>
      }
    />
  );
}
