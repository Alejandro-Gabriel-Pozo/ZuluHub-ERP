import "server-only";
import type { ErrorPublico } from "../../../src/capacidades/experiencia/respuesta";
import { datosDeLaDevolucion } from "../../../src/composicion/devolucion-en-caja-web";
import type { ErrorDeDevolucion } from "../../../src/modulos/compras/publico";
import type { RechazoDeAnular } from "../ui/plantillas/compras/pago/devolucion";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { errorConElPermisoQueFalta } from "./permisos-de-la-persona";
import { dependenciasDeSesion } from "./sesion";

/** El rechazo de anular un pago: nombra el permiso que falta (DEC-PAN-138) y, si la caja de ese pago ya cerró, suma dónde puede entrar el efectivo. */
export async function rechazoDeAnular(
  error: ErrorPublico,
  devolucion: ErrorDeDevolucion | null,
): Promise<RechazoDeAnular> {
  const r = await conLaEmpresa(async (contexto) => ({
    ok: true as const,
    dato: {
      error: await errorConElPermisoQueFalta(contexto, error, [
        "comprobantes_de_proveedor.anular_pago",
      ]),
      devolucion:
        devolucion === null
          ? null
          : await datosDeLaDevolucion(
              {
                consultasDeCaja: web.consultasDeCaja,
                consultasDeEmpresas: web.consultasDeEmpresas,
                respuesta: dependenciasDeSesion.respuesta,
              },
              contexto,
              devolucion,
            ),
    },
  }));
  if (!r.ok) return { estado: "ERROR", error };
  return {
    estado: "ERROR",
    error: r.dato.error,
    ...(r.dato.devolucion === null ? {} : { devolucion: r.dato.devolucion }),
  };
}
