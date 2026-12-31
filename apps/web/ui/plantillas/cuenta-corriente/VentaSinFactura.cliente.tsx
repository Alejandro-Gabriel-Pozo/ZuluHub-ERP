"use client";

import { useCallback, useState } from "react";
import type { ErrorPublico, Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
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

/** El rechazo de «Compensar»: el aviso de siempre y, si es por una venta sin factura, el acceso que la persona puede abrir o a quién pedírselo. */
export function RechazoDeCompensar({
  error,
  venta,
  textos,
}: Readonly<{ error: ErrorPublico; venta: VentaSinFactura | null; textos: TextosDeCompensar }>) {
  const suya = venta !== null && venta.error.clave === error.clave ? venta : null;
  const destino =
    suya === null
      ? null
      : suya.facturarTicketId !== null
        ? { href: direccionDeEmitirDesdeUnTicket(suya.facturarTicketId), rotulo: textos.facturar }
        : suya.verComprobanteId !== null
          ? {
              href: `/facturacion/comprobantes/${encodeURIComponent(suya.verComprobanteId)}`,
              rotulo: textos.verComprobante,
            }
          : null;
  return (
    <>
      <ErrorDeRespuesta
        error={error}
        accion={
          destino === null ? undefined : (
            <EnlaceDeAccion href={destino.href} variante="secundaria">
              {destino.rotulo}
            </EnlaceDeAccion>
          )
        }
      />
      {suya?.pedile == null ? null : <Texto>{suya.pedile}</Texto>}
    </>
  );
}
