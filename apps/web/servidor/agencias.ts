import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  anularLaLiquidacion,
  cambiarLaAgencia,
  cargarLaAgencia,
  leerAgenciasDeLaReserva,
  leerAgenciasParaElegir,
  leerLasAgencias,
  leerLasLiquidaciones,
  leerPendientes,
  liquidarLaComision,
  ponerLaAgencia,
  quitarLaAgencia,
  type DependenciasDeAgenciasWeb,
} from "../../../src/composicion/agencias-web";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import {
  RUTA_DE_AGENCIAS,
  RUTA_DE_LIQUIDACIONES_DE_AGENCIAS,
} from "../ui/plantillas/agencias/rutas-de-agencias";
import { RUTA_DE_RESERVA } from "../ui/plantillas/reservas/rutas-de-reservas";
import type { ResultadoDeAccion } from "./acciones";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { textoDe } from "./formularios-de-caja";
import { dependenciasDeSesion } from "./sesion";

/**
 * «Agencias y comisiones» (DEC-RES-221): las lecturas de sus páginas y lo que hacen sus acciones. La empresa y quién actúa salen de la SESIÓN; el permiso, el alcance, los importes y la versión los decide el
 * servidor dentro de su transacción. Los id de alta y de liquidación los fija la página al abrirse (doble toque = una sola vez).
 */
const dependencias: DependenciasDeAgenciasWeb = {
  casosDeUso: web.casosDeUsoDeAgencias,
  consultas: web.consultasDeAgencias,
  identidad: web.consultasDeIdentidad,
  respuesta: dependenciasDeSesion.respuesta,
};

export const nuevoIdDeAgencias = (): string => crypto.randomUUID();

export const cargarLasAgencias = (contexto: ContextoOperativo) =>
  leerLasAgencias(dependencias, contexto);
export const cargarAgenciasParaElegir = (contexto: ContextoOperativo) =>
  leerAgenciasParaElegir(dependencias, contexto);
export const cargarAgenciasDeLaReserva = (contexto: ContextoOperativo, estadiaId: string) =>
  leerAgenciasDeLaReserva(dependencias, contexto, estadiaId);
export const cargarPendientes = (
  contexto: ContextoOperativo,
  agenciaId: string,
  sucursalId: string,
) => leerPendientes(dependencias, contexto, agenciaId, sucursalId);
export const cargarLiquidaciones = (contexto: ContextoOperativo) =>
  leerLasLiquidaciones(dependencias, contexto);

/** Lo que hace una acción: si sale bien, vuelve a pedir la página; si no, la vuelve a pedir igual (lo que cambió se ve) y devuelve el error, sin rearmar el formulario. */
async function hacer(
  ruta: string,
  volverA: string | null,
  trabajo: (contexto: ContextoOperativo) => Promise<Respuesta<null>>,
): Promise<ResultadoDeAccion> {
  const respuesta = await conLaEmpresa(trabajo);
  revalidatePath(ruta);
  if (!respuesta.ok) return { error: respuesta.error };
  if (volverA !== null) redirect(volverA);
  return { error: null };
}

/** La persona escribe «10,5»; el servidor guarda con punto. */
const porcentajeDe = (datos: FormData): string =>
  textoDe(datos, "porcentaje").trim().replace(",", ".");

export const altaDeAgencia = (id: string, datos: FormData) =>
  hacer(RUTA_DE_AGENCIAS, RUTA_DE_AGENCIAS, (contexto) =>
    cargarLaAgencia(dependencias, contexto, {
      id,
      parteId: textoDe(datos, "parteId"),
      porcentaje: porcentajeDe(datos),
    }),
  );

export const cambioDeAgencia = (
  id: string,
  version: number,
  activa: boolean,
  porcentajeVisto: string,
  datos: FormData | null,
) =>
  hacer(RUTA_DE_AGENCIAS, null, (contexto) =>
    cambiarLaAgencia(dependencias, contexto, {
      id,
      version,
      activa,
      porcentaje: datos === null ? porcentajeVisto : porcentajeDe(datos),
    }),
  );

export const ponerEnLaReserva = (
  habitaciones: readonly string[],
  datos: FormData,
): Promise<ResultadoDeAccion> => {
  const donde = textoDe(datos, "donde");
  const toda = donde === "toda";
  return hacer(RUTA_DE_RESERVA, null, (contexto) =>
    ponerLaAgencia(dependencias, contexto, {
      agenciaId: textoDe(datos, "agenciaId"),
      estadiaId: toda ? (habitaciones[0] ?? "") : donde,
      todaLaReserva: toda,
    }),
  );
};

export const quitarDeLaReserva = (estadiaId: string) =>
  hacer(RUTA_DE_RESERVA, null, (contexto) =>
    quitarLaAgencia(dependencias, contexto, { estadiaId, todaLaReserva: false }),
  );

export const liquidarAgencia = (
  id: string,
  agenciaId: string,
  sucursalId: string,
  volverA: string,
  datos: FormData,
) =>
  hacer(RUTA_DE_LIQUIDACIONES_DE_AGENCIAS, volverA, (contexto) =>
    liquidarLaComision(dependencias, contexto, {
      id,
      agenciaId,
      sucursalId,
      estadiaIds: datos.getAll("estadiaIds").map(String),
      calculadoVisto: textoDe(datos, "calculadoVisto"),
      importe: textoDe(datos, "importe"),
      motivo: datos.has("motivo") ? textoDe(datos, "motivo") : null,
    }),
  );

export const anularLiquidacionDeAgencia = (id: string, datos: FormData) =>
  hacer(RUTA_DE_LIQUIDACIONES_DE_AGENCIAS, null, (contexto) =>
    anularLaLiquidacion(dependencias, contexto, { id, motivo: textoDe(datos, "motivo") }),
  );
