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

/**
 * Cuáles de esos comprobantes todavía esperan la respuesta de ARCA (ni autorizados ni caídos): de ellos se dice «todavía no la autorizó», no «no quedó».
 * Misma lectura y mismo alcance por empresa que las de arriba.
 */
export async function comprobantesEnTramite(
  lecturas: Pick<LecturasDeComprobantes, "paraVigencia">,
  empresa: EmpresaId,
  ids: readonly string[],
): Promise<ReadonlySet<string>> {
  const validos = [...new Set(ids.filter(esUuid))].map(comprobanteId);
  if (validos.length === 0) return new Set();
  const facturas = await lecturas.paraVigencia(empresa, validos);
  return new Set(
    facturas
      .filter((f) => f.estado !== "AUTORIZADO" && motivoDeNoVigencia(f, []) === null)
      .map((f) => String(f.id)),
  );
}
