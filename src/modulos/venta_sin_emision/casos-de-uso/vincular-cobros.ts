import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok } from "../../../primitivas/resultado/resultado";
import { dejarConstancia, exigirLaSucursal, prepararCaso } from "./comun";
import type { DependenciasDeVentaSinEmision } from "./contrato";
import { ES_UUID } from "./pedido-de-comprobante";
import type { R } from "./registrar-comprobante";
import { traducirErrores } from "./traducir";
import {
  ERRORES_DE_VINCULO,
  validarCobros,
  vincularEnLaTransaccion,
  type CobroAVincular,
  type ResultadoDeVincular,
} from "./vinculos-en-tx";

export type EntradaDeVincularCobros = Readonly<{
  comprobanteId: string;
  /** De 1 a 50 cobros de caja (el de un ticket o el de un ingreso de dinero) y cuánto de cada uno cubre este comprobante. */
  cobros: readonly CobroAVincular[];
}>;
export type SalidaDeVincularCobros = ResultadoDeVincular & Readonly<{ yaEstaba: boolean }>;

/**
 * Vincular cobros de caja a un comprobante cargado REGISTRADO (CVC-4a; DEC-CVC-002 y 008; guard `ventas_cargadas.vincular_cobros`, sucursal del comprobante en el alcance). Vincular NO crea ni mueve ningún cobro: solo dice
 * que ese cobro corresponde a esa factura. Un cobro está en a lo sumo UN comprobante vigente (`COBRO_YA_VINCULADO`); tiene que ser de la MISMA sucursal que el comprobante (`COBRO_DE_OTRA_SUCURSAL`), no estar anulado
 * (`COBRO_ANULADO`), no haberse usado en otro lado (`COBRO_DE_CUENTA_CORRIENTE`, `COBRO_DEVUELTO`), no se cubre más que su importe ni que lo no devuelto de su origen (`COBRO_EXCEDIDO`; 0216) y lo vinculado no supera el total del comprobante (`COBRO_EXCEDE_EL_TOTAL`; 0222); lo valida la base. El comprobante se toma `FOR UPDATE`: vincular, desvincular, completar y anular a la vez se turnan; los cobros se toman en orden
 * fijo, así dos pedidos que se pisan no se traban. Repetición (`YA_ESTABA`): vincular lo que ya estaba vinculado a este comprobante con el mismo importe devuelve lo vigente sin escribir ni auditar. Todo en una transacción.
 */
export function armarVincularCobros(dependencias: DependenciasDeVentaSinEmision) {
  return async function vincularCobros(
    contexto: ContextoOperativo,
    entrada: EntradaDeVincularCobros,
  ): Promise<R<SalidaDeVincularCobros>> {
    const { empresaId } = contexto;
    if (!ES_UUID.test(entrada.comprobanteId)) return err("IDENTIFICADOR_INVALIDO");
    const cobros = validarCobros(entrada.cobros);
    if (!cobros.ok) return cobros;
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeVincularCobros>> => {
          const previo = await prepararCaso(
            tx,
            contexto,
            dependencias.reglas,
            "ventas_cargadas.vincular_cobros",
          );
          if (!previo.ok) return previo;
          const comprobante = await tx.comprobantesCargados.bloquear(
            empresaId,
            entrada.comprobanteId,
          );
          if (comprobante === null) return err("COMPROBANTE_NO_ENCONTRADO");
          const alcance = await exigirLaSucursal(tx, contexto, comprobante.sucursalId);
          if (!alcance.ok) return alcance;
          if (comprobante.estado === "ANULADO") return err("COMPROBANTE_ANULADO");
          if (comprobante.estado !== "REGISTRADO") return err("COMPROBANTE_NO_VIGENTE");
          const vinculados = await vincularEnLaTransaccion(
            tx,
            contexto,
            empresaId,
            previo.valor.persona,
            comprobante,
            cobros.valor,
          );
          if (!vinculados.ok) return vinculados;
          if (vinculados.valor.nuevos.length > 0) {
            await dejarConstancia(tx, contexto, previo.valor.persona, {
              accion: "COBROS_VINCULADOS_A_COMPROBANTE_DE_VENTA_CARGADO",
              entidad: "comprobante_de_venta_cargado",
              entidadId: comprobante.id,
              despues: { cobros: [...vinculados.valor.nuevos] },
            });
          }
          return ok({ ...vinculados.valor, yaEstaba: vinculados.valor.nuevos.length === 0 });
        },
      ),
      ERRORES_DE_VINCULO,
    );
  };
}
