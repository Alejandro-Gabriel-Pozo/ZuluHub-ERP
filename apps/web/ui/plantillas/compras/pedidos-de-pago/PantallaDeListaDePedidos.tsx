import { EnlaceDeAccion } from "../../../componentes/EnlaceDeAccion";
import { formatearImporte } from "../../../patrones/formato-fiscal";
import { fechaYHoraParaMostrar } from "../../../../../../src/primitivas/tiempo/instante-para-mostrar";
import { RUTA_DE_RESPUESTAS_DE_PEDIDOS, rutaDelPedidoDePago } from "../rutas-de-compras";
import { estadoDelPedido, type EstadoDelPedido } from "./modelo-de-pedidos";
import type { TextosDePedidos } from "./textos-de-pedidos";
import estilos from "../Compras.module.css";

export type PedidoDeLaLista = EstadoDelPedido &
  Readonly<{
    pedidoId: string;
    etiqueta: string;
    proveedor: string | null;
    total: string;
    registradoEn: string;
  }>;

/** «Pedidos de pago»: uno por fila (número, proveedor, total, fecha y estado), del más nuevo al más viejo, y el enlace a las respuestas. SOLO LECTURA: página de servidor; el `h1` lo pone el armazón. */
export function PantallaDeListaDePedidos({
  pedidos,
  textos,
}: Readonly<{ pedidos: readonly PedidoDeLaLista[]; textos: TextosDePedidos }>) {
  return (
    <div className={estilos["cuerpo"]}>
      <EnlaceDeAccion href={RUTA_DE_RESPUESTAS_DE_PEDIDOS} variante="secundaria">
        {textos.respuestas}
      </EnlaceDeAccion>
      {pedidos.length === 0 ? (
        <p className={estilos["suave"]}>{textos.sinResultados}</p>
      ) : (
        <ul className={estilos["lista"]}>
          {pedidos.map((p) => (
            <li key={p.pedidoId}>
              <a className={estilos["fila"]} href={rutaDelPedidoDePago(p.pedidoId)}>
                <span className={estilos["titulo"]}>{`${p.etiqueta} · ${p.proveedor ?? "—"}`}</span>{" "}
                <span className={estilos["segunda"]}>
                  {`${formatearImporte(p.total)} · ${fechaYHoraParaMostrar(p.registradoEn)} · ${estadoDelPedido(p, textos)}`}
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
