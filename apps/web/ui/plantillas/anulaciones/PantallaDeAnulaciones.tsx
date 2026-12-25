import type { ReactNode } from "react";
import { RUTA_DE_ANULACIONES } from "../venta/rutas-de-venta";
import { FormularioDeAnulaciones } from "./FormularioDeAnulaciones.cliente";
import {
  armarLasAnulaciones,
  type InformeDeAnulacionesParaLaPantalla,
  type TablaArmada,
} from "./modelo-de-anulaciones";
import type { TextosDeAnulaciones } from "./textos-de-anulaciones";
import estilos from "./Anulaciones.module.css";

export type PropsDePantallaDeAnulaciones = Readonly<{
  sucursales: readonly Readonly<{ id: string; nombre: string }>[];
  sucursalId: string;
  desde: string;
  hasta: string;
  /** `null`: no hay informe que mostrar (sin sucursal elegida, o el servidor lo rechazó). */
  informe: InformeDeAnulacionesParaLaPantalla | null;
  /** El rechazo del servidor, ya dibujado. */
  error?: ReactNode;
  textos: TextosDeAnulaciones;
}>;

function Bloque({
  titulo,
  nota,
  datos,
}: {
  titulo: string;
  nota?: string | undefined;
  datos: TablaArmada;
}) {
  return (
    <section>
      <h2>{titulo}</h2>
      {nota === undefined ? null : <p>{nota}</p>}
      {/* La tabla se desliza sola (no la página): la zona recibe el foco para moverla con el teclado. */}
      <div className={estilos["contenedor"]} role="region" aria-label={titulo} tabIndex={0}>
        <table className={estilos["tabla"]}>
          <thead>
            <tr>
              {datos.encabezados.map((e, i) => (
                <th
                  key={e}
                  scope="col"
                  className={datos.numericas[i] === true ? estilos["numerica"] : undefined}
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
                  <td
                    key={i}
                    className={datos.numericas[i] === true ? estilos["numerica"] : undefined}
                  >
                    {celda}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/**
 * «Anulaciones» (DEC-IDE-015): los filtros y tres bloques («Por persona», «Por producto», «Detalle»). SOLO LECTURA. La nota de «Por persona» se ve siempre que hay filas. Página de servidor: el formulario de filtros es el único
 * componente de cliente. El `h1` lo pone el armazón.
 */
export function PantallaDeAnulaciones({
  sucursales,
  sucursalId,
  desde,
  hasta,
  informe,
  error,
  textos,
}: PropsDePantallaDeAnulaciones) {
  const armado = informe === null ? null : armarLasAnulaciones(informe, textos);
  return (
    <div className={estilos["cuerpo"]}>
      <FormularioDeAnulaciones
        key={`${sucursalId}|${desde}|${hasta}`}
        accion={RUTA_DE_ANULACIONES}
        sucursales={sucursales}
        sucursalId={sucursalId}
        desde={desde}
        hasta={hasta}
        textos={{
          sucursal: textos.sucursal,
          elegirSucursal: textos.elegirSucursal,
          desde: textos.desde,
          hasta: textos.hasta,
          aplicar: textos.aplicar,
        }}
      />
      {error}
      {informe === null ? null : armado === null ? (
        <p>{textos.vacio}</p>
      ) : (
        <>
          <Bloque titulo={textos.porPersona} nota={textos.nota} datos={armado.porPersona} />
          <Bloque titulo={textos.porProducto} datos={armado.porProducto} />
          <Bloque titulo={textos.detalle} datos={armado.detalle} />
        </>
      )}
    </div>
  );
}
