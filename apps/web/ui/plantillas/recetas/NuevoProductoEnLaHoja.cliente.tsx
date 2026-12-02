"use client";

import { useEffect, useRef, useState } from "react";
import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { Selector } from "../../componentes/Selector";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import { Pila } from "../../primitivas/Pila";
import type { FormularioArmado } from "./modelo-de-formulario-de-receta";

/** Lo que quedó del alta rápida (la misma forma que devuelve el servidor): el producto, si ya existía y si quedó controlando stock. */
export type ProductoCreado = Readonly<{
  productoId: string;
  yaExistia: boolean;
  controlado: boolean;
}>;

/** Lo que devuelve la acción de servidor del alta rápida: el error ya traducido, o lo que quedó. */
export type ResultadoDeCrearProducto = Readonly<
  { error: ErrorPublico } | { error: null; producto: ProductoCreado }
>;

export type PropsDeNuevoProductoEnLaHoja = Readonly<{
  textos: Pick<FormularioArmado["textos"], "queEs" | "nombre" | "unidad" | "guardar" | "cancelar">;
  altaRapida: FormularioArmado["altaRapida"];
  /** Lo que se había escrito en «Buscar»: es el nombre de partida (lo más probable es que sea el producto que falta). */
  nombreInicial: string;
  /** La acción de servidor del alta rápida (`altaRapidaDeProductoAccion`). */
  crear: (datos: FormData) => Promise<ResultadoDeCrearProducto>;
  /** Se llama con lo que quedó y con la clase elegida; quien la usa decide qué hacer (agregarlo a la receta, avisar). */
  alCrear: (producto: ProductoCreado, claseDeUso: string) => void;
  alCancelar: () => void;
}>;

/**
 * «Nuevo producto» dentro de la hoja de ingredientes (maqueta `hoja-de-ingredientes.html`, DEC-PRO-011): ¿Qué es?, Nombre y Unidad; «Guardar» da de alta y «Cancelar» vuelve a la lista. Es el alta rápida
 * de siempre (nombre, clase y unidad; queda «Falta completar»): nada de campos nuevos. La validez y los permisos los decide el servidor; un rechazo (nombre repetido, sin permiso…) sale debajo con
 * lo escrito intacto. Repetir no duplica: cada apertura trae su propia clave de creación (el `id` del producto) y reenviar con la misma clave devuelve el producto ya creado; el segundo toque
 * mientras se envía se ignora. Quien tiene el permiso de crear pero no el de controlar el stock recibe el producto creado con `controlado: false`.
 */
export function NuevoProductoEnLaHoja({
  textos,
  altaRapida,
  nombreInicial,
  crear,
  alCrear,
  alCancelar,
}: PropsDeNuevoProductoEnLaHoja) {
  const [clase, setClase] = useState(altaRapida.claseInicial);
  const [nombre, setNombre] = useState(nombreInicial);
  const [unidad, setUnidad] = useState(altaRapida.unidadInicial);
  const [error, setError] = useState<ErrorPublico | null>(null);
  const [enviando, setEnviando] = useState(false);
  /** La clave de creación de ESTE intento de alta: la misma hasta que se crea o se cancela. */
  const [clave] = useState(() => crypto.randomUUID());
  /** El segundo toque no manda un segundo envío: el estado se actualiza después del toque, la marca no. */
  const enCurso = useRef(false);
  const formulario = useRef<HTMLFormElement>(null);
  // Se llega acá tocando «Nuevo producto» (que desaparece): el foco pasa al primer control, no se pierde.
  useEffect(() => {
    formulario.current?.querySelector<HTMLElement>("select, input")?.focus();
  }, []);

  const guardar = async () => {
    if (enCurso.current) return;
    enCurso.current = true;
    setEnviando(true);
    setError(null);
    try {
      const datos = new FormData();
      datos.set("claveDeCreacion", clave);
      datos.set("claseDeUso", clase);
      datos.set("unidadBaseId", unidad);
      datos.set("nombre", nombre);
      const r = await crear(datos);
      if (r.error !== null) {
        setError(r.error);
        return;
      }
      alCrear(r.producto, clase);
    } finally {
      enCurso.current = false;
      setEnviando(false);
    }
  };

  return (
    <form
      ref={formulario}
      onSubmit={(evento) => {
        evento.preventDefault();
        void guardar();
      }}
    >
      <Pila separacion={3}>
        <Selector
          dato="clase-de-uso-de-producto"
          etiqueta={textos.queEs}
          valor={clase}
          alCambiar={setClase}
          opciones={altaRapida.clases}
        />
        <Campo
          dato="nombre-de-producto"
          etiqueta={textos.nombre}
          autoComplete="off"
          valor={nombre}
          alCambiar={setNombre}
        />
        <Selector
          dato="unidad-de-medida-de-producto"
          etiqueta={textos.unidad}
          valor={unidad}
          alCambiar={setUnidad}
          opciones={altaRapida.unidades}
        />
        {error === null ? null : <ErrorDeRespuesta error={error} />}
        <Boton tipo="submit" enviando={enviando}>
          {textos.guardar}
        </Boton>
        <Boton variante="secundaria" deshabilitado={enviando} alTocar={alCancelar}>
          {textos.cancelar}
        </Boton>
      </Pila>
    </form>
  );
}
