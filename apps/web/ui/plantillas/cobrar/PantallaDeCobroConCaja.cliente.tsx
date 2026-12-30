"use client";

import { useState, type ComponentProps } from "react";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { Aviso } from "../../componentes/Aviso";
import { Selector } from "../../componentes/Selector";
import { formatearFecha } from "../../patrones/formato-fiscal";
import { useSinConfirmar } from "../../patrones/pendientes-de-confirmar";
import { PantallaDeCobro } from "./PantallaDeCobro.cliente";

/**
 * La hoja de cobro con la caja resuelta (dueño, 29/12/2026, DEC-CAJ-175): con dos abiertas se elige acá; si la de la elegida es de una jornada anterior, se avisa antes de cobrar en qué caja entra la plata.
 * La hoja se arma al elegir la primera caja; cambiar entre cajas conserva lo escrito (los medios son de la empresa y la sucursal, no de la caja). Mientras un cobro está en camino o no se sabe si entró no se puede
 * cambiar: el reintento tiene que ser el mismo pedido con la misma clave.
 */
export function PantallaDeCobroConCaja(props: ComponentProps<typeof PantallaDeCobro>) {
  const { preparado, cobrar, aviso } = props;
  const [elegida, setElegida] = useState("");
  const [enCamino, setEnCamino] = useState(false);
  const sinConfirmar = useSinConfirmar(props.cuentaExistente?.cuentaId ?? null);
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
      key={caja === undefined ? "sin-caja" : "con-caja"}
      eleccion={elegida}
      preparado={
        caja === undefined
          ? preparado
          : { estado: "LISTO", cajaId: caja.cajaId, opciones: caja.opciones }
      }
      cobrar={async (pedido) => {
        setEnCamino(true);
        // Si lanza (red cortada) o vuelve un error inesperado, no se sabe si entró: queda en camino y la caja no se cambia hasta saberlo.
        const respuesta = await cobrar(pedido);
        if (respuesta.ok || respuesta.error.presentacion !== "INESPERADO") setEnCamino(false);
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
              deshabilitado={enCamino || sinConfirmar}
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
