"use client";

import { useState } from "react";
import { Campo } from "../../componentes/Campo";
import { Casilla } from "../../componentes/Casilla";
import { GrupoDeOpciones } from "../../componentes/GrupoDeOpciones";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import type { OpcionDeGrupo, TextosDeArmados } from "./modelo-de-armados";
import { VentanaDeReservas } from "./VentanaDeReservas.cliente";
import { useCambioDeEstado } from "./useCambioDeEstado";

/**
 * Las ventanas de «Armados» (maqueta v3 del dueño, DEC-RES-040): agregar y editar un armado con las camas que ofrece, y el interruptor «Activo» de cada fila. Solo se piden los datos y se ofrece el
 * botón que envía cuando están todos: la validez (nombre repetido, plazas fuera de rango, cama desactivada) la decide el servidor y vuelve con su texto. Las plazas se piden solo al crear (no cambian).
 * Las camas elegidas viajan como `camaIds`, una por cada casilla marcada.
 */

type Camas = readonly OpcionDeGrupo[];

export type PropsDeVentanaDeArmado = Readonly<{
  abrir: string;
  titulo: string;
  accion: AccionDeFormulario;
  textos: TextosDeArmados;
  nombre: string;
  /** Solo al agregar: se piden las plazas. */
  conPlazas: boolean;
  /** Las camas para elegir; `null` si no se ofrece elegirlas (sin la acción de editar) o no hay ninguna. */
  camas: Camas | null;
  camasElegidas: readonly string[];
  primaria?: boolean;
}>;

/** «Agregar armado» (nombre, plazas y camas que ofrece) y «Editar» (nombre y camas). */
export function VentanaDeArmado({
  abrir,
  titulo,
  accion,
  textos,
  nombre: nombreInicial,
  conPlazas,
  camas,
  camasElegidas,
  primaria = false,
}: PropsDeVentanaDeArmado) {
  const [nombre, setNombre] = useState(nombreInicial);
  const [plazas, setPlazas] = useState("");
  const [camaIds, setCamaIds] = useState<readonly string[]>(camasElegidas);
  // Las casillas del grupo viajan con un nombre propio del navegador que el servidor no espera: el pedido se arma de nuevo con lo que se eligió.
  const enviar: AccionDeFormulario = (previo, datos) => {
    const pedido = new FormData();
    for (const campo of ["nombre", "plazas"]) {
      const valor = datos.get(campo);
      if (valor !== null) pedido.set(campo, valor);
    }
    if (camas !== null) for (const id of camaIds) pedido.append("camaIds", id);
    return accion(previo, pedido);
  };
  return (
    <VentanaDeReservas
      abrir={abrir}
      varianteDeAbrir={primaria ? "primaria" : "secundaria"}
      titulo={titulo}
      accion={enviar}
      confirmar={textos.guardar}
      cancelar={textos.cancelar}
      cerrar={textos.cerrar}
      completo={nombre.trim() !== "" && (!conPlazas || plazas.trim() !== "")}
    >
      <Campo
        dato="nombre-del-armado"
        etiqueta={textos.nombreDelArmado}
        nombre="nombre"
        valor={nombre}
        alCambiar={setNombre}
        autoComplete="off"
      />
      {conPlazas ? (
        <Campo
          dato="plazas-del-armado"
          etiqueta={textos.plazas}
          nombre="plazas"
          valor={plazas}
          alCambiar={setPlazas}
          inputMode="numeric"
          autoComplete="off"
        />
      ) : null}
      {camas === null ? null : (
        <GrupoDeOpciones
          dato="camas-del-armado"
          nombre={textos.camasQueOfrece}
          varias
          opciones={camas}
          valor={camaIds}
          alCambiar={setCamaIds}
        />
      )}
    </VentanaDeReservas>
  );
}

/** El interruptor «Activo» de la fila: marca el estado real y, con la oferta, manda la acción ya ligada al tocarlo; un rechazo sale debajo y el interruptor sigue como estaba. */
export function InterruptorDelArmado({
  etiqueta,
  marcada,
  apagada,
  accion,
}: Readonly<{ etiqueta: string; marcada: boolean; apagada: boolean; accion: AccionDeFormulario }>) {
  const { error, enCurso, cambiar } = useCambioDeEstado(accion);
  return (
    <div>
      <Casilla
        dato="armado-activo"
        etiqueta={etiqueta}
        marcada={marcada}
        alCambiar={cambiar}
        apagada={apagada || enCurso}
      />
      {error === null ? null : <ErrorDeRespuesta error={error} />}
    </div>
  );
}
