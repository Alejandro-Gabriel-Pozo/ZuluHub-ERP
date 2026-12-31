import { EnlaceDeAccion } from "../../../componentes/EnlaceDeAccion";
import { Insignia } from "../../../componentes/Insignia";
import { RUTA_DE_DEVOLUCIONES, rutaDeLasNotas } from "../rutas-de-compras";
import { AnularDevolucion, type PropsDeAnularDevolucion } from "./AnularDevolucion.cliente";
import {
  armarLaFichaDeDevolucion,
  type AccionesDeLaDevolucion,
  type FichaDeDevolucionParaLaPantalla,
} from "./modelo-de-devoluciones";
import type { TextosDeDevoluciones } from "./textos-de-devoluciones";
import estilos from "../Compras.module.css";

export type PropsDePantallaDeDetalleDeDevolucion = Readonly<{
  ficha: FichaDeDevolucionParaLaPantalla;
  textos: TextosDeDevoluciones;
  /** Lo que la persona puede hacer; sin decirlo, nada (todo nace cerrado). */
  acciones?: AccionesDeLaDevolucion;
  /** `anularDevolucionAccion` con la devolución ya ligada; sin ella no se dibuja el botón. */
  accionDeAnular?: PropsDeAnularDevolucion["accion"];
}>;

/**
 * El detalle de una devolución (Compras N4): el proveedor y la fecha, el motivo, las líneas devueltas con su cantidad y, si está anulada, la insignia y el motivo de la anulación. «Anular devolución» solo con
 * la devolución confirmada y el permiso (gerente y administrador). El `h1` («Devolución 14») lo pone el armazón. Sin estado propio: es una página de servidor; el botón es el único componente de cliente.
 */
export function PantallaDeDetalleDeDevolucion({
  ficha,
  textos,
  acciones,
  accionDeAnular,
}: PropsDePantallaDeDetalleDeDevolucion) {
  const f = armarLaFichaDeDevolucion(ficha, textos, acciones);
  return (
    <div className={estilos["cuerpo"]}>
      <EnlaceDeAccion href={RUTA_DE_DEVOLUCIONES} variante="secundaria">
        {textos.titulo}
      </EnlaceDeAccion>
      {f.anulada ? <Insignia tono="peligro">{textos.anulada}</Insignia> : null}
      {f.notaPendiente ? <Insignia tono="aviso">{textos.notaPendiente}</Insignia> : null}
      <p className={estilos["suave"]}>{f.proveedorYFecha}</p>
      <p className={estilos["renglon"]}>
        <span className={estilos["suave"]}>{f.motivo.rotulo}</span>
        <span>{f.motivo.valor}</span>
      </p>
      {f.remito === null ? null : (
        <p className={estilos["renglon"]}>
          <span className={estilos["suave"]}>{f.remito.rotulo}</span>
          <span>{f.remito.valor}</span>
        </p>
      )}
      {f.motivoDeAnulacion === null ? null : (
        <section className={estilos["tarjeta"]}>
          <p className={estilos["renglon"]}>
            <span className={estilos["suave"]}>{f.motivoDeAnulacion.rotulo}</span>
            <span>{f.motivoDeAnulacion.texto}</span>
          </p>
        </section>
      )}
      <ul className={estilos["lista"]}>
        {f.lineas.map((l) => (
          <li key={l.clave} className={estilos["linea"]}>
            <span className={estilos["titulo"]}>{l.nombre}</span>
            <span className={estilos["detalle"]}>{l.cantidad}</span>
          </li>
        ))}
      </ul>
      {f.anular && accionDeAnular !== undefined ? (
        <AnularDevolucion
          accion={accionDeAnular}
          salida={
            ficha.facturaDeLaNotaId === null || acciones?.faltaParaLaNota === undefined
              ? undefined
              : acciones.faltaParaLaNota === null
                ? { href: rutaDeLasNotas(ficha.facturaDeLaNotaId), texto: textos.verLaNota }
                : { aviso: acciones.faltaParaLaNota }
          }
          // Solo los textos que usa: a un componente de cliente no puede pasarse una función.
          textos={{
            anularDevolucion: textos.anularDevolucion,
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
