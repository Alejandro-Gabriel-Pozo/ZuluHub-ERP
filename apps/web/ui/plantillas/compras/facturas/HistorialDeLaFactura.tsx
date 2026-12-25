import {
  HojaDeAnularPedido,
  type AccionDeAnularPedido,
  type PropsDeHojaDeAnularPedido,
} from "../pedidos-de-pago/HojaDeAnularPedido.cliente";
import { armarElHistorial, type RastroParaLaPantalla } from "./modelo-del-historial";
import type { TextosDelHistorial } from "./textos-del-historial";
import estilos from "../Compras.module.css";

export type PropsDelHistorialDeLaFactura = Readonly<{
  rastro: RastroParaLaPantalla;
  textos: TextosDelHistorial;
  /** Para anular un pedido cuyo correo no salió; sin ella (sin permiso) no hay botón. */
  anular?: Readonly<{
    accion: (pedidoId: string) => AccionDeAnularPedido;
    textos: PropsDeHojaDeAnularPedido["textos"];
  }>;
}>;

/**
 * El historial de la factura, arriba del detalle (tramo 3b): sin título; el único botón es «Anular un pedido de pago», de un pedido cuyo correo no salió. Sin hechos no se dibuja nada. Qué hechos y qué personas salen lo decide el servidor (`rastroDeLaFactura`); acá solo se muestran.
 */
export function HistorialDeLaFactura({ rastro, textos, anular }: PropsDelHistorialDeLaFactura) {
  const filas = armarElHistorial(rastro, textos);
  if (filas.length === 0) return null;
  return (
    <ul className={estilos["lista"]}>
      {filas.map((f) => (
        <li key={f.clave} className={estilos["linea"]}>
          <span className={estilos["detalle"]}>{f.hecho}</span>
          <span className={estilos["suave"]}>{f.detalle}</span>
          {f.pedidoParaAnular === null || anular === undefined ? null : (
            <HojaDeAnularPedido
              accion={anular.accion(f.pedidoParaAnular)}
              // Solo estos textos: la hoja es un componente de cliente y el resto del objeto de textos trae funciones, que no pueden cruzar.
              textos={{
                anular: anular.textos.anular,
                abrir: textos.anularPedido,
                motivo: anular.textos.motivo,
                cancelar: anular.textos.cancelar,
                cerrar: anular.textos.cerrar,
              }}
            />
          )}
        </li>
      ))}
    </ul>
  );
}
