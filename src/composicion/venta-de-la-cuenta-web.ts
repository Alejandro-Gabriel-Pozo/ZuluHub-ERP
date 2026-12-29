import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { VentaDeLaCuenta } from "../modulos/ventas/publico";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import { entradaDeVentaDeLaCuenta } from "./entradas-de-cobrar";
import { accionDeCobrar } from "./errores-de-cobrar";
import type { Web } from "./web";

/**
 * «¿Entró el cobro de esta cuenta?» (DEC-VEN-165), para la pantalla de cobro recargada. Es una LECTURA (`ventas.ver`): la sucursal la fija el servidor y del pedido solo viene la cuenta. Sale con
 * lista blanca campo por campo; `null` si no hay venta en pie.
 */
export type VentaDeLaCuentaParaLaPantalla = VentaDeLaCuenta | null;

export type DependenciasDeVentaDeLaCuentaWeb = Readonly<{
  consultas: () => Pick<ReturnType<Web["consultasDeVentas"]>, "ventaDeLaCuenta">;
  respuesta: DependenciasDeRespuesta;
}>;

export function verLaVentaDeLaCuenta(
  d: DependenciasDeVentaDeLaCuentaWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<VentaDeLaCuentaParaLaPantalla>> {
  return accionDeCobrar(
    d.respuesta,
    crudo,
    entradaDeVentaDeLaCuenta,
    (entrada) =>
      d.consultas().ventaDeLaCuenta(contexto, {
        cuentaId: entrada.cuentaId,
        sucursalDeTrabajo: sucursalId,
      }),
    (v) =>
      v === null
        ? null
        : {
            ticketId: v.ticketId,
            ejemplarId: v.ejemplarId,
            numero: v.numero,
            estado: v.estado,
            total: { moneda: v.total.moneda, monto: v.total.monto },
            cobros: v.cobros.map((c) => ({
              medioDePagoId: c.medioDePagoId,
              cuentaDeCobroId: c.cuentaDeCobroId,
              importe: { moneda: c.importe.moneda, monto: c.importe.monto },
            })),
            aCuenta: v.aCuenta,
            habitacion: v.habitacion,
            mesa:
              v.mesa === null
                ? null
                : { forma: v.mesa.forma, conPlatoCompartido: v.mesa.conPlatoCompartido },
          },
  );
}
