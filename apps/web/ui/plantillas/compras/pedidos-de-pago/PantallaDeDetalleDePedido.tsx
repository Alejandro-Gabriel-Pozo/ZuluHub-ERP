import type { ReactNode } from "react";
import { fechaYHoraParaMostrar } from "../../../../../../src/primitivas/tiempo/instante-para-mostrar";
import { EnlaceDeAccion } from "../../../componentes/EnlaceDeAccion";
import { formatearImporte, formatearImporteSinCortes } from "../../../patrones/formato-fiscal";
import { facturasParaElegir } from "../cuenta/modelo-de-pagos";
import { RUTA_DE_PEDIDOS_DE_PAGO, rutaDeLaFactura } from "../rutas-de-compras";
import { estadoDelPedido, type EstadoDelPedido } from "./modelo-de-pedidos";
import type { CausaDeNoEnviado, TextosDePedidos } from "./textos-de-pedidos";
import estilos from "../Compras.module.css";

export type PedidoDeLaFicha = EstadoDelPedido &
  Readonly<{
    proveedor: string | null;
    total: string;
    nota: string | null;
    motivoDeAnulacion: string | null;
    facturas: readonly Readonly<{
      comprobanteId: string;
      tipo: string | null;
      puntoDeVenta: number | null;
      numero: number | null;
      importe: string;
      pago?: Readonly<{ pagado: string; pendiente: string }> | null | undefined;
    }>[];
    pagadas?: Readonly<{ n: number; de: number }> | null | undefined;
    avisos?: readonly Readonly<{ avisoId: string; linea: string; estado: string }>[] | undefined;
    envios: readonly Readonly<{
      intento: number;
      enviado: boolean;
      registradoEn: string;
      causa: CausaDeNoEnviado | null;
    }>[];
  }>;

/** El detalle de un pedido: proveedor, total, estado, facturas, nota, cada intento de correo (con el porqué si no salió) y, si está anulado, el motivo. Los botones llegan armados (solo si hay permiso y corresponde). Página de servidor. */
export function PantallaDeDetalleDePedido({
  reintentar,
  pedido,
  textos,
  acciones,
}: Readonly<{
  pedido: PedidoDeLaFicha;
  textos: TextosDePedidos;
  acciones: ReactNode;
  /** El botón para reenviar un aviso que no salió, al lado de su renglón (solo con permiso). */
  reintentar?: ((avisoId: string) => ReactNode) | undefined;
}>) {
  const nombres = facturasParaElegir(
    pedido.facturas.map((f) => ({ ...f, vencimientoDePago: null, pendiente: f.importe })),
  );
  const renglon = (rotulo: string, valor: string) => (
    <p className={estilos["renglon"]}>
      <span className={estilos["suave"]}>{rotulo}</span>
      <span>{valor}</span>
    </p>
  );
  const pagos = new Map(pedido.facturas.map((f) => [f.comprobanteId, f.pago ?? null]));
  const pagoDe = (comprobanteId: string) => {
    const pago = pagos.get(comprobanteId) ?? null;
    return pago === null ? null : (
      <span className={estilos["suave"]}>
        {textos.pagadoPendiente
          .replace("{pagado}", () => formatearImporteSinCortes(pago.pagado))
          .replace("{pendiente}", () => formatearImporteSinCortes(pago.pendiente))}
      </span>
    );
  };
  return (
    <div className={estilos["cuerpo"]}>
      <EnlaceDeAccion href={RUTA_DE_PEDIDOS_DE_PAGO} variante="secundaria">
        {textos.titulo}
      </EnlaceDeAccion>
      <p className={estilos["suave"]}>{estadoDelPedido(pedido, textos)}</p>
      {pedido.correo === "REBOTADO" && !pedido.anulado ? (
        <p className={estilos["renglon"]} role="status">
          {textos.noLlego}
        </p>
      ) : null}
      {renglon(textos.proveedor, pedido.proveedor ?? "—")}
      {renglon(textos.total, formatearImporte(pedido.total))}
      {pedido.nota === null ? null : renglon(textos.nota, pedido.nota)}
      {pedido.motivoDeAnulacion === null ? null : renglon(textos.motivo, pedido.motivoDeAnulacion)}
      {pedido.pagadas == null ? null : (
        <p className={estilos["suave"]}>
          {textos.pagadas
            .replace("{n}", String(pedido.pagadas.n))
            .replace("{total}", String(pedido.pagadas.de))}
        </p>
      )}
      <ul className={estilos["lista"]}>
        {nombres.map((f) => (
          <li key={f.comprobanteId} className={estilos["linea"]}>
            <a className={estilos["titulo"]} href={rutaDeLaFactura(f.comprobanteId)}>
              {f.nombre}
            </a>
            <span className={estilos["detalle"]}>{formatearImporte(f.pendiente)}</span>
            {pagoDe(f.comprobanteId)}
          </li>
        ))}
      </ul>
      {pedido.envios.length === 0 ? null : (
        <ul className={estilos["lista"]}>
          {pedido.envios.map((e) => (
            <li key={e.intento} className={estilos["linea"]}>
              <span className={estilos["suave"]}>
                {`${e.enviado ? textos.enviado : textos.noSePudoEnviar} · ${fechaYHoraParaMostrar(e.registradoEn)}`}
              </span>
              {e.enviado || e.causa === null ? null : (
                <span className={estilos["detalle"]}>{textos.causas[e.causa]}</span>
              )}
            </li>
          ))}
        </ul>
      )}
      {(pedido.avisos ?? []).map((a) => (
        <div key={a.avisoId} className={estilos["linea"]}>
          <p className={estilos["renglon"]} role="status">
            {a.estado === "FALLO" ? `${a.linea} · ${textos.noSePudoEnviar}` : a.linea}
          </p>
          {a.estado === "FALLO" ? reintentar?.(a.avisoId) : null}
        </div>
      ))}
      {acciones}
    </div>
  );
}
