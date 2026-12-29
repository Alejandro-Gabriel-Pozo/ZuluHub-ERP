import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { AlcanceDeSucursales } from "../../../capacidades/permisos/alcance";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import type { DependenciasDeConsultasDeVentas, TxDeConsultasDeVentas } from "./contrato";
import { DECLARACIONES_DE_STOCK_NO_DESCONTADO } from "./declaraciones";

/** Lo que la consulta le pregunta a stock: los NOMBRES de lo que la venta no descontó (nunca cantidades ni existencias). Lo cumple la composición. */
export type LecturaDeStockNoDescontado = Readonly<{
  nombresNoDescontadosEnTx(
    tx: TxDeConsultasDeVentas,
    contexto: ContextoOperativo,
    entrada: Readonly<{ ejemplarId: string; alcance: AlcanceDeSucursales }>,
  ): Promise<readonly string[]>;
}>;

/**
 * El aviso de la venta cobrada que no pudo descontar (DEC-STK-030: «se cobra igual, se avisa»). Lo ve TODO el que cierra la cuenta (`cuentas.cerrar`, DEC-STK-034):
 * no abre ningún permiso de ver stock. Vive aparte de `crearConsultasDeVentas` porque ese archivo está en su tope de líneas.
 */
export function crearConsultaDeStockNoDescontado(
  d: Pick<DependenciasDeConsultasDeVentas, "transacciones" | "reglas"> &
    Readonly<{ stock: LecturaDeStockNoDescontado }>,
) {
  return {
    stockNoDescontadoDeUnaVenta: (
      contexto: ContextoOperativo,
      entrada: Readonly<{ ejemplarId: string }>,
    ): Promise<Resultado<readonly string[], MotivoDeRechazo | ErrorDePersistencia>> =>
      d.transacciones.ejecutar(
        { contexto, aislamiento: "read committed", soloLectura: true },
        async (tx): Promise<Resultado<readonly string[], MotivoDeRechazo>> => {
          const permiso = await exigirAccion(
            d.reglas,
            DECLARACIONES_DE_STOCK_NO_DESCONTADO.stockNoDescontadoDeUnaVenta.accion,
            () => tx.autorizacion.delActor(contexto),
          );
          if (!permiso.ok) return permiso;
          const alcance = await tx.autorizacion.sucursalesDelActor(contexto);
          return ok(
            await d.stock.nombresNoDescontadosEnTx(tx, contexto, {
              ejemplarId: entrada.ejemplarId,
              alcance,
            }),
          );
        },
      ),
  };
}
