import { registroDeExcepcion } from "../../../capacidades/controles/decision";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { TxDeStock } from "./contrato";
import type { ControlDeStock, ErrorDeStock } from "./errores";

export const CONTROL_DE_LOTE_VENCIDO: ControlDeStock = "stock.lote_vencido";

/**
 * Mercadería que entra ya vencida (dueño, 29/12/2026; DEC-STK-036): con el control en `AVISAR` y sin confirmar, no se escribe nada (`LOTE_VENCIDO_SIN_CONFIRMAR`); confirmada, o con `PERMITIR`, entra y queda
 * en la auditoría quién siguió, con la misma transacción del movimiento. Que no se use para vender ni producir lo decide la disponibilidad por fecha (`dominio/disponibilidad.ts`): acá no se marca nada.
 */
export async function ingresarLoteVencido(
  tx: TxDeStock,
  contexto: ContextoOperativo,
  datos: Readonly<{
    depositoId: string;
    movimientoId: string;
    articuloId: string;
    codigo: string;
    fecha: string;
    confirmado: boolean;
  }>,
): Promise<Resultado<null, ErrorDeStock>> {
  const persona = contexto.personaId;
  if (persona === null) return err("SIN_PERMISO");
  const deposito = await tx.depositos.obtener(contexto.empresaId, datos.depositoId);
  if (deposito === null) return err("DEPOSITO_NO_ENCONTRADO");
  const nivel = await tx.niveles.nivel(
    CONTROL_DE_LOTE_VENCIDO,
    { empresaId: contexto.empresaId, sucursalId: deposito.sucursalId },
    true,
  );
  if (nivel === "AVISAR" && !datos.confirmado) {
    return err({ error: "LOTE_VENCIDO_SIN_CONFIRMAR", fecha: datos.fecha });
  }
  const registro = registroDeExcepcion(
    { control: CONTROL_DE_LOTE_VENCIDO, nivel, confirmado: datos.confirmado },
    { entidad: "movimiento_de_stock", entidadId: datos.movimientoId },
  );
  await tx.auditoria.registrar({
    empresaId: contexto.empresaId,
    actorPersonaId: persona,
    accion: registro.accion,
    entidad: registro.entidad,
    entidadId: registro.entidadId,
    despues: {
      ...registro.despues,
      depositoId: datos.depositoId,
      articuloId: datos.articuloId,
      lote: datos.codigo,
      fechaDeVencimiento: datos.fecha,
    },
  });
  return ok(null);
}
