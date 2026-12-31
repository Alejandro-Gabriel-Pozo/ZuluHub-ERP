import "server-only";
import {
  errorDeCodigo,
  type ErrorPublico,
  type Respuesta,
} from "../../../src/capacidades/experiencia/respuesta";
import { datosDeLaDevolucion } from "../../../src/composicion/devolucion-en-caja-web";
import type { ErrorDeDevolucion } from "../../../src/modulos/compras/publico";
import type { RechazoDeAnular } from "../ui/plantillas/compras/pago/devolucion";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { errorConElPermisoQueFalta } from "./permisos-de-la-persona";
import { dependenciasDeSesion } from "./sesion";

/**
 * Corre una anulación con la caja que se haya elegido en la hoja (si hay): la respuesta si salió bien, o el rechazo que la hoja muestra.
 */
export async function anularConEleccionDeCaja<T>(
  datos: FormData,
  anular: (
    eleccion: Readonly<{ devolverEnCajaId?: string }>,
    alPedirDevolucion: (e: ErrorDeDevolucion) => void,
  ) => Promise<Respuesta<T>>,
): Promise<Readonly<{ ok: true; respuesta: Respuesta<T> }> | RechazoDeAnular> {
  const elegida = datos.get("devolverEnCajaId");
  let devolucion: ErrorDeDevolucion | null = null;
  const respuesta = await anular(
    typeof elegida === "string" && elegida !== "" ? { devolverEnCajaId: elegida } : {},
    (e) => {
      devolucion = e;
    },
  );
  return respuesta.ok ? { ok: true, respuesta } : rechazoDeAnular(respuesta.error, devolucion);
}

/** El rechazo de anular un pago: nombra el permiso que falta (DEC-PAN-138) y, si la caja de ese pago ya cerró, suma dónde puede entrar el efectivo. */
async function rechazoDeAnular(
  error: ErrorPublico,
  devolucion: ErrorDeDevolucion | null,
): Promise<RechazoDeAnular> {
  const r = await conLaEmpresa(async (contexto) => {
    const datos =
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
          );
    // Hay que elegir una caja y no se pueden ver: se nombra ese permiso, no el consejo de ajustar la caja (dejaría el pago vigente).
    const sinVerCajas =
      devolucion !== null && datos === null
        ? await errorConElPermisoQueFalta(contexto, errorDeCodigo("SIN_PERMISO"), ["cajas.ver"])
        : null;
    const rechazo =
      sinVerCajas?.clave === "error.sin_permiso_con_nombre"
        ? sinVerCajas
        : await errorConElPermisoQueFalta(contexto, error, [
            "comprobantes_de_proveedor.anular_pago",
          ]);
    return { ok: true as const, dato: { error: rechazo, devolucion: datos } };
  });
  if (!r.ok) return { estado: "ERROR", error };
  return {
    estado: "ERROR",
    error: r.dato.error,
    ...(r.dato.devolucion === null ? {} : { devolucion: r.dato.devolucion }),
  };
}
