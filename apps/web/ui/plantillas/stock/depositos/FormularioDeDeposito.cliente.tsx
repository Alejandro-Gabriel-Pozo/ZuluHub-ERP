"use client";

import { useState } from "react";
import { Boton } from "../../../componentes/Boton.cliente";
import { Campo } from "../../../componentes/Campo";
import { Casilla } from "../../../componentes/Casilla";
import { Selector } from "../../../componentes/Selector";
import { BotonDeEnvio } from "../../../patrones/BotonDeEnvio.cliente";
import {
  FormularioDeAccion,
  type AccionDeFormulario,
} from "../../../patrones/FormularioDeAccion.cliente";
import { USO_DE_VENTA } from "./modelo-de-depositos";
import estilos from "./FormularioDeDeposito.module.css";

export type PropsDeFormularioDeDeposito = Readonly<{
  /** La acción de servidor con el identificador del alta ya ligado (`bind`): lo genera la página al abrir el formulario, así repetir el envío no duplica. */
  accion: AccionDeFormulario;
  textos: Readonly<{
    nombre: string;
    uso: string;
    deVenta: string;
    guardar: string;
    cancelar: string;
  }>;
  /** Adónde vuelve «Cancelar»: la lista. Es un enlace: cancelar no manda nada. */
  hrefDeCancelar: string;
  /** Los usos que se ofrecen, ya con su texto. El primero es el que viene elegido. */
  opcionesDeUso: readonly Readonly<{ valor: string; etiqueta: string }>[];
  puedeGuardar: boolean;
  /** Si «De venta» viene tildada (la sucursal todavía no tiene un depósito de venta). Sin indicar, destildada. */
  deVentaInicial?: boolean;
}>;

/**
 * Alta de un depósito (maqueta `stock.html`, 09/11/2026): su nombre y su uso, y al pie «Cancelar» (enlace a la lista) y «Agregar depósito». «De venta» solo se ofrece con el uso Normal (decisión del 15/11/2026, `decisiones-del-dueno-2026-11.md`,
 * «Resueltas por el orquestador… Stock») y viene tildada solo si la sucursal todavía no tiene uno (`deVentaInicial`; SUPUESTO del 10/12/2026, reversible quitando esa prop de la página). La sucursal es la elegida en el dispositivo y la fija el servidor, no el formulario. Un nombre repetido o un segundo «de venta» lo rechaza
 * el servidor al guardar: la pantalla no replica esas reglas.
 */
export function FormularioDeDeposito({
  accion,
  textos,
  hrefDeCancelar,
  opcionesDeUso,
  puedeGuardar,
  deVentaInicial = false,
}: PropsDeFormularioDeDeposito) {
  const [nombre, setNombre] = useState("");
  const [uso, setUso] = useState(opcionesDeUso[0]?.valor ?? "");
  const [deVenta, setDeVenta] = useState(deVentaInicial);
  return (
    <FormularioDeAccion accion={accion}>
      <Campo
        dato="nombre-de-deposito"
        etiqueta={textos.nombre}
        nombre="nombre"
        valor={nombre}
        alCambiar={setNombre}
        autoComplete="off"
      />
      <Selector
        dato="uso-de-deposito"
        etiqueta={textos.uso}
        nombre="uso"
        valor={uso}
        alCambiar={(nuevo) => {
          setUso(nuevo);
          setDeVenta(nuevo === USO_DE_VENTA && deVentaInicial);
        }}
        opciones={opcionesDeUso}
      />
      {uso === USO_DE_VENTA ? (
        <Casilla
          dato="deposito-de-venta"
          etiqueta={textos.deVenta}
          nombre="deVenta"
          marcada={deVenta}
          alCambiar={setDeVenta}
        />
      ) : null}
      <div className={estilos["acciones"]}>
        <a className={estilos["secundario"]} href={hrefDeCancelar}>
          {textos.cancelar}
        </a>
        {puedeGuardar && nombre.trim() !== "" && uso !== "" ? (
          <BotonDeEnvio>{textos.guardar}</BotonDeEnvio>
        ) : (
          <Boton deshabilitado>{textos.guardar}</Boton>
        )}
      </div>
    </FormularioDeAccion>
  );
}
