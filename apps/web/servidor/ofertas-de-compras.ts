import "server-only";
/**
 * Parte dedicada de `modulos.ts` (archivo central, ver su encabezado): las ofertas de botones de «Compras».
 */
import type { ClaveAccion } from "../../../src/capacidades/modulos/catalogo";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import {
  SIN_ACCIONES_DE_LA_COMPRA,
  type AccionesDeLaCompraParaLaPantalla,
} from "../ui/plantillas/compras/ficha/modelo-de-ficha-de-compra";
import { puedeCargarLaFactura } from "./factura-de-la-compra";
import { permisosDeLaPersona } from "./permisos-de-la-persona";

/**
 * Lo que la persona puede hacer sobre una compra: corregir el precio de una línea (`compras.corregir`) y anularla (`recepciones.anular`) (Compras PR 10), y declarar y anular el pago de su factura (`comprobantes_de_proveedor.pagar` y `.anular_pago`; Compras PR 8), de gerente y administrador. Solo ayuda para
 * ofrecer o esconder botones: cada acción vuelve a pasar por el guard dentro de su transacción. Sin permisos leídos, todo cerrado (denegar por defecto).
 */
export async function accionesDeLaCompra(
  contexto: ContextoOperativo,
): Promise<AccionesDeLaCompraParaLaPantalla> {
  const permisos = await permisosDeLaPersona(contexto);
  if (permisos === null) return SIN_ACCIONES_DE_LA_COMPRA;
  const puede = (accion: ClaveAccion): boolean => permisos.acciones.includes(accion);
  return {
    corregir: puede("compras.corregir"),
    anular: puede("recepciones.anular"),
    pagar: puede("comprobantes_de_proveedor.pagar"),
    anularPago: puede("comprobantes_de_proveedor.anular_pago"),
    verNotas:
      puede("notas_de_credito_de_proveedor.ver") && puede("notas_de_debito_de_proveedor.ver"),
    cambiarElComprobante:
      puede("comprobantes_de_proveedor.reemplazar") &&
      puede("comprobantes_de_proveedor.anular") &&
      puede("comprobantes_de_proveedor.registrar"),
    cargarFactura: await puedeCargarLaFactura(contexto),
  };
}

/**
 * ¿La persona puede crear rubros de gasto (`rubros_de_gasto.administrar`)? Solo ayuda para ofrecer el enlace «Agregar rubro» en «Salida de dinero»: la pantalla de rubros vuelve a pasar por el guard.
 * Sin permisos leídos, `false` (denegar por defecto).
 */
export async function puedeAdministrarLosRubros(contexto: ContextoOperativo): Promise<boolean> {
  const permisos = await permisosDeLaPersona(contexto);
  return permisos !== null && permisos.acciones.includes("rubros_de_gasto.administrar");
}
