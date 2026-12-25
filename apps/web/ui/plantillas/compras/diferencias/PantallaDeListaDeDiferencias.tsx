import type { ReactNode } from "react";
import { EnlaceDeAccion } from "../../../componentes/EnlaceDeAccion";
import { PaginaSiguiente } from "../../../patrones/PaginaSiguiente";
import type { EnlaceDePaginaSiguiente } from "../../../patrones/paginacion-por-cursor";
import { direccionDeLasDiferencias, rutaDeLaFactura } from "../rutas-de-compras";
import type { FilaDeDiferencia } from "./modelo-de-diferencias";
import type { TextosDeDiferencias } from "./textos-de-diferencias";
import estilos from "../Compras.module.css";

/** «Diferencias de compra»: el filtro por estado, una diferencia por fila (proveedor y factura con su enlace, línea, tipo, importe y estado) y «Resolver» donde llega armado. Página de servidor; el `h1` lo pone el armazón. */
export function PantallaDeListaDeDiferencias({
  filas,
  estado,
  textos,
  paginaSiguiente,
  accionDe,
  tolerancias,
}: Readonly<{
  filas: readonly FilaDeDiferencia[];
  estado: string;
  /** El enlace a las tolerancias, solo con permiso de cambiarlas. */
  tolerancias?: ReactNode;
  textos: TextosDeDiferencias;
  paginaSiguiente: EnlaceDePaginaSiguiente;
  /** El botón de cada fila, solo si hay permiso y corresponde. */
  accionDe: (fila: FilaDeDiferencia) => ReactNode;
}>) {
  return (
    <div className={estilos["cuerpo"]}>
      <nav className={estilos["renglon"]}>
        {Object.entries(textos.estados).map(([clave, etiqueta]) => (
          <EnlaceDeAccion
            key={clave}
            href={direccionDeLasDiferencias(clave)}
            variante={clave === estado ? "primaria" : "secundaria"}
          >
            {etiqueta}
          </EnlaceDeAccion>
        ))}
      </nav>
      {tolerancias}
      {filas.length === 0 ? (
        <p className={estilos["suave"]}>{textos.sinResultados}</p>
      ) : (
        <ListaDeFilas filas={filas} accionDe={accionDe} />
      )}
      <PaginaSiguiente enlace={paginaSiguiente} />
    </div>
  );
}

/** Una diferencia por fila: proveedor y factura con su enlace, línea, tipo, importe, estado y, si espera un documento, lo cubierto y lo que falta. La usan la lista y la pantalla de una sola. */
export function ListaDeFilas({
  filas,
  accionDe,
}: Readonly<{
  filas: readonly FilaDeDiferencia[];
  accionDe: (fila: FilaDeDiferencia) => ReactNode;
}>) {
  return (
    <ul className={estilos["lista"]}>
      {filas.map((f) => (
        <li key={f.diferenciaId} className={estilos["linea"]}>
          <a className={estilos["titulo"]} href={rutaDeLaFactura(f.comprobanteId)}>
            {f.titulo}
          </a>
          <span className={estilos["detalle"]}>{f.detalle}</span>
          {f.precios === null ? null : <span className={estilos["suave"]}>{f.precios}</span>}
          {f.motivo === null ? null : <span className={estilos["suave"]}>{f.motivo}</span>}
          {f.cobertura === null ? null : <span className={estilos["detalle"]}>{f.cobertura}</span>}
          {accionDe(f)}
        </li>
      ))}
    </ul>
  );
}
