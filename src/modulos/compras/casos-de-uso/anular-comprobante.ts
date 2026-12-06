import type { ContextoOperativo } from "../../../contexto/contexto";
import type { PersonaId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { anularElCargoDeLaFactura } from "./cargo-de-la-factura";
import type { DependenciasDeCompras, TxDeCompras } from "./contrato";
import type { ErrorDeCompras } from "./errores";
import { dejarRastroDeLosVinculosDeshechos } from "./rastro-de-vinculos-deshechos";

type R<S> = Resultado<S, ErrorDeCompras>;

/** El comprobante bloqueado que se anula (lo que devuelve `comprobantesDeProveedor.bloquear`, reducido a lo que se usa). */
export type ComprobanteParaAnular = Readonly<{ id: string; estado: string }>;

/**
 * Lo que tienen en común anular la factura de N3/N4 (`anularFactura`) y anular un GASTO (`anularGasto`, Compras GS-3): una sola regla, un lugar. Corre DENTRO de la transacción de quien llama, que ya autorizó, ya
 * bloqueó el comprobante y ya decidió que es de su clase (cada caso de uso mira lo suyo: la recepción separada para la factura, la naturaleza y el alcance para el gasto). Orden: ya anulado ⇒ `COMPROBANTE_ANULADO` y no
 * escribe; con conciliaciones vivas ⇒ `COMPROBANTE_CONCILIADO`; con un pago vigente ⇒ `COMPROBANTE_YA_PAGADO` con el id del pago (primero se anula el pago); después el comprobante pasa a `ANULADO` con quién, cuándo y
 * por qué, queda la auditoría de `accion` y el cargo se espeja en el libro (falla cerrado si no hay asiento). No toca stock ni borra nada. Previene: dos copias de la misma secuencia de frenos que se desfasan (caso
 * real posible: un freno nuevo en una y no en la otra). Chequeo: las pruebas de regresión de `anularFactura` (recepción separada) y de `anularGasto` recorren las dos puertas.
 */
export async function anularElComprobanteDeProveedor(
  tx: TxDeCompras,
  contexto: ContextoOperativo,
  dependencias: DependenciasDeCompras,
  comprobante: ComprobanteParaAnular,
  anulacion: Readonly<{
    persona: PersonaId;
    motivo: string;
    accion: "FACTURA_ANULADA" | "GASTO_ANULADO";
  }>,
): Promise<R<Readonly<{ anulada: true }>>> {
  const { empresaId } = contexto;
  if (comprobante.estado === "ANULADO") return err("COMPROBANTE_ANULADO");
  const saldos = await tx.conciliacionesDeCompra.saldosDeFactura(empresaId, comprobante.id);
  if (saldos.some((s) => s.asignada !== "0.0000")) return err("COMPROBANTE_CONCILIADO");
  const pago = await tx.pagosDeProveedor.vigenteDe(empresaId, comprobante.id);
  if (pago !== null) return err({ error: "COMPROBANTE_YA_PAGADO", pagoId: pago.id });
  // Un pago a cuenta con algo imputado contra el cargo tampoco deja anularlo (la base no deja anular un cargo con imputaciones): primero se anula ese pago, con el id del primero.
  const aCuenta = await dependencias.libroDeProveedores.pagosACuentaImputadosAlComprobante(
    tx,
    contexto,
    { comprobanteId: comprobante.id },
  );
  if (!aCuenta.ok) return err(aCuenta.error);
  if (aCuenta.valor[0] !== undefined) {
    return err({ error: "COMPROBANTE_CON_PAGOS", pagoId: aCuenta.valor[0] });
  }
  const hecho = await tx.comprobantesDeProveedor.anular(empresaId, comprobante.id, {
    por: anulacion.persona,
    en: contexto.ahora,
    motivo: anulacion.motivo,
  });
  if (!hecho) throw new Error("el comprobante ya no estaba registrado bajo bloqueo");
  await dejarRastroDeLosVinculosDeshechos(tx, empresaId, anulacion.persona, {
    tipo: "COMPROBANTE",
    comprobanteId: comprobante.id,
  });
  await tx.auditoria.registrar({
    empresaId,
    actorPersonaId: anulacion.persona,
    accion: anulacion.accion,
    entidad: "comprobante_de_proveedor",
    entidadId: comprobante.id,
    antes: { estado: "REGISTRADO" },
    despues: { estado: "ANULADO", motivo: anulacion.motivo },
  });
  const cargo = await anularElCargoDeLaFactura(tx, contexto, dependencias, comprobante.id);
  if (!cargo.ok) return cargo;
  return ok({ anulada: true });
}
