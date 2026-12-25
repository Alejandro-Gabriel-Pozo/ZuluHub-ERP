"use client";

import { useState } from "react";
import { Campo } from "../../componentes/Campo";
import { Selector } from "../../componentes/Selector";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { diaSiguiente } from "./modelo-de-reservas";
import { lineaDeLasNoches, type TextosDeBloqueos } from "./modelo-de-bloqueos";
import estilos from "./Reservas.module.css";
import { VentanaDeReservas } from "./VentanaDeReservas.cliente";

/**
 * Las ventanas de «Bloqueos» (maqueta v6/v7 del dueño, DEC-RES-032 y 034): bloquear una habitación por noches y levantar un bloqueo. Solo se piden los datos y se ofrece el botón que envía
 * cuando están todos y «Hasta» es posterior a «Desde»: la validez (noche pasada, habitación ya ocupada o dada de baja) la decide el servidor y vuelve con su texto. Al elegir las fechas, una
 * línea viva dice cuántas noches son y cuándo vuelve a estar libre la habitación (la noche del día «Hasta» no se bloquea).
 */

type Opciones = readonly Readonly<{ valor: string; etiqueta: string }>[];

/** «Bloquear habitación»: la habitación, desde qué noche, hasta qué día (el de salida) y el motivo. */
export function VentanaDeBloqueo({
  abrir,
  accion,
  textos,
  habitaciones,
  hoy,
  manana,
}: Readonly<{
  abrir: string;
  accion: AccionDeFormulario;
  textos: TextosDeBloqueos;
  habitaciones: Opciones;
  /** La primera noche que se ofrece. */
  hoy: string;
  /** El primer «Hasta» que se ofrece cuando todavía no hay «Desde». */
  manana: string;
}>) {
  const [habitacionId, setHabitacionId] = useState(habitaciones[0]?.valor ?? "");
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [motivo, setMotivo] = useState("");
  const linea = lineaDeLasNoches(textos, desde, hasta);
  return (
    <VentanaDeReservas
      abrir={abrir}
      varianteDeAbrir="primaria"
      titulo={abrir}
      accion={accion}
      confirmar={textos.guardar}
      cancelar={textos.cancelar}
      cerrar={textos.cerrar}
      completo={habitacionId !== "" && linea !== "" && motivo.trim() !== ""}
    >
      <Selector
        dato="habitacion-del-bloqueo"
        etiqueta={textos.habitacion}
        nombre="habitacionId"
        valor={habitacionId}
        alCambiar={setHabitacionId}
        opciones={habitaciones}
      />
      <div className={estilos["dos"]}>
        <Campo
          dato="fecha-desde-del-bloqueo"
          etiqueta={textos.desde}
          nombre="desde"
          tipo="date"
          minimo={hoy}
          valor={desde}
          alCambiar={setDesde}
        />
        <Campo
          dato="fecha-hasta-del-bloqueo"
          etiqueta={textos.hasta}
          nombre="hasta"
          tipo="date"
          minimo={desde === "" ? manana : diaSiguiente(desde)}
          valor={hasta}
          alCambiar={setHasta}
        />
      </div>
      <p className={estilos["detalle"]} role="status">
        {linea}
      </p>
      <Campo
        dato="motivo-del-bloqueo"
        etiqueta={textos.motivo}
        nombre="motivo"
        valor={motivo}
        alCambiar={setMotivo}
        autoComplete="off"
      />
    </VentanaDeReservas>
  );
}

/** «Levantar · Doble 3»: muestra lo que se levanta y, si ya está en curso, que se levanta desde hoy. */
export function VentanaDeLevantar({
  abrir,
  titulo,
  detalle,
  enCurso,
  accion,
  textos,
}: Readonly<{
  abrir: string;
  titulo: string;
  detalle: string;
  enCurso: string | null;
  accion: AccionDeFormulario;
  textos: TextosDeBloqueos;
}>) {
  return (
    <VentanaDeReservas
      abrir={abrir}
      titulo={titulo}
      accion={accion}
      confirmar={textos.levantar}
      cancelar={textos.cancelar}
      cerrar={textos.cerrar}
      completo
      proposito="confirmar"
    >
      <p className={estilos["detalle"]}>{detalle}</p>
      {enCurso === null ? null : <p className={estilos["detalle"]}>{enCurso}</p>}
    </VentanaDeReservas>
  );
}
