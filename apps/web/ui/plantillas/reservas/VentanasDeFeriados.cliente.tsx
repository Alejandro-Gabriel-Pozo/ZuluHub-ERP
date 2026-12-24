"use client";

import { useState } from "react";
import { Campo } from "../../componentes/Campo";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import type { TextosDeFeriados } from "./modelo-de-feriados";
import { Texto } from "../../primitivas/Texto";
import { VentanaDeReservas } from "./VentanaDeReservas.cliente";

/** «Agregar feriado» y «Dar de baja» (maqueta aprobada, DEC-RES-077). La validez la decide el servidor. */
export function VentanaDeFeriado({
  abrir,
  accion,
  textos,
}: Readonly<{ abrir: string; accion: AccionDeFormulario; textos: TextosDeFeriados }>) {
  const [fecha, setFecha] = useState("");
  const [nombre, setNombre] = useState("");
  return (
    <VentanaDeReservas
      abrir={abrir}
      varianteDeAbrir="primaria"
      titulo={abrir}
      accion={accion}
      confirmar={textos.guardar}
      cancelar={textos.cancelar}
      cerrar={textos.cerrar}
      completo={fecha !== "" && nombre.trim() !== ""}
    >
      <Campo
        dato="fecha-del-feriado"
        etiqueta={textos.fecha}
        nombre="fecha"
        tipo="date"
        valor={fecha}
        alCambiar={setFecha}
      />
      <Campo
        dato="nombre-del-feriado"
        etiqueta={textos.nombre}
        nombre="nombre"
        valor={nombre}
        alCambiar={setNombre}
        autoComplete="off"
      />
    </VentanaDeReservas>
  );
}

export function VentanaDeBajaDeFeriado({
  detalle,
  accion,
  textos,
}: Readonly<{ detalle: string; accion: AccionDeFormulario; textos: TextosDeFeriados }>) {
  return (
    <VentanaDeReservas
      abrir={textos.darDeBaja}
      titulo={textos.darDeBaja}
      accion={accion}
      confirmar={textos.darDeBaja}
      varianteDeConfirmar="peligro"
      cancelar={textos.cancelar}
      cerrar={textos.cerrar}
      completo
      proposito="confirmar"
    >
      <Texto>{detalle}</Texto>
    </VentanaDeReservas>
  );
}
