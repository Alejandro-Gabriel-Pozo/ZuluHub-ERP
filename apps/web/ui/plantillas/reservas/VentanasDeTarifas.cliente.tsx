"use client";

import { useState } from "react";
import { Campo } from "../../componentes/Campo";
import { Casilla } from "../../componentes/Casilla";
import { Selector } from "../../componentes/Selector";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import type { Opcion, TextosDeTarifas } from "./modelo-de-tarifas";
import { VentanaDeReservas } from "./VentanaDeReservas.cliente";

/**
 * Las ventanas de «Tarifas» (maqueta aprobada, DEC-RES-077): agregar (nombre, concepto base, cómo se cobra y redondeo, sin ninguno elegido de antemano), editar (nombre y redondeo) y pausar o
 * reactivar. Solo se piden los datos y se ofrece enviar cuando están todos: la validez la decide el servidor y vuelve con su texto.
 */
export function VentanaDeAlta({
  abrir,
  accion,
  textos,
  productos,
}: Readonly<{
  abrir: string;
  accion: AccionDeFormulario;
  textos: TextosDeTarifas;
  productos: readonly Opcion[];
}>) {
  const [nombre, setNombre] = useState("");
  const [productoId, setProductoId] = useState("");
  const [cobro, setCobro] = useState("");
  const [redondeo, setRedondeo] = useState("");
  return (
    <VentanaDeReservas
      abrir={abrir}
      varianteDeAbrir="primaria"
      titulo={abrir}
      accion={accion}
      confirmar={textos.guardar}
      cancelar={textos.cancelar}
      cerrar={textos.cerrar}
      completo={nombre.trim() !== "" && productoId !== "" && cobro !== "" && redondeo !== ""}
    >
      <Campo
        dato="nombre-de-la-tarifa"
        etiqueta={textos.nombre}
        nombre="nombre"
        valor={nombre}
        alCambiar={setNombre}
        autoComplete="off"
      />
      <Selector
        dato="concepto-base-de-la-tarifa"
        etiqueta={textos.conceptoBase}
        nombre="productoId"
        valor={productoId}
        alCambiar={setProductoId}
        opciones={productos}
        textoDeElegir=""
      />
      <Selector
        dato="como-se-cobra-el-concepto"
        etiqueta={textos.seCobra}
        nombre="cobro"
        valor={cobro}
        alCambiar={setCobro}
        opciones={textos.cobros}
        textoDeElegir=""
      />
      <Selector
        dato="redondeo-de-la-tarifa"
        etiqueta={textos.redondeo}
        nombre="redondeo"
        valor={redondeo}
        alCambiar={setRedondeo}
        opciones={textos.redondeos}
        textoDeElegir=""
      />
    </VentanaDeReservas>
  );
}

export function VentanaDeEdicion({
  abrir,
  titulo,
  accion,
  textos,
  nombre: nombreInicial,
  redondeo: redondeoInicial,
}: Readonly<{
  abrir: string;
  titulo: string;
  accion: AccionDeFormulario;
  textos: TextosDeTarifas;
  nombre: string;
  redondeo: string;
}>) {
  const [nombre, setNombre] = useState(nombreInicial);
  const [redondeo, setRedondeo] = useState(redondeoInicial);
  return (
    <VentanaDeReservas
      abrir={abrir}
      titulo={titulo}
      accion={accion}
      confirmar={textos.guardar}
      cancelar={textos.cancelar}
      cerrar={textos.cerrar}
      completo={nombre.trim() !== "" && redondeo !== ""}
    >
      <Campo
        dato="nombre-de-la-tarifa"
        etiqueta={textos.nombre}
        nombre="nombre"
        valor={nombre}
        alCambiar={setNombre}
        autoComplete="off"
      />
      <Selector
        dato="redondeo-de-la-tarifa"
        etiqueta={textos.redondeo}
        nombre="redondeo"
        valor={redondeo}
        alCambiar={setRedondeo}
        opciones={textos.redondeos}
      />
    </VentanaDeReservas>
  );
}

/** «Pausar» o «Reactivar»: una ventana que confirma con el nombre de la tarifa. */
export function VentanaDeEstado({
  texto,
  nombre,
  accion,
  textos,
}: Readonly<{
  texto: string;
  nombre: string;
  accion: AccionDeFormulario;
  textos: TextosDeTarifas;
}>) {
  return (
    <VentanaDeReservas
      abrir={texto}
      titulo={texto}
      accion={accion}
      confirmar={texto}
      cancelar={textos.cancelar}
      cerrar={textos.cerrar}
      completo
    >
      <p>{nombre}</p>
    </VentanaDeReservas>
  );
}

/**
 * «Agregar concepto»: el producto, el rol, cómo se cobra y, solo para un adicional, «Incluido». El que ya está en la tarifa lo rechaza el servidor con su texto.
 */
export function VentanaDeConcepto({
  abrir,
  accion,
  textos,
  productos,
}: Readonly<{
  abrir: string;
  accion: AccionDeFormulario;
  textos: TextosDeTarifas;
  productos: readonly Opcion[];
}>) {
  const [productoId, setProductoId] = useState("");
  const [rol, setRol] = useState("");
  const [cobro, setCobro] = useState("");
  const [incluido, setIncluido] = useState(false);
  return (
    <VentanaDeReservas
      abrir={abrir}
      titulo={abrir}
      accion={accion}
      confirmar={textos.guardar}
      cancelar={textos.cancelar}
      cerrar={textos.cerrar}
      completo={productoId !== "" && rol !== "" && cobro !== ""}
    >
      <Selector
        dato="concepto-de-la-tarifa"
        etiqueta={textos.concepto}
        nombre="productoId"
        valor={productoId}
        alCambiar={setProductoId}
        opciones={productos}
        textoDeElegir=""
      />
      <Selector
        dato="rol-del-concepto"
        etiqueta={textos.rol}
        nombre="rol"
        valor={rol}
        alCambiar={setRol}
        opciones={textos.roles}
        textoDeElegir=""
      />
      <Selector
        dato="como-se-cobra-el-concepto"
        etiqueta={textos.seCobra}
        nombre="cobro"
        valor={cobro}
        alCambiar={setCobro}
        opciones={textos.cobrosDeConcepto}
        textoDeElegir=""
      />
      {rol === "ADICIONAL" ? (
        <Casilla
          dato="concepto-incluido"
          etiqueta={textos.incluido}
          nombre="incluido"
          marcada={incluido}
          alCambiar={setIncluido}
        />
      ) : null}
    </VentanaDeReservas>
  );
}

/** «Quitar»: confirma con el nombre del concepto y lo que arrastra. */
export function VentanaDeQuitarConcepto({
  producto,
  accion,
  textos,
}: Readonly<{ producto: string; accion: AccionDeFormulario; textos: TextosDeTarifas }>) {
  return (
    <VentanaDeReservas
      abrir={textos.quitar}
      titulo={textos.quitar}
      accion={accion}
      confirmar={textos.quitar}
      varianteDeConfirmar="peligro"
      cancelar={textos.cancelar}
      cerrar={textos.cerrar}
      completo
    >
      <p>{producto}</p>
      <p>{textos.avisoDeQuitar}</p>
    </VentanaDeReservas>
  );
}
