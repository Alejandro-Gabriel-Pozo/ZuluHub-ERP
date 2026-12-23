import "server-only";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  avisarSobreLaFactura,
  cargarLaFacturaDeLaCompra,
  type AvisosParaLaPantalla,
  type DependenciasDeFacturaDeLaCompraWeb,
  type FacturaCargadaParaLaPantalla,
} from "../../../src/composicion/factura-de-la-compra-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { puedeLaAccion } from "./permisos-de-la-persona";
import { dependenciasDeSesion } from "./sesion";

/**
 * «Cargar factura» sobre una compra ya recibida: fina a propósito (ADR-015): la empresa y la persona salen de la SESIÓN y llama a la composición. Que se ofrezca es solo ayuda: el caso de uso vuelve a verificar permiso, alcance y nivel.
 */
export type { AvisosParaLaPantalla, FacturaCargadaParaLaPantalla };

const dependencias: DependenciasDeFacturaDeLaCompraWeb = {
  casosDeUso: web.casosDeUsoDeCompras,
  respuesta: dependenciasDeSesion.respuesta,
};

/** Si a la persona se le ofrece cargar la factura: tiene el permiso y la empresa compra «con factura». Ante cualquier duda, no. */
export async function puedeCargarLaFactura(contexto: ContextoOperativo): Promise<boolean> {
  if (!(await puedeLaAccion(contexto, "comprobantes_de_proveedor.registrar"))) return false;
  const nivel = await web.consultasDeCompras().nivelParaComprar(contexto);
  return nivel.ok && nivel.valor.conFactura;
}

export function cargarLaFacturaDelFormulario(
  pedido: unknown,
): Promise<Respuesta<FacturaCargadaParaLaPantalla>> {
  return conLaEmpresa((contexto) => cargarLaFacturaDeLaCompra(dependencias, contexto, pedido));
}

export function avisarSobreLaFacturaDelFormulario(
  pedido: unknown,
): Promise<Respuesta<AvisosParaLaPantalla>> {
  return conLaEmpresa((contexto) =>
    avisarSobreLaFactura(
      { consultas: web.consultasDeCompras, respuesta: dependenciasDeSesion.respuesta },
      contexto,
      pedido,
    ),
  );
}
