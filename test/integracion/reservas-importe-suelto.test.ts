import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import type { Resultado } from "../../src/primitivas/resultado/resultado";
import { sumarDiasCiviles } from "../../src/primitivas/tiempo/fecha-civil";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { ahoraDeLaCorrida, hoyDeNegocio } from "./reloj-de-la-corrida";
import {
  armarCasosDeReservas,
  crearEntornoDeReservas,
  crearMundoDeReservas,
  sumarPersonaDeReservas,
  type MundoDeReservas,
} from "./reservas-apoyo";
import { personaConRolPropio } from "./roles-propios-apoyo";
import { nombreUnico } from "./unicos";

/**
 * El importe suelto de una estadía es un precio escrito a mano: ponerlo, cambiarlo o borrarlo exige `estadias.ajustar_precio` (DEC-RES-058), que de fábrica tienen gerencia y administración y se
 * puede delegar. Previene: que recepción escriba cualquier monto por el campo «Importe» saltándose la regla de cobrar al precio de la tarifa.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 60_000 });

const id = (): string => randomUUID();
const dia = (n: number): string => {
  const r = sumarDiasCiviles(hoyDeNegocio(), n);
  if (!r.ok) throw new Error(r.error);
  return r.valor;
};
const valor = <T, E>(r: Resultado<T, E>): T => {
  if (!r.ok) throw new Error(`se esperaba ok y fue ${JSON.stringify(r.error)}`);
  return r.valor;
};
const error = <T, E>(r: Resultado<T, E>): E | null => (r.ok ? null : r.error);

describe.skipIf(base === null)("reservas: importe suelto con permiso", () => {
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

  const habitacion = async (): Promise<string> => {
    const tipo = valor(
      await casos.crearTipoDeHabitacion(m.ctx(), {
        id: id(),
        sucursalId: m.sucursal,
        nombre: nombreUnico("Tipo"),
        encuadre: "HOSPEDAJE",
        capacidad: {
          maximoAdultos: 2,
          maximoMenores: 0,
          plazas: 2,
          plazasEnCamaCompartida: 0,
          maximoCamasExtra: 0,
          maximoCunas: 0,
        },
      }),
    ).tipo.id;
    return valor(
      await casos.crearHabitacion(m.ctx(), {
        id: id(),
        sucursalId: m.sucursal,
        nombre: nombreUnico("Hab"),
        tipoId: tipo,
      }),
    ).habitacion.id;
  };
  const pedido = async (importePactado?: string) => ({
    id: id(),
    habitacionId: await habitacion(),
    entrada: dia(5),
    salida: dia(7),
    titular: "Ana Pérez",
    adultos: 2,
    menores: 0,
    ...(importePactado === undefined ? {} : { importePactado }),
  });
  const delegado = () =>
    personaConRolPropio(dueno, {
      empresa: m.empresa,
      sucursal: m.sucursal,
      acciones: ["estadias.crear", "estadias.editar", "estadias.ajustar_precio"],
      ahora: ahoraDeLaCorrida(),
    });
  const estadias = async (estadiaId: string) =>
    Number(
      (
        await dueno.query<{ n: string }>("select count(*) as n from estadia where id = $1", [
          estadiaId,
        ])
      ).rows[0]?.n,
    );
  const importeDe = async (estadiaId: string) =>
    (
      await dueno.query<{ i: string | null }>(
        "select importe_pactado::text as i from estadia where id = $1",
        [estadiaId],
      )
    ).rows[0]?.i;

  it("recepción no carga un importe, ni solo ni dentro de una reserva, y no queda nada escrito", async () => {
    const operador = await sumarPersonaDeReservas(dueno, m, "OPERADOR");
    const suelto = await pedido("1000");
    expect(error(await casos.crearEstadia(operador(), suelto))).toBe("SIN_PERMISO");
    expect(await estadias(suelto.id)).toBe(0);
    const sinImporte = await pedido();
    const conImporte = await pedido("5");
    const reserva = { id: id(), habitaciones: [sinImporte, conImporte] };
    expect(error(await casos.crearReserva(operador(), reserva))).toBe("SIN_PERMISO");
    expect(await estadias(sinImporte.id)).toBe(0);
    // Sin importe, recepción carga como siempre.
    expect(valor(await casos.crearEstadia(operador(), await pedido())).yaExistia).toBe(false);
  });

  it("con el permiso delegado a un rol a medida se carga, y repetir el pedido no duplica", async () => {
    const conPermiso: ContextoOperativo = await delegado();
    const p = await pedido("1000");
    expect(valor(await casos.crearEstadia(conPermiso, p)).yaExistia).toBe(false);
    expect(valor(await casos.crearEstadia(conPermiso, p)).yaExistia).toBe(true);
    expect(await estadias(p.id)).toBe(1);
    expect(await importeDe(p.id)).toBe("1000.00");
  });

  it("al editar, recepción corrige al huésped dejando el importe, pero no lo cambia ni lo borra", async () => {
    const operador = await sumarPersonaDeReservas(dueno, m, "OPERADOR");
    const e = valor(await casos.crearEstadia(m.ctx(), await pedido("1000"))).estadia;
    const editar = (titular: string, importePactado: string | null, versionEsperada: number) => ({
      estadiaId: e.id,
      versionEsperada,
      titular,
      adultos: 2,
      menores: 0,
      importePactado,
    });
    for (const importe of ["1", null]) {
      expect(
        error(await casos.editarEstadia(operador(), editar("Ana Gómez", importe, e.version))),
      ).toBe("SIN_PERMISO");
    }
    expect(await importeDe(e.id)).toBe("1000.00");
    const corregida = valor(
      await casos.editarEstadia(operador(), editar("Ana Gómez", "1000", e.version)),
    ).estadia;
    const cambio = editar("Ana Gómez", "900", corregida.version);
    const conPermiso = await delegado();
    expect(valor(await casos.editarEstadia(conPermiso, cambio)).yaEstaba).toBe(false);
    expect(valor(await casos.editarEstadia(conPermiso, cambio)).yaEstaba).toBe(true);
    expect(await importeDe(e.id)).toBe("900.00");
  });

  it("ni otra sucursal ni otra empresa cambian el importe", async () => {
    const e = valor(await casos.crearEstadia(m.ctx(), await pedido("1000"))).estadia;
    const otraSucursal = (
      await dueno.query<{ id: string }>(
        "insert into sucursal (empresa_id, nombre) values ($1, 'Sur') returning id",
        [m.empresa],
      )
    ).rows[0]?.id as string;
    const ajeno = await sumarPersonaDeReservas(dueno, m, "OPERADOR", otraSucursal);
    const cambio = {
      estadiaId: e.id,
      versionEsperada: e.version,
      titular: "Ana Pérez",
      adultos: 2,
      menores: 0,
      importePactado: "1",
    };
    expect((await casos.editarEstadia(ajeno(), cambio)).ok).toBe(false);
    expect(error(await casos.editarEstadia(otra.ctx(), cambio))).toBe("ESTADIA_NO_ENCONTRADA");
    expect(await importeDe(e.id)).toBe("1000.00");
  });
});
