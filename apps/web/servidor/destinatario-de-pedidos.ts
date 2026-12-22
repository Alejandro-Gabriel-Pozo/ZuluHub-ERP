import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  configurarElDestinatarioDePedidos,
  leerElDestinatarioDePedidos,
  type DependenciasDeDestinatarioDePedidosWeb,
  type DestinatarioParaLaPantalla,
} from "../../../src/composicion/destinatario-de-pedidos-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { RUTA_DEL_DESTINATARIO_DE_PEDIDOS } from "../ui/plantillas/compras/rutas-de-compras";
import type { ResultadoDeAccion } from "./acciones";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { textoDe } from "./formularios-de-caja";
import { dependenciasDeSesion } from "./sesion";

/**
 * «Elegir a quién se piden los pagos»: la lectura para la página y «Guardar» para la acción. Finas a propósito (ADR-015, punto 2): la empresa y quién actúa salen de la SESIÓN, nunca del formulario; todo lo
 * demás (permisos, alcance, la dirección válida, la versión) lo decide el servidor dentro de su transacción en `src/composicion/destinatario-de-pedidos-web.ts`. Leer NO escribe.
 */

const dependencias: DependenciasDeDestinatarioDePedidosWeb = {
  casosDeUso: web.casosDeUsoDeCompras,
  consultas: web.consultasDeCompras,
  respuesta: dependenciasDeSesion.respuesta,
};

export function cargarElDestinatarioDePedidos(
  contexto: ContextoOperativo,
): Promise<Respuesta<DestinatarioParaLaPantalla>> {
  return leerElDestinatarioDePedidos(dependencias, contexto);
}

/** Guarda la dirección; si sale bien vuelve a pedir la página; si no, devuelve el error ya traducido. */
export async function guardarElDestinatarioDePedidos(datos: FormData): Promise<ResultadoDeAccion> {
  const respuesta = await conLaEmpresa((contexto) =>
    configurarElDestinatarioDePedidos(dependencias, contexto, {
      direccion: textoDe(datos, "direccion"),
    }),
  );
  if (!respuesta.ok) return { error: respuesta.error };
  revalidatePath(RUTA_DEL_DESTINATARIO_DE_PEDIDOS);
  redirect(RUTA_DEL_DESTINATARIO_DE_PEDIDOS);
}
