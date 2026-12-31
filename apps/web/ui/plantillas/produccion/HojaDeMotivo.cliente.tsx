"use client";

import type { CodigoDeStock } from "../../../../../src/capacidades/experiencia/respuesta-de-stock";
import { Campo } from "../../componentes/Campo";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import {
  HojaDeAccionConMotivo,
  type ResultadoDeHoja,
} from "../../patrones/HojaDeAccionConMotivo.cliente";
import { Texto } from "../../primitivas/Texto";

export type PropsDeHojaDeMotivo = Readonly<{
  /** La acción del servidor, ya ligada a la orden (`bind`): cancelar o anular. */
  accion: AccionDeFormulario;
  /** El botón que abre la hoja y el que confirma: el mismo verbo («Anular la orden»). */
  boton: string;
  /** La acción ya no se ofrece: sin botón, con la hoja abierta todavía a la vista. */
  sinAbrir?: boolean | undefined;
  /** El título de la hoja («Anular la orden 13»). */
  titulo: string;
  textos: Readonly<{
    motivo: string;
    cancelar: string;
    cerrar: string;
    /** Qué pasa al confirmar (solo al anular); `null` no lleva. */
    explicacion: string | null;
    /** Lo que se dice cuando no hay conexión: la confirmación sale apagada (no hay modo sin conexión). */
    sinConexion: string;
  }>;
}>;

const INICIAL: ResultadoDeHoja = { estado: "INICIAL" };

const CODIGO_DE_AVISO = "STOCK_CONTROL_AVISA" satisfies CodigoDeStock;
const esElAviso = (r: ResultadoDeHoja): boolean =>
  r.estado === "ERROR" && r.error.codigo === CODIGO_DE_AVISO;

/**
 * La hoja de motivo de la ficha de una orden de producción (maqueta `produccion.html`, hoja «Anular la orden», 09/11/2026; decisión del 15/11/2026: cancelar usa la misma hoja): el envío, el error, el foco y
 * el motivo en blanco son los de `HojaDeAccionConMotivo`; acá solo el campo «Motivo» con su explicación y el paso de la acción de la orden (que redirige al salir bien y devuelve solo el error) a esa hoja.
 * El servidor vuelve a validar el motivo (largo y caracteres) y el permiso. Repetir el envío no duplica: cancelar y anular deciden por estado (`yaEstaba`).
 */
export function HojaDeMotivo({ accion, sinAbrir, boton, titulo, textos }: PropsDeHojaDeMotivo) {
  // Tras «Va a quedar en negativo», el siguiente envío lo confirma (al anular con parte usada). Cerrar la hoja olvida el aviso: `previo` vuelve a ser el inicial.
  const alServidor = async (previo: ResultadoDeHoja, datos: FormData): Promise<ResultadoDeHoja> => {
    if (esElAviso(previo)) datos.set("confirmar", "1");
    const { error } = await accion({ error: null }, datos);
    return error === null ? INICIAL : { estado: "ERROR", error };
  };
  return (
    <HojaDeAccionConMotivo
      accion={alServidor}
      inicial={INICIAL}
      sinAbrir={sinAbrir}
      botonDeAbrir={boton}
      botonDeConfirmar={boton}
      titulo={titulo}
      tono="neutro"
      proposito="confirmar"
      textos={{ cancelar: textos.cancelar, cerrar: textos.cerrar }}
      sinConexion={textos.sinConexion}
      // El segundo toque de un doble toque no confirma un aviso que nadie leyó.
      esUnAvisoQueConfirma={esElAviso}
      campo={({ valor, alCambiar }) => (
        <>
          {textos.explicacion === null ? null : <Texto>{textos.explicacion}</Texto>}
          <Campo
            dato="motivo-de-orden-de-produccion"
            etiqueta={textos.motivo}
            nombre="motivo"
            valor={valor}
            alCambiar={alCambiar}
            autoComplete="off"
          />
        </>
      )}
    />
  );
}
