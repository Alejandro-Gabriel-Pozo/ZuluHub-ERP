"use client";

import { useEffect, useRef, useState } from "react";
import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";
import { Boton } from "../../componentes/Boton.cliente";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import {
  CamposDeAltaRapida,
  type PropsDeCamposDeAltaRapida,
} from "../catalogo/CamposDeAltaRapida.cliente";
import { Pila } from "../../primitivas/Pila";
import type { FormularioArmado } from "./modelo-de-formulario-de-receta";

/** Lo que quedó del alta rápida (la misma forma que devuelve el servidor): el producto, si ya existía, si quedó controlando stock y si falta controlarlo (`sinControlar`; la regla de qué clases se controlan la decide el servidor). */
export type ProductoCreado = Readonly<{
  productoId: string;
  yaExistia: boolean;
  controlado: boolean;
  sinControlar: boolean;
}>;

/** Lo que devuelve la acción de servidor del alta rápida: el error ya traducido, o lo que quedó. */
export type ResultadoDeCrearProducto<P = ProductoCreado> = Readonly<
  { error: ErrorPublico } | { error: null; producto: P }
>;

export type PropsDeNuevoProductoEnLaHoja<P = ProductoCreado> = Readonly<{
  textos: Pick<FormularioArmado["textos"], "queEs" | "nombre" | "unidad" | "guardar" | "cancelar">;
  altaRapida: FormularioArmado["altaRapida"];
  /** Lo que se había escrito en «Buscar»: es el nombre de partida (lo más probable es que sea el producto que falta). */
  nombreInicial: string;
  /** La alícuota de IVA opcional (DEC-COM-210): solo el alta desde la compra la ofrece. */
  alicuota?: Pick<
    NonNullable<PropsDeCamposDeAltaRapida["alicuota"]>,
    "etiqueta" | "sinElegir" | "opciones"
  >;
  /** La acción de servidor del alta (`altaRapidaDeProductoAccion` o la de la compra). */
  crear: (datos: FormData) => Promise<ResultadoDeCrearProducto<P>>;
  /** Se llama con lo que quedó; quien la usa decide qué hacer (agregarlo a la receta o a la compra, avisar). */
  alCrear: (producto: P) => void;
  alCancelar: () => void;
}>;

/**
 * «Nuevo producto» dentro de la hoja de ingredientes (maqueta `hoja-de-ingredientes.html`, DEC-PRO-011): ¿Qué es?, Nombre y Unidad; «Guardar» da de alta y «Cancelar» vuelve a la lista. Es el alta rápida
 * de siempre (nombre, clase y unidad; queda «Falta completar»): nada de campos nuevos. La validez y los permisos los decide el servidor; un rechazo (nombre repetido, sin permiso…) sale debajo con
 * lo escrito intacto. Repetir no duplica: cada apertura trae su propia clave de creación (el `id` del producto) y reenviar con la misma clave devuelve el producto ya creado; el segundo toque
 * mientras se envía se ignora. Quien tiene el permiso de crear pero no el de controlar el stock recibe el producto creado con `controlado: false`.
 */
export function NuevoProductoEnLaHoja<P = ProductoCreado>({
  textos,
  altaRapida,
  nombreInicial,
  alicuota,
  crear,
  alCrear,
  alCancelar,
}: PropsDeNuevoProductoEnLaHoja<P>) {
  const [clase, setClase] = useState(altaRapida.claseInicial);
  const [nombre, setNombre] = useState(nombreInicial);
  const [unidad, setUnidad] = useState(altaRapida.unidadInicial);
  const [alicuotaElegida, setAlicuotaElegida] = useState("");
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
      if (alicuota !== undefined) datos.set("alicuota", alicuotaElegida);
      const r = await crear(datos);
      if (r.error !== null) {
        setError(r.error);
        return;
      }
      alCrear(r.producto);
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
        <CamposDeAltaRapida
          textos={textos}
          opciones={altaRapida}
          valores={{ clase, nombre, unidad }}
          {...(alicuota === undefined
            ? {}
            : {
                alicuota: {
                  ...alicuota,
                  valor: alicuotaElegida,
                  alCambiar: setAlicuotaElegida,
                },
              })}
          alCambiar={(cambio) => {
            if (cambio.clase !== undefined) setClase(cambio.clase);
            if (cambio.nombre !== undefined) setNombre(cambio.nombre);
            if (cambio.unidad !== undefined) setUnidad(cambio.unidad);
          }}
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
