import { Pila } from "../../primitivas/Pila";
import { Texto } from "../../primitivas/Texto";
import estilos from "./ComprobantesCargados.module.css";
import { FormularioDeAnularComprobante } from "./FormularioDeAnularComprobante.cliente";
import type { DetalleArmado } from "./modelo-de-comprobantes-cargados";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import type { TextosDeAnularComprobante } from "./textos-de-anular-comprobante";

export type PropsDePantallaDeAnularComprobante = Readonly<{
  detalle: DetalleArmado;
  accion: AccionDeFormulario;
  textos: TextosDeAnularComprobante;
}>;

/**
 * La pantalla «Anular» (CVC-3d-2a; maqueta v14, estados 6 y 6b): el comprobante (sus datos principales), el motivo y «Anular». Con notas VIGENTES dice «No se puede anular: tiene notas vigentes.», las muestra con
 * su importe, orienta («Primero se anula la nota.») y NO ofrece «Anular» (el servidor igual lo rechaza si alguien lo fuerza). El título lo pone el armazón (el único `h1`). Sin texto propio: todo llega resuelto.
 */
export function PantallaDeAnularComprobante({
  detalle,
  accion,
  textos,
}: PropsDePantallaDeAnularComprobante) {
  const vigentes = detalle.notas.filter((n) => n.vigente);
  return (
    <Pila separacion={4}>
      <dl className={estilos["datos"]}>
        {detalle.filas.map((f) => (
          <div key={f.rotulo} className={estilos["fila"]}>
            <dt>{f.rotulo}</dt>
            <dd>{f.valor}</dd>
          </div>
        ))}
      </dl>
      {vigentes.length > 0 ? (
        <Pila separacion={2}>
          <Texto>{textos.conNotasVigentes}</Texto>
          <ul className={estilos["renglones"]}>
            {vigentes.map((n) => (
              <li key={n.id} className={estilos["renglon"]}>
                <a href={n.href}>{n.titulo}</a>
                <span className={estilos["importe"]}>{n.importe}</span>
              </li>
            ))}
          </ul>
          <Texto>{textos.primeroLaNota}</Texto>
        </Pila>
      ) : (
        <FormularioDeAnularComprobante accion={accion} textos={textos} />
      )}
    </Pila>
  );
}
