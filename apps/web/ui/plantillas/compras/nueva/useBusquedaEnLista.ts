import { useState } from "react";
import type { Respuesta } from "../../../../../../src/capacidades/experiencia/respuesta";
import { useLecturaDemorada, type LecturaDemorada } from "./useLecturaDemorada";

/**
 * La búsqueda de un buscador que además se abre con el campo VACÍO (`alAbrirSinTexto` de `BuscadorEnLista`): con algo escrito busca eso; vacío y abierto pide los primeros (texto `""`, el servidor pone el tope
 * y el orden); cerrado y vacío, o `null` (ya hay algo elegido), no pide nada. Previene: un buscador que no parece un buscador, y leer la lista de quien ni tocó el campo. Chequeo: `PantallaDeNuevaCompra.test.tsx` («los buscadores con el campo vacío»).
 */
export function useBusquedaEnLista<R>(
  consulta: string | null,
  leer: (texto: string) => Promise<Respuesta<R>>,
  esperaMs?: number,
): LecturaDemorada<R> & Readonly<{ alAbrirSinTexto: (abierto: boolean) => void }> {
  const [abierto, setAbierto] = useState(false);
  const texto = consulta === null ? null : consulta.trim() !== "" ? consulta : abierto ? "" : null;
  return { ...useLecturaDemorada(texto, leer, esperaMs), alAbrirSinTexto: setAbierto };
}
