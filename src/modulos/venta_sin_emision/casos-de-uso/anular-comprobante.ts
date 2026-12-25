import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok } from "../../../primitivas/resultado/resultado";
import { textoDeUnaLineaDesdeTexto } from "../../../primitivas/texto/texto-de-una-linea";
import type { ComprobanteCargado } from "../persistencia/repositorio-de-comprobantes";
import { dejarConstancia, exigirLaSucursal, prepararCaso } from "./comun";
import type { DependenciasDeVentaSinEmision } from "./contrato";
import { ES_UUID } from "./pedido-de-comprobante";
import type { R } from "./registrar-comprobante";
import { traducirErrores } from "./traducir";

export type EntradaDeAnularComprobante = Readonly<{
  comprobanteId: string;
  versionEsperada: number;
  /** Obligatorio: queda en la fila y en la auditoría (de 1 a 500 caracteres, una línea). */
  motivo: string;
}>;
export type SalidaDeAnularComprobante = Readonly<{
  comprobante: ComprobanteCargado;
  yaEstaba: boolean;
}>;

/**
 * Anular un comprobante cargado, pendiente o registrado (CVC-2c; guard `ventas_cargadas.anular`, sucursal del comprobante en el alcance). Nada se borra: pasa a ANULADO con quién, cuándo
 * (la hora, de la base) y el motivo, y su número queda libre. Una factura con notas vigentes no se anula: primero se anulan las notas (`FACTURA_CON_NOTAS_VIGENTES`; la factura se toma
 * bloqueada y la base turna «anular la factura» con «entrar una nota»). El comprobante se toma `FOR UPDATE` y lleva control de versión. Repetición (`YA_ESTABA`): anular uno ya anulado
 * devuelve lo vigente aunque la versión sea vieja, sin escribir ni auditar.
 */
export function armarAnularComprobante(dependencias: DependenciasDeVentaSinEmision) {
  return async function anularComprobante(
    contexto: ContextoOperativo,
    entrada: EntradaDeAnularComprobante,
  ): Promise<R<SalidaDeAnularComprobante>> {
    const { empresaId } = contexto;
    if (!ES_UUID.test(entrada.comprobanteId)) return err("IDENTIFICADOR_INVALIDO");
    const motivo = textoDeUnaLineaDesdeTexto(entrada.motivo, { maximo: 500, exigirUnaLetra: true });
    if (!motivo.ok) return err("MOTIVO_INVALIDO");
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeAnularComprobante>> => {
          const previo = await prepararCaso(
            tx,
            contexto,
            dependencias.reglas,
            "ventas_cargadas.anular",
          );
          if (!previo.ok) return previo;
          const actual = await tx.comprobantesCargados.bloquear(empresaId, entrada.comprobanteId);
          if (actual === null) return err("COMPROBANTE_NO_ENCONTRADO");
          const alcance = await exigirLaSucursal(tx, contexto, actual.sucursalId);
          if (!alcance.ok) return alcance;
          if (actual.estado === "ANULADO") return ok({ comprobante: actual, yaEstaba: true });
          if (actual.version !== entrada.versionEsperada) return err("VERSION_DESACTUALIZADA");
          const liberados = (
            await tx.vinculosDeCobros.vigentesDelComprobante(empresaId, actual.id)
          ).map((v) => v.cobroId);
          // Su cargo se revierte en la misma transacción; con cobranzas aplicadas no se anula.
          const revertido = await tx.cuentaDelComprobante.alAnular(contexto, actual.id);
          if (!revertido.ok) return revertido;
          const anulado = await tx.comprobantesCargados.anular(
            empresaId,
            actual.id,
            actual.version,
            previo.valor.persona,
            motivo.valor,
          );
          if (anulado === null) return err("VERSION_DESACTUALIZADA");
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "COMPROBANTE_DE_VENTA_CARGADO_ANULADO",
            entidad: "comprobante_de_venta_cargado",
            entidadId: actual.id,
            antes: { estado: actual.estado },
            despues: { estado: "ANULADO", motivo: motivo.valor, cobrosLiberados: liberados },
          });
          return ok({ comprobante: anulado, yaEstaba: false });
        },
      ),
      ["FACTURA_CON_NOTAS_VIGENTES", "MOTIVO_INVALIDO"],
    );
  };
}
