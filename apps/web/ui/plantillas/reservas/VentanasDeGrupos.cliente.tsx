"use client";

import { useState } from "react";
import { Campo } from "../../componentes/Campo";
import { Casilla } from "../../componentes/Casilla";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { Texto } from "../../primitivas/Texto";
import type { GruposArmados, TextosDeGrupos } from "./modelo-de-grupos";
import { VentanaDeReservas } from "./VentanaDeReservas.cliente";

/**
 * «Nuevo grupo» y «Editar grupo»: nombre y casillas de sucursales. «Guardar» se puede tocar siempre (DEC-PAN-138: el servidor dice qué falta). Cada apertura arranca de lo que muestra
 * la página: nunca reaparece un borrador sin guardar ni se guarda una versión vieja.
 */
export function VentanaDeGrupo({
  abrir,
  abrirDe,
  primaria = false,
  accion,
  textos,
  elegibles,
  actual,
  aviso,
}: Readonly<{
  abrir: string;
  abrirDe?: string;
  primaria?: boolean;
  accion: AccionDeFormulario;
  textos: TextosDeGrupos;
  elegibles: GruposArmados["elegibles"];
  actual?: Readonly<{ nombre: string; sucursalIds: readonly string[] }>;
  /** «Las tarifas ya vinculadas no cambian.» al editar. */
  aviso?: string;
}>) {
  const [nombre, setNombre] = useState<string | null>(null);
  const [marcadas, setMarcadas] = useState<readonly string[] | null>(null);
  const elegidas = marcadas ?? actual?.sucursalIds ?? [];
  return (
    <VentanaDeReservas
      abrir={abrir}
      {...(abrirDe === undefined ? {} : { abrirDe })}
      varianteDeAbrir={primaria ? "primaria" : "secundaria"}
      titulo={abrir}
      accion={accion}
      confirmar={textos.guardar}
      cancelar={textos.cancelar}
      cerrar={textos.cerrar}
      completo
      olvidarElRechazoAlAbrir
      puedeAbrir={() => {
        setNombre(null);
        setMarcadas(null);
        return true;
      }}
    >
      <Campo
        dato="nombre-del-grupo-de-sucursales"
        etiqueta={textos.nombre}
        nombre="nombre"
        valor={nombre ?? actual?.nombre ?? ""}
        alCambiar={setNombre}
        autoComplete="off"
      />
      {elegibles.map((s) => (
        <Casilla
          key={s.id}
          dato="sucursales-del-grupo"
          etiqueta={s.nombre}
          nombre="sucursales"
          valor={s.id}
          marcada={elegidas.includes(s.id)}
          alCambiar={(marcada) => {
            setMarcadas(marcada ? [...elegidas, s.id] : elegidas.filter((id) => id !== s.id));
          }}
        />
      ))}
      {aviso === undefined ? null : <Texto>{aviso}</Texto>}
    </VentanaDeReservas>
  );
}

export function VentanaDeBajaDeGrupo({
  nombre,
  accion,
  textos,
}: Readonly<{ nombre: string; accion: AccionDeFormulario; textos: TextosDeGrupos }>) {
  return (
    <VentanaDeReservas
      abrir={textos.darDeBaja}
      abrirDe={nombre}
      titulo={textos.darDeBaja}
      accion={accion}
      confirmar={textos.darDeBaja}
      cancelar={textos.cancelar}
      cerrar={textos.cerrar}
      completo
      olvidarElRechazoAlAbrir
      proposito="confirmar"
    >
      <Texto>
        <b>{nombre}</b>
      </Texto>
      <Texto>{textos.noCambian}</Texto>
    </VentanaDeReservas>
  );
}
