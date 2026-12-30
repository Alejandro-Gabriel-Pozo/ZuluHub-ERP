import type { ReactNode } from "react";
import { Aviso } from "../../componentes/Aviso";
import { RUTA_DE_ANULACIONES } from "../venta/rutas-de-venta";
import { FormularioDeAnulaciones } from "./FormularioDeAnulaciones.cliente";
import {
  armarLasAnulaciones,
  type InformeDeAnulacionesParaLaPantalla,
  type TablaArmada,
  type TotalesDeUnTipo,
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

/** Una tabla que se desliza sola (no la página): la zona recibe el foco para moverla con el teclado y lleva el nombre de su bloque. */
function Tabla({
  nombre,
  datos,
  columnaDePersona,
}: {
  nombre: string;
  datos: TablaArmada;
  columnaDePersona: string;
}) {
  const claseDe = (i: number): string | undefined =>
    datos.numericas[i] === true
      ? estilos["numerica"]
      : datos.encabezados[i] === columnaDePersona
        ? estilos["persona"]
        : undefined;
  return (
    <div className={estilos["contenedor"]} role="region" aria-label={nombre} tabIndex={0}>
      <table className={estilos["tabla"]}>
        <thead>
          <tr>
            {datos.encabezados.map((e, i) => (
              <th key={e} scope="col" className={claseDe(i)}>
                {e}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {datos.filas.map((fila, f) => (
            <tr key={f}>
              {fila.map((celda, i) => (
                <td key={i} className={claseDe(i)}>
                  {celda}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Los totales de un bloque, uno por tipo de anulación, cada uno rotulado. */
function Totales({
  titulo,
  nota,
  porTipo,
  columnaDePersona,
}: {
  columnaDePersona: string;
  titulo: string;
  nota?: string;
  porTipo: readonly TotalesDeUnTipo[];
}) {
  return (
    <section>
      <h2>{titulo}</h2>
      {nota === undefined ? null : <p>{nota}</p>}
      {porTipo.map(({ rotulo, tabla }) => (
        <div key={rotulo}>
          <h3>{rotulo}</h3>
          <Tabla
            nombre={`${titulo}: ${rotulo}`}
            datos={tabla}
            columnaDePersona={columnaDePersona}
          />
        </div>
      ))}
    </section>
  );
}

/**
 * «Anulaciones» (DEC-IDE-015): los filtros y tres bloques («Por persona», «Por producto», «Detalle»). SOLO LECTURA. Los totales van separados por «Producto», «Cuenta» y «Ticket»: ninguno los suma (DEC-IDE-016). Página de servidor: el formulario de filtros es el único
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
      {sucursales.length === 0 ? (
        <Aviso tono="info">
          <p>{textos.sinSucursal}</p>
        </Aviso>
      ) : null}
      {error}
      {informe === null ? null : armado === null ? (
        <p>{textos.vacio}</p>
      ) : (
        <>
          <Totales
            columnaDePersona={textos.persona}
            titulo={textos.porPersona}
            nota={textos.nota}
            porTipo={armado.porPersona}
          />
          <Totales
            columnaDePersona={textos.persona}
            titulo={textos.porProducto}
            porTipo={armado.porProducto}
          />
          <Totales
            columnaDePersona={textos.persona}
            titulo={textos.detalle}
            porTipo={armado.detalle}
          />
        </>
      )}
    </div>
  );
}
