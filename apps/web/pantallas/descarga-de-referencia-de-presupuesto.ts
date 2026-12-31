import { errorDeCodigo } from "../../../src/capacidades/experiencia/respuesta";
import { conLaEmpresa } from "../servidor/con-la-empresa";
import { archivoDeReferencia } from "../servidor/referencia-de-presupuesto";
import { respuestaDeErrorDeDescarga } from "./respuesta-de-error-de-descarga";
import { desdeElPresupuesto } from "./origenes-de-descarga";

/**
 * La descarga de una orden de compra o expediente (`.../presupuestos/[id]/referencia/[clase]`): redirige al enlace de 60 s del almacén, firmado al pedirlo. Nunca se cachea.
 * Chequeo: `test/web/referencia-de-presupuesto-descarga.test.ts`.
 */
export async function descargarElArchivoDeReferencia(id: string, clase: string): Promise<Response> {
  const respuesta = await conLaEmpresa((contexto) => archivoDeReferencia(contexto, id, clase));
  if (!respuesta.ok) return respuestaDeErrorDeDescarga(respuesta.error, desdeElPresupuesto(id));
  // Lo que no sea https (o el enlace falso de las pruebas) no se sigue.
  if (!respuesta.dato.enlace.startsWith("https://")) {
    return respuestaDeErrorDeDescarga(
      errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA"),
      desdeElPresupuesto(id),
    );
  }
  return new Response(null, {
    status: 302,
    headers: {
      Location: respuesta.dato.enlace,
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}
