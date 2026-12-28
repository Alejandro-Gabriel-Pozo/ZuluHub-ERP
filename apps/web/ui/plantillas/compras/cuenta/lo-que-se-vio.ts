import type { ResultadoDeCuenta } from "./resultado-de-cuenta";
import type { FacturaAbiertaParaElegir } from "./modelo-de-cuenta";

const AVISO_DE_OTRO_PAGO = "COMPRAS_OTRO_PAGO_REGISTRADO";

export const esElAvisoDeOtroPago = (resultado: ResultadoDeCuenta): boolean =>
  resultado.estado === "ERROR" && resultado.error.codigo === AVISO_DE_OTRO_PAGO;

/**
 * Suma al envío de «Pagar a cuenta» qué mostraba la pantalla de cada factura. Después del aviso de otro pago, el mismo «Guardar» registra igual, salvo que haya entrado algo más.
 * No pisa lo que ya viaja: un reintento manda exactamente lo mismo que el primer envío.
 */
export const conLoQueSeVio =
  (
    accion: (previo: ResultadoDeCuenta, datos: FormData) => Promise<ResultadoDeCuenta>,
    facturas: readonly FacturaAbiertaParaElegir[],
  ) =>
  (previo: ResultadoDeCuenta, datos: FormData): Promise<ResultadoDeCuenta> => {
    for (const f of facturas) {
      const campo = `visto:${f.comprobanteId}`;
      if (!datos.has(campo))
        datos.set(campo, `${f.pendiente}|${(f.pagosImputados ?? []).join(",")}`);
    }
    if (previo.estado === "ERROR" && esElAvisoDeOtroPago(previo))
      datos.set("avisado", String(previo.error.parametros?.["importe"]));
    return accion(previo, datos);
  };
