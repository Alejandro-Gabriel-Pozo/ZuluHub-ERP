import "server-only";
import { errorDeCodigo, type Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  cerrarLaMesaALaHabitacion,
  listarLasHabitacionesParaCargar,
  venderLaVentaALaHabitacion,
} from "../../../src/composicion/cargar-a-la-habitacion-web";
import { totalCargadoAHabitaciones } from "../../../src/composicion/cargado-a-habitaciones-web";
import type { VentaACuentaParaLaPantalla } from "../../../src/composicion/vender-a-cuenta-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import {
  cerrarLaMesaALaHabitacionAccion,
  venderLaVentaALaHabitacionAccion,
} from "../app/s/app/acciones-de-cargar-a-la-habitacion";
import type { CargaALaHabitacionDelCobro } from "../ui/plantillas/cobrar/modelo-de-cargar-a-la-habitacion";
import { textosDeCargarALaHabitacion } from "../ui/plantillas/cobrar/textos-de-cargar-a-la-habitacion";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { dependenciasDeSesion } from "./sesion";
import { sucursalDelPedido } from "./sucursal-elegida";

/**
 * «Cargar a la habitación» (DEC-RES-101): la lista que ofrece el cobro y las dos acciones (mostrador y mesa). Fino como `vender-a-cuenta.ts`: resuelve QUIÉN y DÓNDE actúa; permisos, aislamiento y
 * reglas viven en los casos de uso. LA SUCURSAL la fija el servidor; sin ninguna, el genérico.
 */

const SIN_SUCURSAL = { ok: false, error: errorDeCodigo("CAJA_ACCION_NO_PERMITIDA") } as const;

async function laSucursal(contexto: ContextoOperativo): Promise<Respuesta<string>> {
  const sucursal = await sucursalDelPedido(contexto);
  if (!sucursal.ok) return sucursal;
  return sucursal.dato.efectiva === "" ? SIN_SUCURSAL : { ok: true, dato: sucursal.dato.efectiva };
}

/** Las habitaciones de la sucursal de trabajo; `undefined` si no se puede ofrecer (sin permiso, Reservas cerrado o sin sucursal): el cobro no muestra el botón. */
async function habitaciones(contexto: ContextoOperativo) {
  const sucursal = await laSucursal(contexto);
  if (!sucursal.ok) return undefined;
  const lista = await listarLasHabitacionesParaCargar(
    { consultas: web.consultasDeReservas, respuesta: dependenciasDeSesion.respuesta },
    contexto,
    sucursal.dato,
  );
  return lista.ok ? lista.dato.habitaciones : undefined;
}

export async function cargaDeLaMesaDeLaPagina(
  contexto: ContextoOperativo,
): Promise<CargaALaHabitacionDelCobro | undefined> {
  const lista = await habitaciones(contexto);
  return lista === undefined
    ? undefined
    : {
        habitaciones: lista,
        confirmar: cerrarLaMesaALaHabitacionAccion,
        textos: textosDeCargarALaHabitacion(),
      };
}

export async function cargaDelMostradorDeLaPagina(
  contexto: ContextoOperativo,
): Promise<CargaALaHabitacionDelCobro | undefined> {
  const lista = await habitaciones(contexto);
  return lista === undefined
    ? undefined
    : {
        habitaciones: lista,
        confirmar: venderLaVentaALaHabitacionAccion,
        textos: textosDeCargarALaHabitacion(),
      };
}

export function venderALaHabitacionDelMostrador(
  pedido: unknown,
): Promise<Respuesta<VentaACuentaParaLaPantalla>> {
  return conLaEmpresa(async (contexto) => {
    const sucursal = await laSucursal(contexto);
    if (!sucursal.ok) return sucursal;
    return venderLaVentaALaHabitacion(
      { casosDeUso: web.casosDeUsoDeVentas, respuesta: dependenciasDeSesion.respuesta },
      contexto,
      sucursal.dato,
      pedido,
    );
  });
}

export function cerrarLaMesaALaHabitacionDelSalon(
  pedido: unknown,
): Promise<Respuesta<VentaACuentaParaLaPantalla>> {
  return conLaEmpresa(async (contexto) => {
    const sucursal = await laSucursal(contexto);
    if (!sucursal.ok) return sucursal;
    return cerrarLaMesaALaHabitacion(
      { casosDeUso: web.casosDeUsoDeSalon, respuesta: dependenciasDeSesion.respuesta },
      contexto,
      sucursal.dato,
      pedido,
    );
  });
}

/** El total «Cargado a habitaciones» de la jornada que muestra el cierre; `null` si no hay o no se puede leer. */
export async function cargadoAHabitacionesDeLaPagina(
  contexto: ContextoOperativo,
  fechaDeNegocio: string,
) {
  const sucursal = await laSucursal(contexto);
  if (!sucursal.ok) return null;
  return totalCargadoAHabitaciones({ consultas: web.consultasDeVentas }, contexto, {
    sucursalId: sucursal.dato,
    fechaDeNegocio,
  });
}
