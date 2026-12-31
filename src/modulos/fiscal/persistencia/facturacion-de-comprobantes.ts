import type { Importe } from "../../../primitivas/dinero/importe";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import {
  facturacionDeFacturas,
  motivoDeNoVigencia,
  type FacturacionDeUnDocumento,
} from "../dominio/acreditacion";
import { comprobanteId, esUuid } from "../dominio/identificadores";
import type { LecturasDeComprobantes } from "./lecturas-de-comprobantes";

/**
 * C2: ¿esos comprobantes (las facturas de un documento de origen) lo dejan FACTURADO y cuánto tienen acreditado en firme? Solo lectura, DENTRO de la transacción de quien llama y filtrada por la empresa:
 * un id de otra empresa o inexistente no figura (no suma). No pide permiso a propósito: quien la corre (Caja, al devolver dinero) ya exigió el suyo adentro y esto solo devuelve dos cifras;
 * no sale a ninguna pantalla. La regla es `facturacionDeFacturas` (`dominio/acreditacion.ts`). Una lectura por las facturas y una por sus notas, nunca una por fila.
 */
export async function facturacionDeComprobantes(
  lecturas: Pick<LecturasDeComprobantes, "paraVigencia" | "notasQueCitanA">,
  empresa: EmpresaId,
  ids: readonly string[],
  moneda: Importe["moneda"],
): Promise<FacturacionDeUnDocumento> {
  const validos = [...new Set(ids.filter(esUuid))].map(comprobanteId);
  if (validos.length === 0) return facturacionDeFacturas([], moneda);
  const facturas = await lecturas.paraVigencia(empresa, validos);
  const notas = await lecturas.notasQueCitanA(
    empresa,
    facturas.map((f) => f.id),
  );
  return facturacionDeFacturas(
    facturas.map((f) => ({ ...f, notas: notas.get(f.id) ?? [] })),
    moneda,
  );
}

/**
 * Cuáles de esos comprobantes ya SALIERON y siguen valiendo: `AUTORIZADO` y sin motivo de no vigencia (`motivoDeNoVigencia`). Más estricta que «facturado»: uno pendiente o «confirmando» no cuenta,
 * porque ARCA todavía puede rechazarlo. Misma lectura y mismo alcance por empresa que la de arriba.
 */
export async function comprobantesEmitidosQueValen(
  lecturas: Pick<LecturasDeComprobantes, "paraVigencia" | "notasQueCitanA">,
  empresa: EmpresaId,
  ids: readonly string[],
): Promise<ReadonlySet<string>> {
  const validos = [...new Set(ids.filter(esUuid))].map(comprobanteId);
  if (validos.length === 0) return new Set();
  const facturas = await lecturas.paraVigencia(empresa, validos);
  const notas = await lecturas.notasQueCitanA(
    empresa,
    facturas.map((f) => f.id),
  );
  return new Set(
    facturas
      .filter(
        (f) => f.estado === "AUTORIZADO" && motivoDeNoVigencia(f, notas.get(f.id) ?? []) === null,
      )
      .map((f) => String(f.id)),
  );
}

/** Por qué un comprobante que no salió o dejó de valer no alcanza: ARCA todavía no contestó, lo rechazó, o se anuló (nota de crédito total, descartado o de otro ambiente). */
export type SituacionSinAutorizar = "EN_TRAMITE" | "RECHAZADO" | "ANULADO";

/**
 * La situación de UN comprobante que `comprobantesEmitidosQueValen` no devolvió: de cada una se dice algo distinto. Misma regla de vigencia, misma lectura y mismo alcance por
 * empresa que las de arriba; `null` si no existe en la empresa.
 */
export async function situacionSinAutorizar(
  lecturas: Pick<LecturasDeComprobantes, "paraVigencia" | "notasQueCitanA">,
  empresa: EmpresaId,
  id: string,
): Promise<SituacionSinAutorizar | null> {
  if (!esUuid(id)) return null;
  const [factura] = await lecturas.paraVigencia(empresa, [comprobanteId(id)]);
  if (factura === undefined) return null;
  const notas = await lecturas.notasQueCitanA(empresa, [factura.id]);
  const motivo = motivoDeNoVigencia(factura, notas.get(factura.id) ?? []);
  if (motivo === "RECHAZADO") return "RECHAZADO";
  return motivo === null ? "EN_TRAMITE" : "ANULADO";
}
