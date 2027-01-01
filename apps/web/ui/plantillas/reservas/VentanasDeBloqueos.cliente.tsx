"use client";

import { useState } from "react";
import { LARGO_MAXIMO_DEL_MOTIVO_DE_BLOQUEO } from "../../../../../src/primitivas/texto/motivo-de-bloqueo";
import { Aviso } from "../../componentes/Aviso";
import { Campo } from "../../componentes/Campo";
import { Casilla } from "../../componentes/Casilla";
import { Selector } from "../../componentes/Selector";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { ESPERA_ANTES_DE_CONFIRMAR_MS } from "../../patrones/useEsperaTrasElAviso";
import { diaSiguiente } from "./modelo-de-reservas";
import {
  estadoDelPedido,
  lineaDeLasNoches,
  reservasDelPedido,
  type ReservaAbierta,
  type TextosDeBloqueos,
} from "./modelo-de-bloqueos";
import estilos from "./Reservas.module.css";
import { VentanaDeReservas } from "./VentanaDeReservas.cliente";

/**
 * Las ventanas de «Bloqueos» (maqueta v6/v7 del dueño, DEC-RES-032, 034 y 175): bloquear una habitación por noches, por horas o sin fecha de fin, y levantar un bloqueo. El botón que envía sale
 * cuando los datos cierran: la validez (ya pasado, habitación ocupada o dada de baja) la decide el servidor y vuelve con su texto. Por noches, una línea viva dice cuántas son y cuándo vuelve a
 * estar libre la habitación (la noche del día «Hasta» no se bloquea).
 */

type Opciones = readonly Readonly<{ valor: string; etiqueta: string }>[];

/** La frase de cuántas reservas hay y cuáles son. */
function ReservasAfectadas({
  reservas,
  una,
  varias,
}: Readonly<{ reservas: readonly ReservaAbierta[]; una: string; varias: string }>) {
  if (reservas.length === 0) return null;
  return (
    <Aviso tono="aviso">
      {reservas.length === 1 ? una : varias.replace("{n}", String(reservas.length))}
      <ul>
        {reservas.map((r) => (
          <li key={r.id}>{r.linea}</li>
        ))}
      </ul>
    </Aviso>
  );
}

/** «Bloquear habitación»: la habitación, desde cuándo y hasta cuándo (noches, horas o sin fecha de fin) y el motivo. */
export function VentanaDeBloqueo({
  abrir,
  accion,
  textos,
  habitaciones,
  hoy,
  ayer,
  manana,
  reservas,
}: Readonly<{
  abrir: string;
  accion: AccionDeFormulario;
  textos: TextosDeBloqueos;
  habitaciones: Opciones;
  /** La primera noche que se ofrece. */
  hoy: string;
  /** El primer «Desde» que se ofrece cuando ya hay alguna hora (un horario que empezó antes de la medianoche). */
  ayer: string;
  /** El primer «Hasta» que se ofrece cuando todavía no hay «Desde». */
  manana: string;
  /** Las reservas abiertas: las que caen en las noches elegidas se listan y el botón pasa a «Bloquear igual». */
  reservas: readonly ReservaAbierta[];
}>) {
  const [habitacionId, setHabitacionId] = useState(habitaciones[0]?.valor ?? "");
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [motivo, setMotivo] = useState("");
  const [horaDesde, setHoraDesde] = useState("");
  const [horaHasta, setHoraHasta] = useState("");
  const [sinFin, setSinFin] = useState(false);
  const pedido = { desde, hasta, horaDesde, horaHasta, sinFin };
  const estado = estadoDelPedido(pedido);
  const conHoras = !sinFin && (horaDesde !== "" || horaHasta !== "");
  // La línea de ayuda: lo que falta corregir con horas o, por noches, cuántas son.
  const linea =
    estado === "FALTAN_HORAS"
      ? textos.faltanHoras
      : estado === "FIN_ANTES"
        ? textos.finAntes
        : conHoras || sinFin
          ? ""
          : lineaDeLasNoches(textos, desde, hasta);
  const { conNoches, soloEnHoras } = reservasDelPedido(reservas, habitacionId, pedido);
  const afectadas = [...conNoches, ...soloEnHoras];
  return (
    <VentanaDeReservas
      abrir={abrir}
      varianteDeAbrir="primaria"
      titulo={abrir}
      accion={accion}
      confirmar={afectadas.length === 0 ? textos.guardar : textos.bloquearIgual}
      cancelar={textos.cancelar}
      cerrar={textos.cerrar}
      completo={habitacionId !== "" && estado === "listo" && motivo.trim() !== ""}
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
        <div className={estilos["par"]} role="group" aria-label={textos.desde}>
          <Campo
            dato="fecha-desde-del-bloqueo"
            etiqueta={textos.desde}
            nombre="desde"
            tipo="date"
            minimo={conHoras ? ayer : hoy}
            valor={desde}
            alCambiar={setDesde}
          />
          <Campo
            dato="hora-desde-del-bloqueo"
            etiqueta={textos.hora}
            nombre="horaDesde"
            tipo="time"
            valor={horaDesde}
            alCambiar={setHoraDesde}
          />
        </div>
        {/* Entre «Desde» y «Hasta»: lo que aparece o desaparece queda justo debajo. */}
        <div className={estilos["filaEntera"]}>
          <Casilla
            dato="bloqueo-sin-fecha-de-fin"
            etiqueta={textos.sinFin}
            nombre="sinFin"
            marcada={sinFin}
            alCambiar={setSinFin}
          />
        </div>
        {sinFin ? null : (
          <div className={estilos["par"]} role="group" aria-label={textos.hasta}>
            <Campo
              dato="fecha-hasta-del-bloqueo"
              etiqueta={textos.hasta}
              nombre="hasta"
              tipo="date"
              minimo={
                conHoras
                  ? desde === ""
                    ? ayer
                    : desde
                  : desde === ""
                    ? manana
                    : diaSiguiente(desde)
              }
              valor={hasta}
              alCambiar={setHasta}
            />
            <Campo
              dato="hora-hasta-del-bloqueo"
              etiqueta={textos.hora}
              nombre="horaHasta"
              tipo="time"
              valor={horaHasta}
              alCambiar={setHoraHasta}
            />
          </div>
        )}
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
        largoMaximo={LARGO_MAXIMO_DEL_MOTIVO_DE_BLOQUEO}
        autoComplete="off"
      />
      <ReservasAfectadas reservas={conNoches} una={textos.afectada} varias={textos.afectadas} />
      <ReservasAfectadas
        reservas={soloEnHoras}
        una={textos.afectadaEnHoras}
        varias={textos.afectadasEnHoras}
      />
      <input type="hidden" name="reservasAceptadas" value={afectadas.map((r) => r.id).join(",")} />
    </VentanaDeReservas>
  );
}

/** Recién levantado un bloqueo no se abre otra ventana: la lista se corre y el tercer toque de quien tocó seguido caería en el bloqueo de al lado (la misma espera de la decisión 171). */
let levantadoEn = 0;

/** «Cambiar habitación · Ana Pérez»: una de las libres del mismo tipo. */
export function VentanaDeCambiarHabitacion({
  abrir,
  titulo,
  libres,
  sinLibres,
  accion,
  textos,
}: Readonly<{
  abrir: string;
  titulo: string;
  libres: Opciones;
  sinLibres: string;
  accion: AccionDeFormulario;
  textos: TextosDeBloqueos;
}>) {
  const [habitacionId, setHabitacionId] = useState(libres[0]?.valor ?? "");
  return (
    <VentanaDeReservas
      abrir={abrir}
      titulo={titulo}
      accion={accion}
      confirmar={abrir}
      cancelar={textos.cancelar}
      cerrar={textos.cerrar}
      completo={libres.length > 0 && habitacionId !== ""}
    >
      {libres.length === 0 ? (
        <p className={estilos["detalle"]}>{sinLibres}</p>
      ) : (
        <Selector
          dato="habitacion-del-bloqueo"
          etiqueta={textos.habitacion}
          nombre="habitacionId"
          valor={habitacionId}
          alCambiar={setHabitacionId}
          opciones={libres}
        />
      )}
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
      accion={async (previo, datos) => {
        const resultado = await accion(previo, datos);
        if (resultado.error === null) levantadoEn = Date.now();
        return resultado;
      }}
      puedeAbrir={() => Date.now() - levantadoEn > ESPERA_ANTES_DE_CONFIRMAR_MS}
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
