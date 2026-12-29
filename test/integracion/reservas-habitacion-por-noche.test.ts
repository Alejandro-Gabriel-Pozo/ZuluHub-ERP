import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { habitacionPorNocheEnTx, type Capacidad } from "../../src/modulos/reservas/publico";
import type { Resultado } from "../../src/primitivas/resultado/resultado";
import { sumarDiasCiviles } from "../../src/primitivas/tiempo/fecha-civil";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { ahoraDeLaCorrida, hoyDeNegocio } from "./reloj-de-la-corrida";
import {
  armarCasosDeReservas,
  crearEntornoDeReservas,
  crearMundoDeReservas,
  type MundoDeReservas,
} from "./reservas-apoyo";
import { nombreUnico } from "./unicos";

/**
 * La lectura de habitación y tipo por noche que usa la factura del alojamiento, con una base real. Previene: facturar una noche vivida con la habitación a la que se mudaron después, una
 * habitación inventada para una noche no dormida y datos de otra empresa o sucursal.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 60_000 });

const DOBLE: Capacidad = {
  maximoAdultos: 2,
  maximoMenores: 1,
  plazas: 2,
  plazasEnCamaCompartida: 0,
  maximoCamasExtra: 1,
  maximoCunas: 1,
};
const id = (): string => randomUUID();
const dia = (desplazamiento: number): string => {
  const r = sumarDiasCiviles(hoyDeNegocio(), desplazamiento);
  if (!r.ok) throw new Error(r.error);
  return r.valor;
};
const valor = <T, E>(r: Resultado<T, E>): T => {
  if (!r.ok) throw new Error(`se esperaba ok y fue ${JSON.stringify(r.error)}`);
  return r.valor;
};

describe.skipIf(base === null)("reservas: habitación y tipo por noche", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeReservas>;
  let dueno: pg.Client;
  let casos: ReturnType<typeof armarCasosDeReservas>;
  let m: MundoDeReservas;
  let otra: MundoDeReservas;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeReservas(propia.base, 4);
    casos = armarCasosDeReservas(entorno);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    m = await crearMundoDeReservas(entornoBase, dueno);
    otra = await crearMundoDeReservas(entornoBase, dueno);
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  const habitacion = async () => {
    const nombre = nombreUnico("Tipo");
    const tipo = valor(
      await casos.crearTipoDeHabitacion(m.ctx(), {
        id: id(),
        sucursalId: m.sucursal,
        nombre,
        encuadre: "HOSPEDAJE",
        capacidad: DOBLE,
      }),
    ).tipo.id;
    const creada = valor(
      await casos.crearHabitacion(m.ctx(), {
        id: id(),
        sucursalId: m.sucursal,
        nombre: nombreUnico("Hab"),
        tipoId: tipo,
      }),
    ).habitacion.id;
    return { id: creada, tipo: nombre };
  };

  const leer = (mundo: MundoDeReservas, estadiaId: string, noches: string[], sucursalId?: string) =>
    entorno
      .ejecutar({ contexto: mundo.ctx(), soloLectura: true }, async (tx) => ({
        ok: true as const,
        valor: await habitacionPorNocheEnTx(tx, mundo.ctx(), {
          estadiaId,
          sucursalId: sucursalId ?? mundo.sucursal,
          noches,
        }),
      }))
      .then(valor);

  it("cambio de habitación y salida anticipada: cada noche vivida en la suya, las no dormidas sin habitación", async () => {
    const primera = await habitacion();
    const segunda = await habitacion();
    const e = valor(
      await casos.crearEstadia(m.ctx(), {
        id: id(),
        habitacionId: primera.id,
        entrada: dia(0),
        salida: dia(4),
        titular: "Ana Pérez",
        adultos: 2,
        menores: 0,
      }),
    ).estadia;
    valor(await casos.registrarEntrada(m.ctx(), { estadiaId: e.id }));
    const enDosDias = m.ctx(new Date(ahoraDeLaCorrida().getTime() + 2 * 86_400_000));
    const actual = valor(
      await entorno.ejecutar({ contexto: m.ctx(), soloLectura: true }, async (tx) => ({
        ok: true as const,
        valor: await tx.estadias.porId(m.empresa, e.id),
      })),
    );
    valor(
      await casos.reprogramarEstadia(enDosDias, {
        estadiaId: e.id,
        versionEsperada: actual?.version ?? 0,
        habitacionId: segunda.id,
        entrada: dia(0),
        salida: dia(4),
      }),
    );
    const noches = [dia(0), dia(1), dia(2), dia(3), dia(4)];
    const en = (noche: string, h: { id: string; tipo: string } | null) => ({
      noche,
      habitacionId: h?.id ?? null,
      tipoDeLaHabitacion: h?.tipo ?? null,
    });
    expect(await leer(m, e.id, noches)).toEqual([
      en(dia(0), primera),
      en(dia(1), primera),
      en(dia(2), segunda),
      en(dia(3), segunda),
      en(dia(4), null),
    ]);
    const enTresDias = m.ctx(new Date(ahoraDeLaCorrida().getTime() + 3 * 86_400_000));
    valor(await casos.registrarSalida(enTresDias, { estadiaId: e.id }));
    expect(await leer(m, e.id, noches)).toEqual([
      en(dia(0), primera),
      en(dia(1), primera),
      en(dia(2), segunda),
      en(dia(3), null),
      en(dia(4), null),
    ]);

    expect(await leer(otra, e.id, noches)).toBeNull();
    expect(await leer(m, e.id, noches, id())).toBeNull();
    expect(await leer(m, id(), noches)).toBeNull();
  });
});
