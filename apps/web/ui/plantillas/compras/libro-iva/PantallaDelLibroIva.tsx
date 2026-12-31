import type { ReactNode } from "react";
import { Aviso } from "../../../componentes/Aviso";
import { EnlaceDeAccion } from "../../../componentes/EnlaceDeAccion";
import { RUTA_DE_EXPORTAR_EL_LIBRO_IVA, RUTA_DEL_LIBRO_IVA } from "../rutas-de-compras";
import type { TextosDeCompras } from "../textos-de-compras";
import { FormularioDelLibroIva } from "./FormularioDelLibroIva.cliente";
import { armarElLibroParaMostrar, type LibroIvaParaLaPantalla } from "./modelo-del-libro-iva";
import estilos from "../Compras.module.css";
import tabla from "./LibroIva.module.css";

export type PropsDePantallaDelLibroIva = Readonly<{
  /** El libro del período aplicado; `null` si todavía no se eligió ninguno (solo se ve el formulario). */
  libro: LibroIvaParaLaPantalla | null;
  textos: TextosDeCompras;
  /** El título de la pantalla: es el nombre de la zona deslizable de la tabla. */
  titulo: string;
  /** El período que se aplicó (lo que el servidor tomó de la dirección). */
  desde: string | null;
  hasta: string | null;
  /** Por qué no se pudo armar con ese período: va debajo del formulario. */
  motivo?: ReactNode;
}>;

/**
 * «Libro IVA Compras» (PR-LIVA-1): el período, un enlace «Exportar» y la tabla del libro con sus totales por columna. SOLO LECTURA: ningún botón de acción. La tabla es la misma hoja que baja el Excel. Sin estado ni hooks propios:
 * es una página de servidor (el formulario del período es el único componente de cliente). El `h1` lo pone el armazón.
 */
export function PantallaDelLibroIva({
  libro,
  textos,
  titulo,
  desde,
  hasta,
  motivo = null,
}: PropsDePantallaDelLibroIva) {
  const direccionDelArchivo =
    libro === null
      ? null
      : `${RUTA_DE_EXPORTAR_EL_LIBRO_IVA}?${new URLSearchParams([
          ["desde", libro.desde],
          ["hasta", libro.hasta],
        ]).toString()}`;
  const armado = libro === null ? null : armarElLibroParaMostrar(libro);
  return (
    <div className={estilos["cuerpo"]}>
      {direccionDelArchivo === null ? null : (
        <EnlaceDeAccion href={direccionDelArchivo} variante="secundaria">
          {textos.exportar}
        </EnlaceDeAccion>
      )}
      <FormularioDelLibroIva
        key={`${desde ?? ""}|${hasta ?? ""}`}
        accion={RUTA_DEL_LIBRO_IVA}
        desde={desde}
        hasta={hasta}
        textos={{ desde: textos.desde, hasta: textos.hasta, aplicar: textos.aplicarFiltros }}
      />
      {motivo}
      {libro === null || libro.aviso === null ? null : <Aviso tono="aviso">{libro.aviso}</Aviso>}
      {armado === null ? null : (
        // La tabla se desliza sola (no la página): la zona recibe el foco para moverla con el teclado.
        <div className={tabla["contenedor"]} role="region" aria-label={titulo} tabIndex={0}>
          <table className={tabla["tabla"]}>
            <thead>
              <tr>
                {armado.encabezados.map((e, i) => (
                  <th
                    key={`${i}-${e}`}
                    scope="col"
                    className={armado.numericas[i] === true ? tabla["numerica"] : undefined}
                  >
                    {e}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {armado.filas.map((fila, f) => (
                <tr key={f}>
                  {fila.map((celda, i) => (
                    <td
                      key={i}
                      className={armado.numericas[i] === true ? tabla["numerica"] : undefined}
                    >
                      {celda}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                {armado.totales.map((celda, i) => (
                  <td
                    key={i}
                    className={armado.numericas[i] === true ? tabla["numerica"] : undefined}
                  >
                    {celda}
                  </td>
                ))}
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}
