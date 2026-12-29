"use client";

import { Selector } from "../../../componentes/Selector";
import type { TextosDeCuenta } from "./textos-de-cuenta";

export type PedidoDeLasFacturas = Readonly<{
  pedidoId: string;
  etiqueta: string;
  comprobanteIds: readonly string[];
}>;

/** Los pedidos a preguntar: los de las facturas elegidas; con «La más antigua primero» no se sabe cuáles toca, así que los de todas las abiertas. */
export function pedidosAPreguntar(
  pedidos: readonly PedidoDeLasFacturas[],
  modo: "ANTIGUA" | "ELEGIR",
  elegidas: Readonly<Record<string, Readonly<{ elegida: boolean }>>>,
): readonly PedidoDeLasFacturas[] {
  if (modo === "ANTIGUA") return pedidos;
  return pedidos.filter((p) => p.comprobanteIds.some((id) => elegidas[id]?.elegida === true));
}

export function PreguntasDelPedido({
  pedidos,
  respuestas,
  alCambiar,
  textos,
}: Readonly<{
  pedidos: readonly PedidoDeLasFacturas[];
  respuestas: Readonly<Record<string, string>>;
  alCambiar: (pedidoId: string, valor: string) => void;
  textos: TextosDeCuenta;
}>) {
  return pedidos.map((p) => (
    <Selector
      key={p.pedidoId}
      dato="si-el-pago-es-el-del-pedido"
      etiqueta={textos.esElDelPedido.replace("{pedido}", p.etiqueta)}
      nombre={`pedido:${p.pedidoId}`}
      valor={respuestas[p.pedidoId] ?? ""}
      alCambiar={(valor) => {
        alCambiar(p.pedidoId, valor);
      }}
      textoDeElegir={textos.sinElegir}
      opciones={[
        { valor: "SI", etiqueta: textos.si },
        { valor: "NO", etiqueta: textos.no },
      ]}
    />
  ));
}
