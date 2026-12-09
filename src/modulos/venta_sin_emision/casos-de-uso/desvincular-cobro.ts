import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok } from "../../../primitivas/resultado/resultado";
import { textoDeUnaLineaDesdeTexto } from "../../../primitivas/texto/texto-de-una-linea";
import type { VinculoDeCobro } from "../persistencia/repositorio-de-vinculos";
import { dejarConstancia, exigirLaSucursal, prepararCaso } from "./comun";
import type { DependenciasDeVentaSinEmision } from "./contrato";
import { ES_UUID } from "./pedido-de-comprobante";
import type { R } from "./registrar-comprobante";
import { traducirErrores } from "./traducir";

export type EntradaDeDesvincularCobro = Readonly<{
  comprobanteId: string;
  cobroId: string;
  /** Por qué se desvincula: queda en el vínculo y en la auditoría (de 1 a 500 caracteres, una línea). */
  motivo: string;
}>;
export type SalidaDeDesvincularCobro = Readonly<{ vinculo: VinculoDeCobro; yaEstaba: boolean }>;

/**
 * Desvincular un cobro de un comprobante cargado (CVC-4a; permiso `ventas_cargadas.corregir` como anular y corregir (SUPUESTO S1, DEC-CVC-019: solo gerente y administrador, con motivo; vincular lo siguen teniendo los tres roles) y la sucursal del comprobante en el alcance). No borra nada: el vínculo queda como historia (quién, cuándo —la hora, de la base— y el motivo) y el cobro queda libre para
 * otro comprobante; volver a vincularlo es un vínculo nuevo. Un comprobante cuyo medio se deriva de sus cobros no puede quedarse sin el último (`COMPROBANTE_QUEDARIA_SIN_COBROS`: para cambiar el medio se corrige el
 * comprobante). Repetición (`YA_ESTABA`): desvincular lo que ya está desvinculado devuelve lo hecho sin escribir ni auditar; un cobro que nunca estuvo en el comprobante es `VINCULO_NO_ENCONTRADO`.
 */
export function armarDesvincularCobro(dependencias: DependenciasDeVentaSinEmision) {
  return async function desvincularCobro(
    contexto: ContextoOperativo,
    entrada: EntradaDeDesvincularCobro,
  ): Promise<R<SalidaDeDesvincularCobro>> {
    const { empresaId } = contexto;
    if (!ES_UUID.test(entrada.comprobanteId) || !ES_UUID.test(entrada.cobroId)) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    const motivo = textoDeUnaLineaDesdeTexto(entrada.motivo, { maximo: 500, exigirUnaLetra: true });
    if (!motivo.ok) return err("MOTIVO_INVALIDO");
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeDesvincularCobro>> => {
          const previo = await prepararCaso(
            tx,
            contexto,
            dependencias.reglas,
            "ventas_cargadas.corregir",
          );
          if (!previo.ok) return previo;
          const comprobante = await tx.comprobantesCargados.bloquear(
            empresaId,
            entrada.comprobanteId,
          );
          if (comprobante === null) return err("COMPROBANTE_NO_ENCONTRADO");
          const alcance = await exigirLaSucursal(tx, contexto, comprobante.sucursalId);
          if (!alcance.ok) return alcance;
          const ultimo = await tx.vinculosDeCobros.ultimoDelCobroEnElComprobante(
            empresaId,
            comprobante.id,
            entrada.cobroId.toLowerCase(),
          );
          if (ultimo === null) return err("VINCULO_NO_ENCONTRADO");
          if (!ultimo.vigente) return ok({ vinculo: ultimo, yaEstaba: true });
          const vigentes = await tx.vinculosDeCobros.vigentesDelComprobante(
            empresaId,
            comprobante.id,
          );
          const derivado = comprobante.medioDePagoId === null && !comprobante.aCuenta;
          if (derivado && vigentes.length === 1) return err("COMPROBANTE_QUEDARIA_SIN_COBROS");
          const desvinculado = await tx.vinculosDeCobros.desvincular(
            empresaId,
            comprobante.id,
            ultimo.cobroId,
            previo.valor.persona,
            motivo.valor,
          );
          if (desvinculado === null) return err("VINCULO_NO_ENCONTRADO");
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "COBRO_DESVINCULADO_DE_COMPROBANTE_DE_VENTA_CARGADO",
            entidad: "comprobante_de_venta_cargado",
            entidadId: comprobante.id,
            despues: { cobro: desvinculado.cobroId, motivo: motivo.valor },
          });
          return ok({ vinculo: desvinculado, yaEstaba: false });
        },
      ),
      ["COMPROBANTE_QUEDARIA_SIN_COBROS", "MOTIVO_INVALIDO"],
    );
  };
}
