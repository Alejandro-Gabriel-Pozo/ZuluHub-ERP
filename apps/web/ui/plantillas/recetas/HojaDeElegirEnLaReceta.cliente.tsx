"use client";

import { useState } from "react";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { Superposicion } from "../../patrones/Superposicion";
import estilos from "./HojaDeElegirEnLaReceta.module.css";
import { armarLaHoja, type GrupoDeclarado, type OpcionDeLaHoja } from "./modelo-de-hoja-de-elegir";

type TextosDeLaHojaDeElegir = Readonly<{
  buscar: string;
  sinResultados: string;
  cancelar: string;
  cerrar: string;
}>;

export type PropsDeHojaDeElegirEnLaReceta = Readonly<{
  abierta: boolean;
  /** El título de la hoja («Agregar ingrediente», «Producto»). */
  titulo: string;
  textos: TextosDeLaHojaDeElegir;
  opciones: readonly OpcionDeLaHoja[];
  /** Los grupos que se muestran, en este orden (las clases del ingrediente); sin grupos, una lista plana. */
  grupos: readonly GrupoDeclarado[];
  /** Se llama con el `valor` de la fila tocada; quien la usa cierra la hoja. */
  alElegir: (valor: string) => void;
  alCerrar: () => void;
}>;

/**
 * La hoja de elegir de la receta (maqueta `receta.html`, 15/11/2026, `vHoja`; DEC-PRO-010): «Buscar» arriba, la lista agrupada por clase con la unidad fija a la derecha de cada fila y «Cancelar»
 * abajo. Una sola hoja para el ingrediente y para el «Producto» de una receta nueva. Elegir una fila devuelve su valor y no guarda nada: lo que se guarda lo decide el formulario, y el servidor
 * vuelve a validar todo. Lo escrito en «Buscar» no sobrevive al cierre (el contenido solo existe con la hoja abierta). El foco inicial va a «Buscar» (primer control, `Superposicion`).
 */
export function HojaDeElegirEnLaReceta({
  abierta,
  titulo,
  textos,
  opciones,
  grupos,
  alElegir,
  alCerrar,
}: PropsDeHojaDeElegirEnLaReceta) {
  return (
    <Superposicion
      abierta={abierta}
      titulo={titulo}
      proposito="elegir"
      alCerrar={alCerrar}
      cerrable
      etiquetaDeCerrar={textos.cerrar}
    >
      <ContenidoDeLaHoja
        textos={textos}
        opciones={opciones}
        grupos={grupos}
        alElegir={alElegir}
        alCerrar={alCerrar}
      />
    </Superposicion>
  );
}

function ContenidoDeLaHoja({
  textos,
  opciones,
  grupos,
  alElegir,
  alCerrar,
}: Readonly<Omit<PropsDeHojaDeElegirEnLaReceta, "abierta" | "titulo">>) {
  const [consulta, setConsulta] = useState("");
  const armada = armarLaHoja(opciones, consulta, grupos);
  return (
    <div className={estilos["hoja"]}>
      <Campo
        dato="texto-de-busqueda-de-ingrediente"
        etiqueta={textos.buscar}
        tipo="search"
        autoComplete="off"
        valor={consulta}
        alCambiar={setConsulta}
      />
      {armada.length === 0 ? (
        <p className={estilos["vacia"]} role="status">
          {textos.sinResultados}
        </p>
      ) : (
        armada.map((grupo) => (
          <section key={grupo.clave} className={estilos["grupo"]}>
            {grupo.rotulo === null ? null : <h3 className={estilos["rotulo"]}>{grupo.rotulo}</h3>}
            <ul className={estilos["lista"]}>
              {grupo.filas.map((fila) => (
                <li key={fila.valor}>
                  <button
                    type="button"
                    className={estilos["fila"]}
                    onClick={() => {
                      alElegir(fila.valor);
                    }}
                  >
                    <span className={estilos["nombre"]}>{fila.nombre}</span>
                    {fila.unidad === null ? null : (
                      <span className={estilos["unidad"]}>{fila.unidad}</span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
      <Boton variante="secundaria" alTocar={alCerrar}>
        {textos.cancelar}
      </Boton>
    </div>
  );
}
