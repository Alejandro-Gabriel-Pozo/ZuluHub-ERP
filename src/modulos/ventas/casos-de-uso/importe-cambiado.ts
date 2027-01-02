import type { ContextoOperativo } from "../../../contexto/contexto";
import type { PersonaId } from "../../../primitivas/identificadores/marca";
import { precioUnitarioATexto } from "../../../primitivas/dinero/precio-unitario";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { PrecioDeLaLinea } from "../dominio/precio-abierto";
import type { OpcionesDeLaVenta } from "./comun";
import type { TxDeVentas } from "./contrato";
import type { ErrorDeVentas } from "./errores";

/**
 * Quién puede poner el precio de una línea. El que REEMPLAZA a uno de catálogo solo entra por la operación que ya verificó su permiso y dice a qué estadía va (cargar a la habitación, DEC-VEN-196): en
 * cualquier otra, `SIN_PERMISO` (cerrado por defecto). El de un producto sin precio sigue con el suyo (`productos.cambiar_precio`, DEC-VEN-187).
 */
export async function autorizarElPrecio(
  precio: PrecioDeLaLinea,
  opciones: OpcionesDeLaVenta,
): Promise<Resultado<null, ErrorDeVentas>> {
  // El precio que fija el servidor no lo escribió quien vende: no pide permiso de precio.
  if (opciones.precioFijado !== undefined) return ok(null);
  if (precio.precioDeCatalogo !== undefined) {
    return opciones.cambioDeImporte === undefined ? err("SIN_PERMISO") : ok(null);
  }
  if (precio.origen !== "ABIERTO") return ok(null);
  if (opciones.autorizarPrecioAbierto === undefined) return err("SIN_PERMISO");
  const permitido = await opciones.autorizarPrecioAbierto();
  return permitido.ok ? ok(null) : permitido;
}

/** La constancia propia del cambio (quién, cuándo, cuánto, cuántos, a qué estadía, precio de catálogo e importe escrito), en la MISMA transacción que la línea. Sin cambio, no escribe. */
export async function dejarConstanciaDelCambio(
  tx: TxDeVentas,
  contexto: ContextoOperativo,
  persona: PersonaId,
  precio: PrecioDeLaLinea,
  opciones: OpcionesDeLaVenta,
  linea: Readonly<{ lineaId: string; cuentaId: string; productoId: string; cantidad: string }>,
): Promise<void> {
  if (precio.precioDeCatalogo === undefined || opciones.cambioDeImporte === undefined) return;
  await tx.auditoria.registrar({
    empresaId: contexto.empresaId,
    actorPersonaId: persona,
    accion: "IMPORTE_CAMBIADO_AL_CARGAR",
    entidad: "linea_cuenta",
    entidadId: linea.lineaId,
    antes: { precioUnitario: precioUnitarioATexto(precio.precioDeCatalogo) },
    despues: {
      cuentaId: linea.cuentaId,
      estadiaId: opciones.cambioDeImporte.estadiaId,
      productoId: linea.productoId,
      cantidad: linea.cantidad,
      precioUnitario: precioUnitarioATexto(precio.precioUnitario),
    },
  });
}
