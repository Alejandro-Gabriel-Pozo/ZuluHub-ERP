import { EnlaceDeAccion } from "../../../componentes/EnlaceDeAccion";
import { Insignia } from "../../../componentes/Insignia";
import { RUTA_DE_ORDENES } from "../rutas-de-compras";
import { AccionesDeLaOrden } from "./AccionesDeLaOrden.cliente";
import {
  armarLaFichaDeOrden,
  type AccionesDeLaOrden as PermisosDeLaOrden,
  type FichaDeOrdenParaLaPantalla,
} from "./modelo-de-ordenes";
import type { ResultadoDeLaOrden } from "./resultado-de-orden";
import type { TextosDeOrdenes } from "./textos-de-ordenes";
import estilos from "../Compras.module.css";

type AccionDeLaOrden = (previo: ResultadoDeLaOrden, datos: FormData) => Promise<ResultadoDeLaOrden>;

export type PropsDePantallaDeDetalleDeOrden = Readonly<{
  ficha: FichaDeOrdenParaLaPantalla;
  textos: TextosDeOrdenes;
  /** Lo que la persona puede hacer; sin decirlo, nada (todo nace cerrado). */
  acciones?: PermisosDeLaOrden;
  /** Las acciones con la orden ya ligada; sin ellas no se dibujan los botones. */
  accionDePedir?: AccionDeLaOrden;
  accionDeAnular?: AccionDeLaOrden;
}>;

/**
 * El detalle de una orden (N4; maqueta `orden.html`, estados «Borrador», «Pedida», «Cerrada» y «Anulada»): el estado guardado y, al lado, cuánto llegó (se calcula con lo recibido); el proveedor, la sucursal de destino
 * y la entrega prevista; las líneas con lo pedido, lo recibido y, solo para quien ve costos, el precio. «Pedir» solo en un borrador; «Anular» en un borrador o una pedida; «Recibir» en una pedida a la que le falta
 * mercadería: cada uno con su permiso. Una orden pedida no se edita. El `h1` («Orden 12») lo pone el armazón. Sin estado propio: es una página de servidor; los botones de pedir y anular son el único componente de cliente.
 */
export function PantallaDeDetalleDeOrden({
  ficha,
  textos,
  acciones,
  accionDePedir,
  accionDeAnular,
}: PropsDePantallaDeDetalleDeOrden) {
  const f = armarLaFichaDeOrden(ficha, textos, acciones);
  return (
    <div className={estilos["cuerpo"]}>
      <EnlaceDeAccion href={RUTA_DE_ORDENES} variante="secundaria">
        {textos.titulo}
      </EnlaceDeAccion>
      <Insignia tono={f.anulada ? "peligro" : "neutro"}>{f.estado}</Insignia>
      {f.cobertura === null ? null : <Insignia tono="neutro">{f.cobertura}</Insignia>}
      {f.datos.map((d) => (
        <p key={d.clave} className={estilos["renglon"]}>
          <span className={estilos["suave"]}>{d.rotulo}</span>
          <span>{d.valor}</span>
        </p>
      ))}
      <ul className={estilos["lista"]}>
        {f.lineas.map((l) => (
          <li key={l.clave} className={estilos["linea"]}>
            <span className={estilos["titulo"]}>{l.nombre}</span>
            <span className={estilos["detalle"]}>{l.pedido}</span>
            {l.recibido === null ? null : <span className={estilos["detalle"]}>{l.recibido}</span>}
            {l.precio === null ? null : <span className={estilos["detalle"]}>{l.precio}</span>}
          </li>
        ))}
      </ul>
      {f.recibirHref === null ? null : (
        <EnlaceDeAccion href={f.recibirHref}>{textos.recibir}</EnlaceDeAccion>
      )}
      {(f.pedir || f.anular) && accionDePedir !== undefined && accionDeAnular !== undefined ? (
        <AccionesDeLaOrden
          puedePedir={f.pedir}
          puedeAnular={f.anular}
          accionDePedir={accionDePedir}
          accionDeAnular={accionDeAnular}
          // Solo los textos que usa: a un componente de cliente no puede pasarse una función.
          textos={{
            pedir: textos.pedir,
            anular: textos.anular,
            motivo: textos.motivo,
            cancelar: textos.cancelar,
            cerrar: textos.cerrar,
          }}
        />
      ) : null}
    </div>
  );
}
