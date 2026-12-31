"use client";

import { useCallback, useState } from "react";
import type { ErrorPublico, Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { Texto } from "../../primitivas/Texto";
import { direccionDeEmitirDesdeUnTicket } from "../facturacion/filtros-del-listado";
import type { TextosDeCompensar } from "./textos-de-compensar";

/** Una venta elegida sin factura autorizada: el servidor no escribió nada y dice qué pasó y cómo seguir (A-78). */
export type VentaSinFactura = Readonly<{
  error: ErrorPublico;
  facturarTicketId: string | null;
  verComprobanteId: string | null;
  pedile: string | null;
}>;

/**
 * Para el envío, «sin factura» es un rechazo más (lo escrito queda y se puede volver a tocar); lo que acompaña al aviso se guarda aparte.
 * Previene: que una respuesta sin escritura se muestre como compensada.
 */
export function useVentaSinFactura<H extends object>(
  compensar: (pedido: unknown) => Promise<Respuesta<H | Readonly<{ sinFactura: VentaSinFactura }>>>,
) {
  const [sinFactura, setSinFactura] = useState<VentaSinFactura | null>(null);
  const mandar = useCallback(
    async (pedido: unknown): Promise<Respuesta<H>> => {
      const r = await compensar(pedido);
      if (r.ok && "sinFactura" in r.dato) {
        setSinFactura(r.dato.sinFactura);
        return { ok: false, error: r.dato.sinFactura.error };
      }
      setSinFactura(null);
      return r as Respuesta<H>;
    },
    [compensar],
  );
  return { mandar, sinFactura };
}

/**
 * Cómo seguir cuando el rechazo es por una venta sin factura: el acceso que la persona puede abrir o a quién pedírselo. Va DEBAJO de los botones, nunca donde estaba «Compensar».
 * Previene: que el segundo toque de un doble toque caiga en «Facturar», se vaya de la hoja y borre los importes sin que se lea el aviso.
 */
export function SalidaDeLaVentaSinFactura({
  error,
  venta,
  textos,
}: Readonly<{ error: ErrorPublico; venta: VentaSinFactura | null; textos: TextosDeCompensar }>) {
  if (venta === null || venta.error.clave !== error.clave) return null;
  const destino =
    venta.facturarTicketId !== null
      ? { href: direccionDeEmitirDesdeUnTicket(venta.facturarTicketId), rotulo: textos.facturar }
      : venta.verComprobanteId !== null
        ? {
            href: `/facturacion/comprobantes/${encodeURIComponent(venta.verComprobanteId)}`,
            rotulo: textos.verComprobante,
          }
        : null;
  return (
    <>
      {venta.pedile === null ? null : <Texto>{venta.pedile}</Texto>}
      {destino === null ? null : (
        <div>
          <EnlaceDeAccion href={destino.href} variante="secundaria">
            {destino.rotulo}
          </EnlaceDeAccion>
        </div>
      )}
    </>
  );
}
