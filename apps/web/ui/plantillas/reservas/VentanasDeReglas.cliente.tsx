"use client";

import { useState } from "react";
import { REGLA_DE_IMPORTE } from "../../../../../src/capacidades/experiencia/importe-tipeado";
import {
  REGLA_DE_MONTO_FIJO_DE_TARIFA,
  REGLA_DE_PORCENTAJE_DE_TARIFA,
} from "../../../../../src/capacidades/experiencia/reglas-de-tarifa";
import { CampoNumero } from "../../componentes/CampoNumero";
import { Selector } from "../../componentes/Selector";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import type { CombinacionDeRegla, ConceptoParaRegla, TextosDeReglas } from "./modelo-de-reglas";
import { Texto } from "../../primitivas/Texto";
import { VentanaDeReservas } from "./VentanaDeReservas.cliente";

const CAMPO_DEL_VALOR = {
  PORCENTAJE: { regla: REGLA_DE_PORCENTAJE_DE_TARIFA, simbolo: "%" },
  SUMA_FIJA: { regla: REGLA_DE_MONTO_FIJO_DE_TARIFA, simbolo: "$" },
  REEMPLAZO: { regla: REGLA_DE_IMPORTE, simbolo: "$" },
} as const;

/**
 * «Agregar regla» (maqueta aprobada, DEC-RES-077). «Todos los tipos» y «todas las ocupaciones» son la opción vacía; un reemplazo es un precio y obliga a elegir. La validez (también el signo y
 * el rango del valor) la decide el servidor.
 */
export function VentanaDeRegla({
  accion,
  textos,
  conceptos,
}: Readonly<{
  accion: AccionDeFormulario;
  textos: TextosDeReglas;
  conceptos: readonly ConceptoParaRegla[];
}>) {
  const [cuando, setCuando] = useState("");
  const [dia, setDia] = useState("");
  const [productoId, setProductoId] = useState("");
  const [categoriaId, setCategoriaId] = useState("");
  const [ocupacion, setOcupacion] = useState("");
  const [tipo, setTipo] = useState("");
  const [valor, setValor] = useState("");
  const concepto = conceptos.find((c) => c.productoId === productoId);
  const ocupaciones =
    concepto?.tipos.find((t) => t.valor === categoriaId)?.ocupaciones ??
    concepto?.ocupacionesDeTodos ??
    [];
  const reemplazo = tipo === "REEMPLAZO";
  const campo = CAMPO_DEL_VALOR[tipo as keyof typeof CAMPO_DEL_VALOR];
  const alcance =
    !reemplazo || (categoriaId !== "" && (concepto?.ocupacion === null || ocupacion !== ""));
  return (
    <VentanaDeReservas
      abrir={textos.agregar}
      titulo={textos.agregar}
      accion={accion}
      confirmar={textos.guardar}
      cancelar={textos.cancelar}
      cerrar={textos.cerrar}
      completo={
        cuando !== "" &&
        (cuando === "FERIADO" || dia !== "") &&
        concepto !== undefined &&
        tipo !== "" &&
        valor !== "" &&
        alcance
      }
    >
      <Selector
        dato="cuando-rige-la-regla"
        etiqueta={textos.cuando}
        nombre="cuando"
        valor={cuando}
        alCambiar={setCuando}
        opciones={textos.cuandos}
        textoDeElegir=""
      />
      {cuando === "DIA_DE_SEMANA" ? (
        <Selector
          dato="dia-de-la-regla"
          etiqueta={textos.dia}
          nombre="diaDeSemana"
          valor={dia}
          alCambiar={setDia}
          opciones={textos.dias}
          textoDeElegir=""
        />
      ) : null}
      <Selector
        dato="concepto-de-la-regla"
        etiqueta={textos.concepto}
        nombre="productoId"
        valor={productoId}
        alCambiar={(v) => {
          setProductoId(v);
          setCategoriaId("");
          setOcupacion("");
        }}
        opciones={conceptos.map((c) => ({ valor: c.productoId, etiqueta: c.producto }))}
        textoDeElegir=""
      />
      <Selector
        dato="tipo-de-habitacion-de-la-regla"
        etiqueta={textos.habitacion}
        nombre="categoriaId"
        valor={categoriaId}
        alCambiar={(v) => {
          setCategoriaId(v);
          setOcupacion("");
        }}
        opciones={concepto?.tipos ?? []}
        textoDeElegir={reemplazo ? "" : textos.todosLosTipos}
      />
      {concepto === undefined || concepto.ocupacion === null ? null : (
        <Selector
          dato="ocupacion-de-la-regla"
          etiqueta={concepto.ocupacion.etiqueta}
          nombre="ocupacion"
          valor={ocupacion}
          alCambiar={setOcupacion}
          opciones={ocupaciones}
          textoDeElegir={reemplazo ? "" : concepto.ocupacion.todas}
        />
      )}
      <Selector
        dato="tipo-de-regla"
        etiqueta={textos.tipo}
        nombre="tipo"
        valor={tipo}
        alCambiar={(v) => {
          setTipo(v);
          // Lo escrito para un porcentaje no se lee como pesos.
          setValor("");
        }}
        opciones={textos.tipos}
        textoDeElegir=""
      />
      {campo === undefined ? null : (
        <CampoNumero
          key={tipo}
          dato="valor-de-la-regla"
          etiqueta={textos.valor}
          nombre="valor"
          valor={valor}
          alCambiar={setValor}
          regla={campo.regla}
          simbolo={campo.simbolo}
        />
      )}
    </VentanaDeReservas>
  );
}

/** La acción de «Quitar», ligada a la tarifa, la versión y la temporada: falta decirle cuál regla. */
export type QuitarRegla = (
  combinacion: CombinacionDeRegla,
  previo: Parameters<AccionDeFormulario>[0],
) => ReturnType<AccionDeFormulario>;

export function VentanaDeQuitarRegla({
  titulo,
  detalle,
  combinacion,
  quitar,
  textos,
}: Readonly<{
  titulo: string;
  detalle: string;
  combinacion: CombinacionDeRegla;
  quitar: QuitarRegla;
  textos: TextosDeReglas;
}>) {
  return (
    <VentanaDeReservas
      abrir={textos.quitar}
      titulo={textos.quitar}
      accion={(previo) => quitar(combinacion, previo)}
      confirmar={textos.quitar}
      varianteDeConfirmar="peligro"
      cancelar={textos.cancelar}
      cerrar={textos.cerrar}
      completo
      proposito="confirmar"
    >
      <Texto>{titulo}</Texto>
      <Texto>{detalle}</Texto>
    </VentanaDeReservas>
  );
}
