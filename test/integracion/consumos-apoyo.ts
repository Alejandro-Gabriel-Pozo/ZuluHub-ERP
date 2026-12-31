import { randomUUID } from "node:crypto";
import type pg from "pg";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import {
  crearCasosDeUsoDeReservas,
  crearConsultasDeReservas,
} from "../../src/modulos/reservas/publico";
import type { Capacidad } from "../../src/modulos/reservas/publico";
import { sumarDiasCiviles } from "../../src/primitivas/tiempo/fecha-civil";
import { nombreUnico, numeroUnico } from "./unicos";
import { FECHA_DE_NEGOCIO, valorDe, type MundoDeVentas } from "./ventas-apoyo";

/** Apoyo de las pruebas de consumos a la habitación: estadías con sus casos de uso REALES, sobre la misma base que ventas. */

const DOBLE: Capacidad = {
  maximoAdultos: 2,
  maximoMenores: 1,
  plazas: 2,
  plazasEnCamaCompartida: 0,
  maximoCamasExtra: 1,
  maximoCunas: 1,
};

/** Un DNI válido y único en la corrida (hay un documento por empresa). */
export const dniUnico = () => String(100_000_000 + numeroUnico());

export function ayudantesDeHabitaciones(m: MundoDeVentas) {
  const casos = crearCasosDeUsoDeReservas({ transacciones: m.entorno as never, reglas: m.reglas });
  const consultas = crearConsultasDeReservas({
    transacciones: m.entorno as never,
    reglas: m.reglas,
  });
  const salida = sumarDiasCiviles(FECHA_DE_NEGOCIO as never, 2);
  if (!salida.ok) throw new Error(salida.error);

  const cliente = async (contexto: ContextoOperativo): Promise<string> => {
    const id = randomUUID();
    await m.dueno.query(
      `insert into parte (id, empresa_id, idempotencia_alta, naturaleza, nombre, creado_por, documento_tipo, documento_numero)
       values ($1, $2, gen_random_uuid(), 'HUMANA', $3, $4, 'DNI', $5)`,
      [id, contexto.empresaId, nombreUnico("Huésped"), contexto.personaId, dniUnico()],
    );
    await m.dueno.query(
      "insert into parte_rol (empresa_id, parte_id, rol, activo) values ($1, $2, 'CUSTOMER', true)",
      [contexto.empresaId, id],
    );
    return id;
  };

  const habitacion = async (contexto: ContextoOperativo, sucursal: string): Promise<string> => {
    const tipo = valorDe(
      await casos.crearTipoDeHabitacion(contexto, {
        id: randomUUID(),
        sucursalId: sucursal,
        nombre: nombreUnico("Tipo"),
        encuadre: "HOSPEDAJE",
        capacidad: DOBLE,
      }),
    ).tipo.id;
    return valorDe(
      await casos.crearHabitacion(contexto, {
        id: randomUUID(),
        sucursalId: sucursal,
        nombre: nombreUnico("Hab"),
        tipoId: tipo,
      }),
    ).habitacion.id;
  };

  /** Una estadía que empieza hoy. Por omisión, con ficha del huésped y con el huésped adentro. */
  const estadia = async (
    contexto: ContextoOperativo,
    sucursal: string,
    opciones: Readonly<{
      conFicha?: boolean;
      entrar?: boolean;
      conReserva?: boolean;
      titular?: string;
    }> = {},
  ): Promise<string> => {
    const habitacionId = await habitacion(contexto, sucursal);
    const datos = {
      id: randomUUID(),
      habitacionId,
      entrada: FECHA_DE_NEGOCIO,
      salida: salida.valor,
      titular: opciones.titular ?? "Ana Pérez",
      adultos: 2,
      menores: 0,
    };
    if (opciones.conReserva === true) {
      valorDe(await casos.crearReserva(contexto, { id: randomUUID(), habitaciones: [datos] }));
    } else {
      valorDe(await casos.crearEstadia(contexto, datos));
    }
    const e = { id: datos.id };
    if (opciones.conFicha !== false) {
      valorDe(
        await casos.vincularEstadiaConCliente(contexto, {
          estadiaId: e.id,
          parteId: await cliente(contexto),
        }),
      );
    }
    if (opciones.entrar !== false) {
      valorDe(await casos.registrarEntrada(contexto, { estadiaId: e.id }));
    }
    return e.id;
  };

  /** Lo que la estadía tiene cargado, leído como el dueño de la base. */
  const cuentaDe = async (cliente_: pg.Client, estadiaId: string) =>
    (
      await cliente_.query<{ cuentas: string; cargos: string; saldo: string }>(
        `select (select count(*) from vinculo_folio_estadia where estadia_id = $1) as cuentas,
                (select count(*) from cargo_de_folio where estadia_id = $1) as cargos,
                (select coalesce(sum(importe), 0)::numeric(18,2) from cargo_de_folio where estadia_id = $1)::text as saldo`,
        [estadiaId],
      )
    ).rows.map((r) => ({
      cuentas: Number(r.cuentas),
      cargos: Number(r.cargos),
      saldo: r.saldo,
    }))[0];

  return { casos, consultas, estadia, habitacion, cuentaDe: (id: string) => cuentaDe(m.dueno, id) };
}
