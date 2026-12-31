import type { ReactNode } from "react";
import { EnlaceDeAccion } from "../../../componentes/EnlaceDeAccion";
import { RUTA_DE_EXPORTAR_EL_GASTO_POR_RUBRO, RUTA_DEL_GASTO_POR_RUBRO } from "../rutas-de-compras";
import type { TextosDeCompras } from "../textos-de-compras";
import { FormularioDelGastoPorRubro } from "./FormularioDelGastoPorRubro.cliente";
import {
  armarElInformeParaLaPantalla,
  type GastoPorRubroParaLaPantalla,
  type TablaArmada,
} from "./modelo-del-gasto-por-rubro";
import estilos from "../Compras.module.css";
import tabla from "./GastoPorRubro.module.css";

export type PropsDePantallaDelGastoPorRubro = Readonly<{
  /** El informe del período aplicado; `null` si todavía no se eligió ninguno (solo se ve el formulario). */
  informe: GastoPorRubroParaLaPantalla | null;
  textos: TextosDeCompras;
  /** El título de la pantalla: es el nombre de la zona deslizable de la tabla principal. */
  titulo: string;
  /** Los dos títulos de la pantalla que no están en los textos de Compras: la sección de las salidas con factura. */
  tituloDeLasSalidasConFactura: string;
  /** El período que se aplicó (lo que el servidor tomó de la dirección). */
  desde: string | null;
  hasta: string | null;
  /** Por qué no se pudo armar con ese período: va debajo del formulario. */
  motivo?: ReactNode;
}>;

function Tabla({
  nombre,
  datos,
  pie,
}: {
  nombre: string;
  datos: TablaArmada;
  pie?: readonly string[] | undefined;
}) {
  return (
    // La tabla se desliza sola (no la página): la zona recibe el foco para moverla con el teclado.
    <div className={tabla["contenedor"]} role="region" aria-label={nombre} tabIndex={0}>
      <table className={tabla["tabla"]}>
        <thead>
          <tr>
            {datos.encabezados.map((e, i) => (
              <th
                key={`${i}-${e}`}
                scope="col"
                className={datos.numericas[i] === true ? tabla["numerica"] : undefined}
              >
                {e}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {datos.filas.map((fila, f) => (
            <tr key={f}>
              {fila.map((celda, i) => (
                <td key={i} className={datos.numericas[i] === true ? tabla["numerica"] : undefined}>
                  {celda}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {pie === undefined ? null : (
          <tfoot>
            <tr>
              {pie.map((celda, i) => (
                <td key={i} className={datos.numericas[i] === true ? tabla["numerica"] : undefined}>
                  {celda}
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

/**
 * «Gasto por rubro y sucursal» (GS-4): el período, un enlace «Exportar», la tabla con sus totales, la nota del IVA y la sección «Salidas con factura». SOLO LECTURA: ningún botón de acción. Las tablas son las mismas hojas que baja el
 * Excel. LA NOTA SE VE SIEMPRE que hay un informe (aunque una fuente dé cero o no haya filas): no depende de los datos. Sin estado ni hooks propios: es una página de servidor (el formulario del período es el único componente de
 * cliente). El `h1` lo pone el armazón.
 */
export function PantallaDelGastoPorRubro({
  informe,
  textos,
  titulo,
  tituloDeLasSalidasConFactura,
  desde,
  hasta,
  motivo = null,
}: PropsDePantallaDelGastoPorRubro) {
  const direccionDelArchivo =
    informe === null
      ? null
      : `${RUTA_DE_EXPORTAR_EL_GASTO_POR_RUBRO}?${new URLSearchParams([
          ["desde", informe.desde],
          ["hasta", informe.hasta],
        ]).toString()}`;
  const armado = informe === null ? null : armarElInformeParaLaPantalla(informe);
  return (
    <div className={estilos["cuerpo"]}>
      {direccionDelArchivo === null ? null : (
        <EnlaceDeAccion href={direccionDelArchivo} variante="secundaria">
          {textos.exportar}
        </EnlaceDeAccion>
      )}
      <FormularioDelGastoPorRubro
        key={`${desde ?? ""}|${hasta ?? ""}`}
        accion={RUTA_DEL_GASTO_POR_RUBRO}
        desde={desde}
        hasta={hasta}
        textos={{ desde: textos.desde, hasta: textos.hasta, aplicar: textos.aplicarFiltros }}
      />
      {motivo}
      {armado === null ? null : (
        <>
          <Tabla nombre={titulo} datos={armado.principal} pie={armado.totales} />
          <p>{armado.nota}</p>
          <h2>{tituloDeLasSalidasConFactura}</h2>
          <Tabla nombre={tituloDeLasSalidasConFactura} datos={armado.conFactura} />
        </>
      )}
    </div>
  );
}
