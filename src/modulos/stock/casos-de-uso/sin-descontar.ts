import type { ContextoOperativo } from "../../../contexto/contexto";
import type { SinDescontar } from "../dominio/explosion-tolerante";
import type { TxDeStock } from "./contrato";

/**
 * La constancia de lo vendido que NO descontó stock (dueño, 29/12/2026: «Avisa y cobra. Lo que no se pudo descontar queda en una lista, con producto, cantidad y motivo»), en la MISMA transacción
 * del que vende: si la venta no se confirma, no queda nada. Una auditoría por producto y motivo; repetir con el mismo origen no la duplica. Es de donde sale el aviso al cobrar.
 */
export const ACCION_DE_STOCK_NO_DESCONTADO = "STOCK_NO_DESCONTADO";

export type OrigenSinDescontar = Readonly<{
  entidad: "ejemplar_de_ticket" | "anulacion_de_item";
  id: string;
}>;

export async function registrarSinDescontar(
  tx: Pick<TxDeStock, "auditoria" | "coberturaDeConsumoDeStock">,
  contexto: ContextoOperativo,
  datos: Readonly<{
    origen: OrigenSinDescontar;
    sucursalId: string;
    renglones: readonly SinDescontar[];
  }>,
): Promise<Readonly<{ yaEstaba: boolean }>> {
  if (datos.renglones.length === 0) return { yaEstaba: false };
  const previas = await tx.coberturaDeConsumoDeStock.noDescontados(contexto.empresaId, {
    alcance: "TODAS",
    entidad: datos.origen.entidad,
    entidadId: datos.origen.id,
  });
  // Por renglón: el mismo producto en dos renglones (u otra variante u opciones) son dos pendientes distintos.
  const llave = (
    r: Readonly<{ renglon?: string | null | undefined; productoId: string; motivo: string }>,
  ) => `${r.renglon ?? ""}|${r.productoId}|${r.motivo}`;
  const anotados = new Set(previas.map(llave));
  let escritas = 0;
  // Lo que un mismo renglón deja del mismo producto y motivo queda en una sola constancia con sus cantidades.
  const juntas = new Map<string, SinDescontar[]>();
  for (const r of datos.renglones) juntas.set(llave(r), [...(juntas.get(llave(r)) ?? []), r]);
  // En el orden de los renglones del ticket: la lista los muestra así.
  for (const [clave, renglones] of juntas) {
    const [primero] = renglones;
    if (primero === undefined || anotados.has(clave)) continue;
    await tx.auditoria.registrar({
      empresaId: contexto.empresaId,
      actorPersonaId: contexto.personaId,
      accion: ACCION_DE_STOCK_NO_DESCONTADO,
      entidad: datos.origen.entidad,
      entidadId: datos.origen.id,
      despues: {
        ...(primero.renglon === undefined
          ? {}
          : {
              renglon: primero.renglon,
              ...(primero.venta === undefined
                ? {}
                : { venta: { ...primero.venta, opciones: [...primero.venta.opciones] } }),
            }),
        productoId: primero.productoId,
        cantidades: renglones.map((r) => r.cantidad),
        motivo: primero.motivo,
        sucursalId: datos.sucursalId,
      },
    });
    escritas += 1;
  }
  return { yaEstaba: escritas === 0 };
}
