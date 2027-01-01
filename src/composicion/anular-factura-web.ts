import { z } from "zod";
import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import { ok } from "../primitivas/resultado/resultado";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import { identificador, leer, texto } from "./entradas-de-facturacion-lectura";
import { accionDeCompras } from "./errores-de-compras";
import type { Web } from "./web";

/**
 * «Anular» desde el detalle de una factura cargada sola: solo arma el pedido de `anularFactura`, que trae el permiso (`comprobantes_de_proveedor.anular`), el alcance, el motivo y los frenos (conciliación, pago o nota vigente). Si
 * ya estaba anulada (un reintento tras un corte, o la anuló otra persona) no es un error: la pantalla se vuelve a leer y la muestra anulada. No escribe nada de nuevo. Chequeo: `test/integracion/compras-anular-factura-web.test.ts`.
 */
export type DependenciasDeAnularFacturaWeb = Readonly<{
  casosDeUso: () => Pick<ReturnType<Web["casosDeUsoDeCompras"]>, "anularFactura">;
  respuesta: DependenciasDeRespuesta;
}>;

const forma = z.strictObject({ comprobanteId: identificador, motivo: texto });

export function anularLaFactura(
  d: DependenciasDeAnularFacturaWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ yaEstaba: boolean }>>> {
  return accionDeCompras(
    d.respuesta,
    crudo,
    (entrada) => leer(forma, entrada),
    async (entrada) => {
      const r = await d.casosDeUso().anularFactura(contexto, entrada);
      if (r.ok) return ok({ yaEstaba: false });
      // El permiso y el alcance ya pasaron: el caso de uso los mira antes de decir que está anulada.
      return r.error === "COMPROBANTE_ANULADO" ? ok({ yaEstaba: true }) : r;
    },
    (salida) => salida,
  );
}
