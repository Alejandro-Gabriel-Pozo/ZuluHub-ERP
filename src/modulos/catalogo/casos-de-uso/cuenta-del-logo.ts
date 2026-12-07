import type { PartesDeDireccion } from "../../../capacidades/activos/direccion-externa";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { asegurarCuentaDeImagen } from "./asegurar-cuenta-de-imagen";
import type { TxDeCatalogo } from "./contrato";
import type { ErrorDeCatalogo } from "./errores";

type R<S> = Resultado<S, ErrorDeCatalogo>;

export const mismoLogo = (a: PartesDeDireccion | null, b: PartesDeDireccion | null): boolean =>
  a === null || b === null
    ? a === b
    : a.proveedor === b.proveedor &&
      a.cuenta === b.cuenta &&
      a.idPublico === b.idPublico &&
      a.version === b.version &&
      a.extension === b.extension;

/**
 * Un logo NUEVO o CAMBIADO anota su cuenta sola en la empresa si todavía no figura (`asegurarCuentaDeImagen`, decisión del dueño 30/11/2026; spec §5.7.2) y se rechaza si la
 * empresa retiró esa cuenta. Un logo que no cambia no se vuelve a pedir (las cartas con un logo de una cuenta retirada siguen editándose; ese logo no se muestra). La base repite
 * la regla con un disparador sobre `carta_publica` (defensa en profundidad): la cuenta se asegura ANTES de escribir la carta.
 */
export async function exigirCuentaDelLogo(
  tx: TxDeCatalogo,
  contexto: ContextoOperativo,
  nuevo: PartesDeDireccion | null,
  actual: PartesDeDireccion | null,
): Promise<R<null>> {
  if (nuevo === null || mismoLogo(actual, nuevo)) return ok(null);
  const asegurada = await asegurarCuentaDeImagen(tx, contexto, nuevo);
  return asegurada.ok ? ok(null) : err(asegurada.error);
}
