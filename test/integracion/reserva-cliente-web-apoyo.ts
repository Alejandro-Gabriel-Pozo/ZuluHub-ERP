import { randomUUID } from "node:crypto";
import type { Respuesta } from "../../src/capacidades/experiencia/respuesta";
import {
  crearElArmado,
  crearLaCama,
  definirLosArmadosDeLaHabitacion,
} from "../../src/composicion/armados-web";
import {
  crearElTipo,
  crearLaHabitacion,
  type DependenciasDeReservasWeb,
} from "../../src/composicion/reservas-web";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import { sumarDiasCiviles } from "../../src/primitivas/tiempo/fecha-civil";
import { hoyDeNegocio } from "./reloj-de-la-corrida";
import type { MundoDeReservas } from "./reservas-apoyo";
import { nombreUnico, numeroUnico } from "./unicos";

/** Apoyo de las pruebas de la ficha «Reserva» con cliente y aviso (DEC-RES-048): reservas reales con los datos del titular que se pida, por la composición de la web. */

const DOBLE = {
  maximoAdultos: "2",
  maximoMenores: "1",
  plazas: "2",
  plazasEnCamaCompartida: "2",
  maximoCamasExtra: "1",
  maximoCunas: "1",
};
export type Titular = Partial<{
  titular: string;
  telefono: string;
  email: string;
  documentoTipo: string;
  documentoNumero: string;
}>;

const dia = (desplazamiento: number): string => {
  const r = sumarDiasCiviles(hoyDeNegocio(), desplazamiento);
  if (!r.ok) throw new Error(r.error);
  return r.valor;
};
export const dato = <T>(r: Respuesta<T>): T => {
  if (!r.ok) throw new Error(`se esperaba ok y fue ${r.error.codigo}`);
  return r.dato;
};
export const codigo = (r: Respuesta<unknown>) => (r.ok ? null : r.error.codigo);
export const telefonoUnico = (): string => `+54 9 299 ${String(1_000_000 + numeroUnico())}`;

/** Lo que arma una reserva real por la composición de la web: un armado con UNA cama (la habitación lo admite y se completa sola), la habitación y la reserva que entra hoy y sale en dos noches. */
export function armarReservador(d: DependenciasDeReservasWeb) {
  const armadoDe = async (mundo: MundoDeReservas): Promise<string> => {
    const camaId = dato(
      await crearLaCama(d, mundo.ctx(), {
        claveDeCreacion: randomUUID(),
        nombre: nombreUnico("Cama"),
        descripcion: "2 camas individuales",
      }),
    ).camaId;
    return dato(
      await crearElArmado(d, mundo.ctx(), {
        claveDeCreacion: randomUUID(),
        nombre: nombreUnico("Armado"),
        plazas: "2",
        camaIds: [camaId],
      }),
    ).armadoId;
  };
  const habitacion = async (
    mundo: MundoDeReservas,
    sucursal: string,
    armadoId: string,
  ): Promise<string> => {
    const tipoId = dato(
      await crearElTipo(d, mundo.ctx(), sucursal, {
        claveDeCreacion: randomUUID(),
        nombre: nombreUnico("Tipo"),
        encuadre: "HOSPEDAJE",
        ...DOBLE,
      }),
    ).tipoId;
    const habitacionId = dato(
      await crearLaHabitacion(d, mundo.ctx(), sucursal, {
        claveDeCreacion: randomUUID(),
        nombre: nombreUnico("Hab"),
        tipoId,
        horaEntrada: "14:00",
        horaSalida: "10:00",
      }),
    ).habitacionId;
    dato(
      await definirLosArmadosDeLaHabitacion(d, mundo.ctx(), sucursal, {
        habitacionId,
        armadoIds: [armadoId],
      }),
    );
    return habitacionId;
  };
  return async (
    cantidad: number,
    titular: Titular,
    mundo: MundoDeReservas,
    sucursal: string = mundo.sucursal,
  ) => {
    const armadoId = await armadoDe(mundo);
    const estadiaIds: string[] = [];
    const habitaciones: HabitacionSembrada[] = [];
    for (let i = 0; i < cantidad; i += 1) {
      const id = randomUUID();
      estadiaIds.push(id);
      habitaciones.push({
        id,
        habitacionId: await habitacion(mundo, sucursal, armadoId),
        entrada: dia(0),
        salida: dia(2),
        armadoId,
        adultos: "2",
        menores: "0",
        importePactado: "150000",
      });
    }
    const creada = await cargarConImporteSuelto(d, mundo.ctx(), {
      claveDeCreacion: randomUUID(),
      titular: titular.titular ?? "Pérez, Ana",
      ...(titular.telefono === undefined ? {} : { telefono: titular.telefono }),
      ...(titular.email === undefined ? {} : { email: titular.email }),
      ...(titular.documentoTipo === undefined ? {} : { documentoTipo: titular.documentoTipo }),
      ...(titular.documentoNumero === undefined
        ? {}
        : { documentoNumero: titular.documentoNumero }),
      habitaciones,
    });
    return { reservaId: creada.reservaId, estadiaIds };
  };
}

export type HabitacionSembrada = Readonly<{
  id: string;
  habitacionId: string;
  entrada: string;
  salida: string;
  armadoId: string;
  adultos: string;
  menores: string;
  importePactado: string;
}>;

/**
 * Una reserva con «importe suelto», como las cargadas antes de que «Cargar reserva» dejara de pedirlo (DEC-RES-094): se siembra con el caso de uso, que lo sigue aceptando; la entrada de la web ya no
 * lo lee. Sirve para probar que esas reservas se siguen viendo y que editarlas no les borra el importe.
 */
export async function cargarConImporteSuelto(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  pedido: Readonly<{
    claveDeCreacion: string;
    titular: string;
    telefono?: string;
    email?: string;
    documentoTipo?: string;
    documentoNumero?: string;
    nota?: string;
    habitaciones: readonly HabitacionSembrada[];
  }>,
): Promise<Readonly<{ reservaId: string; numero: number }>> {
  const { claveDeCreacion, habitaciones, nota, ...huesped } = pedido;
  const creada = await d.casosDeUso().crearReserva(contexto, {
    id: claveDeCreacion,
    nota,
    habitaciones: habitaciones.map((h) => ({
      ...huesped,
      ...h,
      adultos: Number(h.adultos),
      menores: Number(h.menores),
    })),
  });
  if (!creada.ok) throw new Error(JSON.stringify(creada.error));
  return { reservaId: creada.valor.reserva.id, numero: creada.valor.reserva.numero };
}
