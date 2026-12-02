"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { ResultadoDeAltaRapida } from "../../../../../src/composicion/alta-rapida-de-producto-web";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { Superposicion } from "../../patrones/Superposicion";
import estilos from "./HojaDeElegirEnLaReceta.module.css";
import type { FormularioArmado } from "./modelo-de-formulario-de-receta";
import { armarLaHoja, type GrupoDeclarado, type OpcionDeLaHoja } from "./modelo-de-hoja-de-elegir";
import {
  NuevoProductoEnLaHoja,
  type ResultadoDeCrearProducto,
} from "./NuevoProductoEnLaHoja.cliente";

type TextosDeLaHojaDeElegir = Readonly<{
  buscar: string;
  sinResultados: string;
  cancelar: string;
  cerrar: string;
  nuevoProducto: string;
  queEs: string;
  nombre: string;
  unidad: string;
  guardar: string;
}>;

/** «Nuevo producto» dentro de la hoja (solo la de ingredientes): lo que ofrece el alta rápida y qué hacer con lo creado. Sin esto, la hoja no ofrece crear. */
type NuevoEnLaHoja = Readonly<{
  altaRapida: FormularioArmado["altaRapida"];
  crear: (datos: FormData) => Promise<ResultadoDeCrearProducto>;
  alCrear: (producto: ResultadoDeAltaRapida, claseDeUso: string) => void;
}>;

export type PropsDeHojaDeElegirEnLaReceta = Readonly<{
  abierta: boolean;
  /** El título de la hoja («Agregar ingrediente», «Producto»). */
  titulo: string;
  textos: TextosDeLaHojaDeElegir;
  opciones: readonly OpcionDeLaHoja[];
  /** Los grupos que se muestran, en este orden (las clases del ingrediente); sin grupos, una lista plana. */
  grupos: readonly GrupoDeclarado[];
  nuevo?: NuevoEnLaHoja | undefined;
  /** Se llama con el `valor` de la fila tocada; quien la usa cierra la hoja. */
  alElegir: (valor: string) => void;
  alCerrar: () => void;
}>;

/**
 * La hoja de elegir de la receta (maqueta `receta.html`, 15/11/2026, `vHoja`; DEC-PRO-010): «Buscar» arriba, la lista agrupada por clase con la unidad fija a la derecha de cada fila y «Cancelar»
 * abajo. Una sola hoja para el ingrediente y para el «Producto» de una receta nueva. Elegir una fila devuelve su valor y no guarda nada: lo que se guarda lo decide el formulario, y el servidor
 * vuelve a validar todo. Lo escrito en «Buscar» no sobrevive al cierre. El foco inicial va a «Buscar» (primer control, `Superposicion`).
 * Con `nuevo` (solo los ingredientes) ofrece «Nuevo producto» (DEC-PRO-011): la misma hoja pasa a ser el alta rápida (¿Qué es?, Nombre y Unidad) con lo escrito en «Buscar» como nombre; «Cancelar»
 * vuelve a la lista. Lo que se crea lo recibe `alCrear`; la hoja no decide qué hacer con eso.
 */
export function HojaDeElegirEnLaReceta({
  abierta,
  titulo,
  textos,
  opciones,
  grupos,
  nuevo,
  alElegir,
  alCerrar,
}: PropsDeHojaDeElegirEnLaReceta) {
  const [consulta, setConsulta] = useState("");
  const [creando, setCreando] = useState(false);
  // Al cerrarse la hoja vuelve a su estado de partida (se ajusta durante el render y no en un efecto: no hay un cuadro intermedio con lo viejo).
  const [estabaAbierta, setEstabaAbierta] = useState(abierta);
  if (abierta !== estabaAbierta) {
    setEstabaAbierta(abierta);
    if (!abierta) {
      setConsulta("");
      setCreando(false);
    }
  }
  return (
    <Superposicion
      abierta={abierta}
      titulo={creando ? textos.nuevoProducto : titulo}
      proposito="elegir"
      alCerrar={alCerrar}
      cerrable
      etiquetaDeCerrar={textos.cerrar}
    >
      {creando && nuevo !== undefined ? (
        <NuevoProductoEnLaHoja
          textos={textos}
          altaRapida={nuevo.altaRapida}
          nombreInicial={consulta.trim()}
          crear={nuevo.crear}
          alCrear={nuevo.alCrear}
          alCancelar={() => {
            setCreando(false);
          }}
        />
      ) : (
        <VistaDeLaLista>
          <Campo
            dato="texto-de-busqueda-de-ingrediente"
            etiqueta={textos.buscar}
            tipo="search"
            autoComplete="off"
            valor={consulta}
            alCambiar={setConsulta}
          />
          <ListaDeLaHoja
            textos={textos}
            opciones={opciones}
            grupos={grupos}
            consulta={consulta}
            alElegir={alElegir}
          />
          {nuevo === undefined ? null : (
            <Boton
              variante="secundaria"
              alTocar={() => {
                setCreando(true);
              }}
            >
              {textos.nuevoProducto}
            </Boton>
          )}
          <Boton variante="secundaria" alTocar={alCerrar}>
            {textos.cancelar}
          </Boton>
        </VistaDeLaLista>
      )}
    </Superposicion>
  );
}

/** La vista de buscar y elegir. Al volver de «Nuevo producto» (que se va con el foco adentro) el foco vuelve a «Buscar». */
function VistaDeLaLista({ children }: Readonly<{ children: ReactNode }>) {
  const raiz = useRef<HTMLDivElement>(null);
  useEffect(() => {
    raiz.current?.querySelector<HTMLElement>("input")?.focus();
  }, []);
  return (
    <div ref={raiz} className={estilos["hoja"]}>
      {children}
    </div>
  );
}

function ListaDeLaHoja({
  textos,
  opciones,
  grupos,
  consulta,
  alElegir,
}: Readonly<{
  textos: Pick<TextosDeLaHojaDeElegir, "sinResultados">;
  opciones: readonly OpcionDeLaHoja[];
  grupos: readonly GrupoDeclarado[];
  consulta: string;
  alElegir: (valor: string) => void;
}>) {
  const armada = armarLaHoja(opciones, consulta, grupos);
  if (armada.length === 0) {
    return (
      <p className={estilos["vacia"]} role="status">
        {textos.sinResultados}
      </p>
    );
  }
  return armada.map((grupo) => (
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
  ));
}
