"use client";

import { useState } from "react";
import { Campo } from "../../componentes/Campo";
import { Selector } from "../../componentes/Selector";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import type { TextosDeLasVentanas } from "./modelo-de-reservas";
import estilos from "./Reservas.module.css";
import { VentanaDeReservas } from "./VentanaDeReservas.cliente";

/**
 * Las ventanas de «Habitaciones» (maqueta aprobada, DEC-RES-030): agregar y editar una habitación, cambiarla de tipo, darla de baja y reactivarla. Solo se piden los datos y se ofrece el
 * botón que envía cuando están todos: la validez (nombre repetido, tipo inactivo, fecha pasada, un cambio ya cargado ese día) la decide el servidor y vuelve con su texto.
 */

type Opciones = readonly Readonly<{ valor: string; etiqueta: string }>[];

export type PropsDeVentanaDeHabitacion = Readonly<{
  abrir: string;
  titulo: string;
  accion: AccionDeFormulario;
  textos: TextosDeLasVentanas;
  nombre: string;
  horaEntrada: string;
  horaSalida: string;
  /** Solo al agregar: los tipos activos para elegir (el primero, elegido). Al editar el tipo se cambia aparte, con fecha. */
  tipos: Opciones | null;
  primaria?: boolean;
}>;

/** «Agregar habitación» (nombre, tipo y horas, que ya vienen en 14:00 y 10:00) y «Editar habitación · 12» (nombre y horas). */
export function VentanaDeHabitacion({
  abrir,
  titulo,
  accion,
  textos,
  nombre: nombreInicial,
  horaEntrada: entradaInicial,
  horaSalida: salidaInicial,
  tipos,
  primaria = false,
}: PropsDeVentanaDeHabitacion) {
  const [nombre, setNombre] = useState(nombreInicial);
  const [tipoId, setTipoId] = useState(tipos?.[0]?.valor ?? "");
  const [horaEntrada, setHoraEntrada] = useState(entradaInicial);
  const [horaSalida, setHoraSalida] = useState(salidaInicial);
  return (
    <VentanaDeReservas
      abrir={abrir}
      varianteDeAbrir={primaria ? "primaria" : "secundaria"}
      titulo={titulo}
      accion={accion}
      confirmar={textos.guardar}
      cancelar={textos.cancelar}
      cerrar={textos.cerrar}
      completo={
        nombre.trim() !== "" &&
        horaEntrada !== "" &&
        horaSalida !== "" &&
        (tipos === null || tipoId !== "")
      }
    >
      <Campo
        dato="nombre-de-habitacion"
        etiqueta={textos.nombre}
        nombre="nombre"
        valor={nombre}
        alCambiar={setNombre}
        autoComplete="off"
      />
      {tipos === null ? null : (
        <Selector
          dato="tipo-de-la-habitacion"
          etiqueta={textos.tipo}
          nombre="tipoId"
          valor={tipoId}
          alCambiar={setTipoId}
          opciones={tipos}
        />
      )}
      <div className={estilos["dos"]}>
        <Campo
          dato="hora-de-entrada-de-la-habitacion"
          etiqueta={textos.horaEntrada}
          nombre="horaEntrada"
          tipo="time"
          valor={horaEntrada}
          alCambiar={setHoraEntrada}
        />
        <Campo
          dato="hora-de-salida-de-la-habitacion"
          etiqueta={textos.horaSalida}
          nombre="horaSalida"
          tipo="time"
          valor={horaSalida}
          alCambiar={setHoraSalida}
        />
      </div>
    </VentanaDeReservas>
  );
}

/** «Cambiar de tipo · Doble 3»: el tipo nuevo (los activos menos el de hoy) y desde qué día cuenta (hoy o más adelante). */
export function VentanaDeCambioDeTipo({
  abrir,
  titulo,
  accion,
  textos,
  tipos,
  minimo,
}: Readonly<{
  abrir: string;
  titulo: string;
  accion: AccionDeFormulario;
  textos: TextosDeLasVentanas;
  tipos: Opciones;
  minimo: string;
}>) {
  const [tipoId, setTipoId] = useState(tipos[0]?.valor ?? "");
  const [vigenteDesde, setVigenteDesde] = useState("");
  return (
    <VentanaDeReservas
      abrir={abrir}
      titulo={titulo}
      accion={accion}
      confirmar={textos.guardar}
      cancelar={textos.cancelar}
      cerrar={textos.cerrar}
      completo={tipoId !== "" && vigenteDesde !== ""}
    >
      <Selector
        dato="tipo-de-la-habitacion"
        etiqueta={textos.tipo}
        nombre="tipoId"
        valor={tipoId}
        alCambiar={setTipoId}
        opciones={tipos}
      />
      <Campo
        dato="vigencia-del-cambio-de-tipo"
        etiqueta={textos.vigenteDesde}
        nombre="vigenteDesde"
        tipo="date"
        minimo={minimo}
        valor={vigenteDesde}
        alCambiar={setVigenteDesde}
      />
    </VentanaDeReservas>
  );
}

/** «Dar de baja · Suite 5»: desde qué día no se puede reservar (mañana o más adelante). */
export function VentanaDeBaja({
  abrir,
  titulo,
  accion,
  textos,
  minimo,
}: Readonly<{
  abrir: string;
  titulo: string;
  accion: AccionDeFormulario;
  textos: TextosDeLasVentanas;
  minimo: string;
}>) {
  const [desde, setDesde] = useState("");
  return (
    <VentanaDeReservas
      abrir={abrir}
      varianteDeAbrir="peligro"
      titulo={titulo}
      accion={accion}
      confirmar={textos.darDeBaja}
      varianteDeConfirmar="peligro"
      cancelar={textos.cancelar}
      cerrar={textos.cerrar}
      completo={desde !== ""}
    >
      <Campo
        dato="fecha-de-baja-de-la-habitacion"
        etiqueta={textos.desdeElDia}
        nombre="desde"
        tipo="date"
        minimo={minimo}
        valor={desde}
        alCambiar={setDesde}
      />
    </VentanaDeReservas>
  );
}

/** «Reactivar · Doble 6»: muestra lo que se reactiva («Doble 6 · Doble») y vuelve a estar activa desde hoy, con el tipo que tenía. */
export function VentanaDeReactivar({
  abrir,
  titulo,
  detalle,
  accion,
  textos,
}: Readonly<{
  abrir: string;
  titulo: string;
  detalle: string;
  accion: AccionDeFormulario;
  textos: TextosDeLasVentanas;
}>) {
  return (
    <VentanaDeReservas
      abrir={abrir}
      titulo={titulo}
      accion={accion}
      confirmar={textos.reactivar}
      cancelar={textos.cancelar}
      cerrar={textos.cerrar}
      completo
      proposito="confirmar"
    >
      <p className={estilos["detalle"]}>{detalle}</p>
    </VentanaDeReservas>
  );
}
