import type { Respuesta } from "../capacidades/experiencia/respuesta";
import { decidirLaCajaParaCobrar, type EstadoDeLasCajas } from "./decidir-la-caja";

type CajasConNombre = Readonly<{
  cajas: readonly (EstadoDeLasCajas["cajas"][number] &
    Readonly<{ nombre: string; fechaDeNegocio: string | null }>)[];
  jornadaActual: EstadoDeLasCajas["jornadaActual"];
}>;

/** Una caja en la que se puede cobrar. `fechaAnterior`: la jornada de su sesión cuando no es la de hoy (hay que avisarlo antes de cobrar). */
export type CajaParaElegirAlCobrar<O> = Readonly<{
  cajaId: string;
  nombre: string;
  fechaAnterior: string | null;
  opciones: O;
}>;

export type CobroPreparadoDeLaCaja<O> =
  | Readonly<{
      estado: "LISTO";
      cajaId: string;
      opciones: O;
      /** Presente solo si la sesión es de una jornada anterior. */
      deOtraJornada?: Readonly<{ nombre: string; fecha: string }>;
    }>
  | Readonly<{ estado: "ELEGIR_CAJA"; cajas: readonly CajaParaElegirAlCobrar<O>[] }>
  | Readonly<{ estado: "ABRIR_LA_CAJA" | "SIN_CAJA_CREADA" }>
  | Readonly<{ estado: "NO_PERMITIDO"; jornadaCerrada: boolean; cajaEnCierre?: true }>;

/** De las cajas de la sucursal, qué muestra la hoja de cobro: la única, cuáles elegir o por qué no se puede. Si una lectura de opciones falla, el error sale tal cual. */
export async function armarElCobroPreparado<O>(
  estado: CajasConNombre,
  opcionesDe: (cajaId: string) => Promise<Respuesta<O>>,
): Promise<Respuesta<CobroPreparadoDeLaCaja<O>>> {
  const decision = decidirLaCajaParaCobrar(estado);
  if (decision.tipo === "NO_PERMITIDO") {
    return {
      ok: true,
      dato: {
        estado: "NO_PERMITIDO",
        jornadaCerrada: decision.jornadaCerrada,
        ...(decision.cajaEnCierre === true ? { cajaEnCierre: true } : {}),
      },
    };
  }
  if (decision.tipo !== "LISTA" && decision.tipo !== "ELEGIR") {
    return { ok: true, dato: { estado: decision.tipo } };
  }
  const ids = decision.tipo === "LISTA" ? [decision.cajaId] : decision.cajaIds;
  const elegibles: CajaParaElegirAlCobrar<O>[] = [];
  for (const cajaId of ids) {
    const opciones = await opcionesDe(cajaId);
    if (!opciones.ok) return { ok: false, error: opciones.error };
    const caja = estado.cajas.find((c) => c.cajaId === cajaId);
    elegibles.push({
      cajaId,
      nombre: caja?.nombre ?? "",
      fechaAnterior: caja?.jornadaVencida === true ? caja.fechaDeNegocio : null,
      opciones: opciones.dato,
    });
  }
  const [una] = elegibles;
  if (decision.tipo === "ELEGIR" || una === undefined) {
    return { ok: true, dato: { estado: "ELEGIR_CAJA", cajas: elegibles } };
  }
  return {
    ok: true,
    dato: {
      estado: "LISTO",
      cajaId: una.cajaId,
      opciones: una.opciones,
      ...(una.fechaAnterior === null
        ? {}
        : { deOtraJornada: { nombre: una.nombre, fecha: una.fechaAnterior } }),
    },
  };
}
