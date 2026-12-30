import "server-only";
import { revalidatePath } from "next/cache";
import { errorDeCodigo, type Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import {
  preguntarPorElCobro,
  registrarElCobroDeLaEstadia,
  verElCobroDeLaEstadia,
  type CobroRegistradoParaLaPantalla,
  type DependenciasDeCobroDeLaEstadiaWeb,
  type HojaDelCobroDeLaEstadia,
} from "../../../src/composicion/cobro-de-la-estadia-web";
import { RUTA_DE_LA_CUENTA, RUTA_DE_RESERVA } from "../ui/plantillas/reservas/rutas-de-reservas";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { errorConElPermisoQueFalta, permisosDeLaPersona } from "./permisos-de-la-persona";
import { dependencias, sucursalDeTrabajo } from "./reservas";

/** El servidor de «Registrar cobro». La empresa y la persona las pone `conLaEmpresa`; la sucursal, la del dispositivo. Del navegador viene el id de la estadía y lo que se cobra. */
const deLaEstadia: DependenciasDeCobroDeLaEstadiaWeb = {
  ...dependencias,
  cobro: web.cobroDeReservas,
  cajas: web.consultasDeVentas,
  sucursales: web.consultasDeEmpresas,
};

const PERMISOS_PARA_COBRAR = [
  "reservas.registrar_cobro",
  "ingresos_de_dinero.registrar",
  // Los dos de la ficha que el cobro arma cuando la habitación no tiene cliente.
  "estadias.editar",
  "partes.crear",
] as const;

/** ¿El plan incluye el cobro de señas Y el negocio lo encendió (DEC-RES-137)? Decide si se ofrece; cobrar lo vuelve a exigir el servidor. Ante la duda, `false`. */
export async function cobroDeSenasEncendido(contexto: ContextoOperativo): Promise<boolean> {
  const permisos = await permisosDeLaPersona(contexto);
  if (permisos === null || !permisos.funcionesEncendidas.includes("cobro_de_senas")) return false;
  const encendido = await web.configuracionDeLaEmpresa().estaEncendida(contexto, "cobro_de_senas");
  return encendido.ok && encendido.valor;
}

export async function cargarElCobroDeLaEstadia(
  contexto: ContextoOperativo,
  estadiaId: string,
): Promise<Respuesta<HojaDelCobroDeLaEstadia>> {
  // Apagado, la pantalla tampoco abre por su dirección.
  if (!(await cobroDeSenasEncendido(contexto))) {
    return { ok: false, error: errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA") };
  }
  const sucursal = await sucursalDeTrabajo(contexto);
  if (!sucursal.ok) return sucursal;
  const hoja = await verElCobroDeLaEstadia(deLaEstadia, contexto, sucursal.dato, estadiaId);
  return hoja.ok
    ? hoja
    : {
        ok: false,
        error: await errorConElPermisoQueFalta(contexto, hoja.error, ["folios.ver", "ventas.ver"]),
      };
}

const delPedido = (estadiaId: string, pedido: unknown): unknown => ({
  ...(typeof pedido === "object" && pedido !== null ? pedido : {}),
  estadiaId,
});

export function registrarElCobroDeLaSena(
  estadiaId: string,
  pedido: unknown,
): Promise<Respuesta<CobroRegistradoParaLaPantalla>> {
  return conLaEmpresa(async (contexto) => {
    const sucursal = await sucursalDeTrabajo(contexto);
    if (!sucursal.ok) return sucursal;
    const hecho = await registrarElCobroDeLaEstadia(
      deLaEstadia,
      contexto,
      sucursal.dato,
      delPedido(estadiaId, pedido),
    );
    if (hecho.ok) {
      revalidatePath(RUTA_DE_LA_CUENTA);
      revalidatePath(RUTA_DE_RESERVA);
      return hecho;
    }
    return {
      ok: false,
      error: await errorConElPermisoQueFalta(contexto, hecho.error, PERMISOS_PARA_COBRAR),
    };
  });
}

export function preguntarPorLaSena(
  estadiaId: string,
  pedido: unknown,
): Promise<Respuesta<Readonly<{ entro: boolean }>>> {
  return conLaEmpresa(async (contexto) => {
    const sucursal = await sucursalDeTrabajo(contexto);
    if (!sucursal.ok) return sucursal;
    return preguntarPorElCobro(deLaEstadia, contexto, sucursal.dato, delPedido(estadiaId, pedido));
  });
}
