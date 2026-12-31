import type { ReactNode } from "react";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { Insignia } from "../../componentes/Insignia";
import { Pila } from "../../primitivas/Pila";
import estilos from "./ComprobantesCargados.module.css";
import type { DetalleArmado } from "./modelo-de-comprobantes-cargados";
import type { TextosDeComprobantesCargados } from "./textos-de-comprobantes-cargados";

export type PropsDePantallaDelComprobanteCargado = Readonly<{
  detalle: DetalleArmado;
  textos: Pick<TextosDeComprobantesCargados, "conceptos" | "notasSobreLaFactura" | "historia">;
  /** A dónde lleva «Anular» (`null`: no se ofrece: sin permiso, o el comprobante ya está anulado). */
  anular: string | null;
  textoDeAnular: string;
  /** A dónde lleva «Corregir» (`null`: no se ofrece: sin permiso, anulado o no es una factura A, B o C). Opcional: las pantallas que no lo ofrecen no lo pasan. */
  corregir?: string | null;
  textoDeCorregir?: string;
  /** «Cobros vinculados» (CVC-3), ya armado; las pantallas que no lo muestran no lo pasan. */
  cobros?: ReactNode;
}>;

/**
 * El detalle de un comprobante cargado, de solo lectura (CVC-3b-2; maqueta v14, estado 5 recortado a lo que 3b ya lee): fecha, cliente, sucursal, total y medio de pago guardado; los conceptos con su importe (no en un
 * tique ni en una factura T: de ellos solo sale el total); «Notas sobre esta factura»; y la «Historia». El anulado muestra «Anulado» y su motivo o por cuál se reemplazó. «Anular» (CVC-3d-2a) solo con permiso y en un comprobante que no está anulado; sin «Volver» (S-4 de la ficha). El título lo pone el armazón (el único `h1`). Sin ningún texto propio: todo llega resuelto.
 */
export function PantallaDelComprobanteCargado({
  detalle,
  textos,
  anular,
  textoDeAnular,
  corregir = null,
  textoDeCorregir = "",
  cobros = null,
}: PropsDePantallaDelComprobanteCargado) {
  return (
    <div className={estilos["detalle"]}>
      {corregir === null ? null : (
        <EnlaceDeAccion href={corregir} variante="secundaria">
          {textoDeCorregir}
        </EnlaceDeAccion>
      )}
      {anular === null ? null : (
        <EnlaceDeAccion href={anular} variante="secundaria">
          {textoDeAnular}
        </EnlaceDeAccion>
      )}
      {detalle.estado === null && detalle.anulacion === null && detalle.sobre === null ? null : (
        <p className={estilos["suave"]}>
          {detalle.estado === null ? null : (
            <Insignia tono={detalle.anulacion === null ? "neutro" : "aviso"}>
              {detalle.estado}
            </Insignia>
          )}
          {detalle.anulacion === null ? null : ` ${detalle.anulacion}`}
          {detalle.sobre === null ? null : ` ${detalle.sobre}`}
        </p>
      )}
      <dl className={estilos["datos"]}>
        {detalle.filas.map((f) => (
          <div key={f.rotulo} className={estilos["fila"]}>
            <dt>{f.rotulo}</dt>
            <dd>{f.valor}</dd>
          </div>
        ))}
      </dl>
      {cobros}
      {detalle.conceptos === null ? null : (
        <Pila separacion={2}>
          <h2>{textos.conceptos}</h2>
          <ul className={estilos["renglones"]}>
            {detalle.conceptos.map((c, i) => (
              <li key={`${String(i)}-${c.nombre}`} className={estilos["renglon"]}>
                <span>{c.alicuota === null ? c.nombre : `${c.nombre} · ${c.alicuota}`}</span>
                <span className={estilos["importe"]}>{c.importe}</span>
              </li>
            ))}
          </ul>
        </Pila>
      )}
      {detalle.notas.length === 0 ? null : (
        <Pila separacion={2}>
          <h2>{textos.notasSobreLaFactura}</h2>
          <ul className={estilos["renglones"]}>
            {detalle.notas.map((n) => (
              <li key={n.id} className={estilos["renglon"]}>
                <a href={n.href}>{n.titulo}</a>
                <span className={estilos["importe"]}>{n.importe}</span>
              </li>
            ))}
          </ul>
        </Pila>
      )}
      {detalle.historia.length === 0 ? null : (
        <Pila separacion={2}>
          <h2>{textos.historia}</h2>
          <ul className={estilos["renglones"]}>
            {detalle.historia.map((linea) => (
              <li key={linea} className={estilos["suave"]}>
                {linea}
              </li>
            ))}
          </ul>
        </Pila>
      )}
    </div>
  );
}
