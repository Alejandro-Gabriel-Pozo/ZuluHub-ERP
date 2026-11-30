import { esCuenta } from "../../../capacidades/activos/direccion-externa";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { Auditoria } from "../../../puertos/auditoria";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { huellaDeCuentaDeImagen, type CuentaDeImagenDeclarada } from "../dominio/cuenta-de-imagen";
import type { RepositorioDeCuentasDeImagen } from "../persistencia/repositorio-de-cuentas-de-imagen";

/** Lo mínimo que necesita para correr: dentro de la transacción de quien guarda la imagen (portal, logo de carta, foto de producto). */
export type TxParaAsegurarCuentaDeImagen = Readonly<{
  cuentasDeImagen: Pick<RepositorioDeCuentasDeImagen, "activaDe" | "fueRetirada" | "insertar">;
  auditoria: Auditoria;
}>;

export type ErrorDeAsegurarCuentaDeImagen =
  "CUENTA_DE_IMAGEN_INVALIDA" | "CUENTA_DE_IMAGEN_RETIRADA" | "SIN_PERMISO";

/**
 * Asegurar que la cuenta de la dirección de imagen que se está guardando figura como ACTIVA en la empresa (decisión del dueño, 30/11/2026: la cuenta se anota sola la primera
 * vez que se pega un link, sin paso previo de «declarar»). UNA sola función para todos los casos de uso que guardan una dirección de imagen: se llama DENTRO de su transacción,
 * después de autorizar y de validar la dirección, y antes de escribir la imagen (el disparador de `carta_publica` y la lectura pública exigen la cuenta activa).
 *
 * - Idempotente: si la cuenta ya está activa (anotada sola o declarada a mano) no escribe ni audita; dos pegados a la vez de la misma cuenta dejan UNA fila (la base tiene la
 *   única parcial `(empresa, proveedor, cuenta)` entre las activas; el pedido que pierde la carrera relee y devuelve la fila ganadora).
 * - Una cuenta que la empresa RETIRÓ no se reactiva sola (SUPUESTO (DEC-CAT-005): retirar es una decisión explícita del gerente; costo de revertirlo: quitar la consulta `fueRetirada`):
 *   `CUENTA_DE_IMAGEN_RETIRADA`.
 * - El tope de 2 cuentas activas por empresa lo impone la base (restricción `cuenta_de_imagen_tope`, serializada por empresa): no se repite acá.
 * - Solo `CLOUDINARY` y una cuenta con la forma del proveedor; la clave de idempotencia sale de la huella de la cuenta (la misma cuenta, la misma clave).
 * - Auditoría: `CUENTA_DE_IMAGEN_DECLARADA` con `origen: "AUTOMATICA"` en la misma transacción, solo cuando se escribe.
 */
export async function asegurarCuentaDeImagen(
  tx: TxParaAsegurarCuentaDeImagen,
  contexto: ContextoOperativo,
  partes: Readonly<{ proveedor: string; cuenta: string }>,
): Promise<Resultado<CuentaDeImagenDeclarada, ErrorDeAsegurarCuentaDeImagen>> {
  const { empresaId } = contexto;
  if (partes.proveedor !== "CLOUDINARY" || !esCuenta(partes.cuenta))
    return err("CUENTA_DE_IMAGEN_INVALIDA");
  // Quien anota la cuenta queda registrado: sin persona (el sistema) no se puede.
  const persona = contexto.personaId;
  if (persona === null) return err("SIN_PERMISO");

  const activa = await tx.cuentasDeImagen.activaDe(empresaId, partes.proveedor, partes.cuenta);
  if (activa !== null) return ok(activa);
  if (await tx.cuentasDeImagen.fueRetirada(empresaId, partes.proveedor, partes.cuenta))
    return err("CUENTA_DE_IMAGEN_RETIRADA");

  const huella = huellaDeCuentaDeImagen(partes.proveedor, partes.cuenta);
  const insertada = await tx.cuentasDeImagen.insertar(empresaId, {
    proveedor: partes.proveedor,
    cuenta: partes.cuenta,
    claveDeIdempotencia: `auto-${huella.slice(0, 32)}`,
    huella,
    declaradaPor: persona,
  });
  if (insertada === null) {
    // Otro pedido anotó la misma cuenta primero: se devuelve la suya.
    const carrera = await tx.cuentasDeImagen.activaDe(empresaId, partes.proveedor, partes.cuenta);
    if (carrera !== null) return ok(carrera);
    throw new Error("la cuenta de imagen no se insertó y no hay con qué se haya cruzado");
  }
  await tx.auditoria.registrar({
    empresaId,
    actorPersonaId: persona,
    accion: "CUENTA_DE_IMAGEN_DECLARADA",
    entidad: "cuenta_de_imagen_declarada",
    entidadId: insertada.id,
    despues: { proveedor: insertada.proveedor, cuenta: insertada.cuenta, origen: "AUTOMATICA" },
  });
  return ok(insertada);
}
