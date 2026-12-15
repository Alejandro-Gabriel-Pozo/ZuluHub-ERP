import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { Capacidad } from "../../src/modulos/reservas/publico";
import type { Resultado } from "../../src/primitivas/resultado/resultado";
import { sumarDiasCiviles } from "../../src/primitivas/tiempo/fecha-civil";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { ahoraDeLaCorrida, hoyDeNegocio } from "./reloj-de-la-corrida";
import {
  armarCasosDeReservas,
  armarConsultasDeReservas,
  crearEntornoDeReservas,
  crearMundoDeReservas,
  type MundoDeReservas,
} from "./reservas-apoyo";
import { personaConRolPropio } from "./roles-propios-apoyo";
import { nombreUnico } from "./unicos";

/**
 * Reservas entre SUCURSALES de la misma empresa (pedido del dueño, 11/12/2026: «Entre empresa y sucursales de la misma empresa / x las dudas»). La base separa empresas (RLS) y ata el
 * tipo y la habitación a una misma sucursal (claves foráneas compuestas); quién ve y toca cada sucursal lo decide el caso de uso con el alcance de quien actúa. Acá actúa alguien con
 * TODAS las acciones de Reservas pero asignado a UNA sola sucursal (un rol propio: el gerente y el administrador operan en todas; el operador hoy solo mira).
 * Previene: que quien trabaja en una sucursal vea, cree, cambie, desactive o dé de baja tipos y habitaciones de otra sucursal de la misma empresa.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 60_000 });

const ACCIONES_DE_RESERVAS = [
  "tipos_de_habitacion.ver",
  "tipos_de_habitacion.crear",
  "tipos_de_habitacion.editar",
  "tipos_de_habitacion.desactivar",
  "tipos_de_habitacion.reactivar",
  "habitaciones.ver",
  "habitaciones.crear",
  "habitaciones.editar",
  "habitaciones.dar_de_baja",
  "habitaciones.reactivar",
];

const DOBLE: Capacidad = {
  maximoAdultos: 2,
  maximoMenores: 1,
  plazas: 2,
  plazasEnCamaCompartida: 2,
  maximoCamasExtra: 1,
  maximoCunas: 1,
};

describe.skipIf(base === null)("reservas: alcance entre sucursales de la misma empresa", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeReservas>;
  let dueno: pg.Client;
  let casos: ReturnType<typeof armarCasosDeReservas>;
  let consultas: ReturnType<typeof armarConsultasDeReservas>;
  let m: MundoDeReservas;
  let norte: string;
  let deNorte: () => ReturnType<MundoDeReservas["ctx"]>;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeReservas(propia.base, 4, (tx) => tx);
    casos = armarCasosDeReservas(entorno);
    consultas = armarConsultasDeReservas(entorno);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    m = await crearMundoDeReservas(entornoBase, dueno);
    norte = (
      await dueno.query<{ id: string }>(
        "insert into sucursal (empresa_id, nombre) values ($1, 'Norte') returning id",
        [m.empresa],
      )
    ).rows[0]?.id as string;
    const contexto = await personaConRolPropio(dueno, {
      empresa: m.empresa,
      sucursal: norte,
      acciones: ACCIONES_DE_RESERVAS,
      ahora: ahoraDeLaCorrida(),
    });
    deNorte = () => ({ ...contexto, ahora: ahoraDeLaCorrida() });
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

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
  const error = <T, E>(r: Resultado<T, E>): E | null => (r.ok ? null : r.error);
  const contar = async (texto: string, parametros: unknown[]) =>
    Number((await dueno.query<{ n: string }>(texto, parametros)).rows[0]?.n);
  const crearTipo = (ctx: () => ReturnType<MundoDeReservas["ctx"]>, sucursalId: string) =>
    casos.crearTipoDeHabitacion(ctx(), {
      id: id(),
      sucursalId,
      nombre: nombreUnico("Tipo"),
      encuadre: "HOSPEDAJE",
      capacidad: DOBLE,
    });
  const crearHabitacion = (
    ctx: () => ReturnType<MundoDeReservas["ctx"]>,
    sucursalId: string,
    tipoId: string,
  ) =>
    casos.crearHabitacion(ctx(), {
      id: id(),
      sucursalId,
      nombre: nombreUnico("Hab"),
      tipoId,
    });

  it("en su sucursal opera: crea un tipo y una habitación, y los ve", async () => {
    const t = valor(await crearTipo(deNorte, norte)).tipo;
    const h = valor(await crearHabitacion(deNorte, norte, t.id)).habitacion;
    expect(
      valor(await consultas.listarTiposDeHabitacion(deNorte(), {})).some((x) => x.tipo.id === t.id),
    ).toBe(true);
    expect(
      valor(await consultas.listarHabitaciones(deNorte(), {})).some(
        (x) => x.habitacion.id === h.id,
      ),
    ).toBe(true);
  });

  it("no ve los tipos ni las habitaciones de la otra sucursal, ni pidiendo los inactivos y las dadas de baja", async () => {
    const t = valor(await crearTipo(m.ctx, m.sucursal)).tipo;
    const h = valor(await crearHabitacion(m.ctx, m.sucursal, t.id)).habitacion;
    const tipos = valor(
      await consultas.listarTiposDeHabitacion(deNorte(), { incluirInactivos: true }),
    );
    const habitaciones = valor(
      await consultas.listarHabitaciones(deNorte(), { incluirDadasDeBaja: true }),
    );
    expect(tipos.some((x) => x.tipo.id === t.id)).toBe(false);
    expect(habitaciones.some((x) => x.habitacion.id === h.id)).toBe(false);
    expect(tipos.every((x) => x.tipo.sucursalId === norte)).toBe(true);
    expect(habitaciones.every((x) => x.habitacion.sucursalId === norte)).toBe(true);
  });

  it("no crea tipos ni habitaciones en la otra sucursal (SUCURSAL_FUERA_DE_ALCANCE) y no queda nada escrito", async () => {
    const t = valor(await crearTipo(m.ctx, m.sucursal)).tipo;
    const antes = await contar(
      "select count(*) as n from recurso where empresa_id = $1 and sucursal_id = $2",
      [m.empresa, m.sucursal],
    );
    expect(error(await crearTipo(deNorte, m.sucursal))).toBe("SUCURSAL_FUERA_DE_ALCANCE");
    expect(error(await crearHabitacion(deNorte, m.sucursal, t.id))).toBe(
      "SUCURSAL_FUERA_DE_ALCANCE",
    );
    expect(
      await contar("select count(*) as n from recurso where empresa_id = $1 and sucursal_id = $2", [
        m.empresa,
        m.sucursal,
      ]),
    ).toBe(antes);
  });

  it("no cambia, desactiva ni reactiva un tipo de la otra sucursal (SUCURSAL_FUERA_DE_ALCANCE)", async () => {
    const t = valor(await crearTipo(m.ctx, m.sucursal)).tipo;
    expect(
      error(
        await casos.editarTipoDeHabitacion(deNorte(), {
          tipoId: t.id,
          versionEsperada: t.version,
          nombre: nombreUnico("Ajeno"),
          encuadre: "HOSPEDAJE",
        }),
      ),
    ).toBe("SUCURSAL_FUERA_DE_ALCANCE");
    for (const caso of [casos.desactivarTipoDeHabitacion, casos.reactivarTipoDeHabitacion]) {
      expect(error(await caso(deNorte(), { tipoId: t.id, versionEsperada: t.version }))).toBe(
        "SUCURSAL_FUERA_DE_ALCANCE",
      );
    }
    expect(
      await contar(
        "select count(*) as n from auditoria_empresa where empresa_id = $1 and entidad_id = $2 and accion <> 'TIPO_DE_HABITACION_CREADO'",
        [m.empresa, t.id],
      ),
    ).toBe(0);
  });

  it("no cambia, mueve de tipo, da de baja ni reactiva una habitación de la otra sucursal (SUCURSAL_FUERA_DE_ALCANCE)", async () => {
    const t = valor(await crearTipo(m.ctx, m.sucursal)).tipo;
    const h = valor(await crearHabitacion(m.ctx, m.sucursal, t.id)).habitacion;
    const otroTipo = valor(await crearTipo(m.ctx, m.sucursal)).tipo;
    expect(
      error(
        await casos.editarHabitacion(deNorte(), {
          habitacionId: h.id,
          versionEsperada: h.version,
          nombre: nombreUnico("Ajena"),
          horaEntrada: "14:00",
          horaSalida: "10:00",
        }),
      ),
    ).toBe("SUCURSAL_FUERA_DE_ALCANCE");
    expect(
      error(
        await casos.moverHabitacionDeTipo(deNorte(), {
          id: id(),
          habitacionId: h.id,
          tipoId: otroTipo.id,
          vigenteDesde: dia(2),
        }),
      ),
    ).toBe("SUCURSAL_FUERA_DE_ALCANCE");
    expect(
      error(
        await casos.darDeBajaHabitacion(deNorte(), {
          habitacionId: h.id,
          versionEsperada: h.version,
          desde: dia(3),
        }),
      ),
    ).toBe("SUCURSAL_FUERA_DE_ALCANCE");
    expect(
      error(
        await casos.reactivarHabitacion(deNorte(), {
          habitacionId: h.id,
          versionEsperada: h.version,
        }),
      ),
    ).toBe("SUCURSAL_FUERA_DE_ALCANCE");
    expect(
      await contar("select count(*) as n from categoria_del_recurso where recurso_id = $1", [h.id]),
    ).toBe(1);
  });

  it("no asigna a una habitación de su sucursal un tipo de la otra (TIPO_NO_ENCONTRADO), ni al crearla ni al moverla", async () => {
    const ajeno = valor(await crearTipo(m.ctx, m.sucursal)).tipo;
    expect(error(await crearHabitacion(deNorte, norte, ajeno.id))).toBe("TIPO_NO_ENCONTRADO");
    const propio = valor(await crearTipo(deNorte, norte)).tipo;
    const h = valor(await crearHabitacion(deNorte, norte, propio.id)).habitacion;
    expect(
      error(
        await casos.moverHabitacionDeTipo(deNorte(), {
          id: id(),
          habitacionId: h.id,
          tipoId: ajeno.id,
          vigenteDesde: dia(2),
        }),
      ),
    ).toBe("TIPO_NO_ENCONTRADO");
    expect(
      await contar("select count(*) as n from categoria_del_recurso where categoria_id = $1", [
        ajeno.id,
      ]),
    ).toBe(0);
  });

  it("FILTRO POR SUCURSAL: pedir la propia trae solo lo de ella; pedir la otra es SUCURSAL_FUERA_DE_ALCANCE y no trae nada", async () => {
    const propio = valor(await crearTipo(deNorte, norte)).tipo;
    valor(await crearHabitacion(deNorte, norte, propio.id));
    const tipos = valor(
      await consultas.listarTiposDeHabitacion(deNorte(), {
        sucursalId: norte,
        incluirInactivos: true,
      }),
    );
    const habitaciones = valor(
      await consultas.listarHabitaciones(deNorte(), {
        sucursalId: norte,
        incluirDadasDeBaja: true,
      }),
    );
    expect(tipos.some((x) => x.tipo.id === propio.id)).toBe(true);
    expect(tipos.every((x) => x.tipo.sucursalId === norte)).toBe(true);
    expect(habitaciones.length).toBeGreaterThan(0);
    expect(habitaciones.every((x) => x.habitacion.sucursalId === norte)).toBe(true);
    expect(
      error(await consultas.listarTiposDeHabitacion(deNorte(), { sucursalId: m.sucursal })),
    ).toBe("SUCURSAL_FUERA_DE_ALCANCE");
    expect(error(await consultas.listarHabitaciones(deNorte(), { sucursalId: m.sucursal }))).toBe(
      "SUCURSAL_FUERA_DE_ALCANCE",
    );
  });

  it("FILTRO POR SUCURSAL: quien opera en todas (el gerente) pide una y no ve las de la otra; una sucursal que no es un id es IDENTIFICADOR_INVALIDO", async () => {
    const deLaPrimera = valor(await crearTipo(m.ctx, m.sucursal)).tipo;
    const deNorteTipo = valor(await crearTipo(deNorte, norte)).tipo;
    const soloNorte = valor(
      await consultas.listarTiposDeHabitacion(m.ctx(), {
        sucursalId: norte,
        incluirInactivos: true,
      }),
    );
    expect(soloNorte.some((x) => x.tipo.id === deNorteTipo.id)).toBe(true);
    expect(soloNorte.some((x) => x.tipo.id === deLaPrimera.id)).toBe(false);
    const soloLaPrimera = valor(
      await consultas.listarHabitaciones(m.ctx(), {
        sucursalId: m.sucursal,
        incluirDadasDeBaja: true,
      }),
    );
    expect(soloLaPrimera.every((x) => x.habitacion.sucursalId === m.sucursal)).toBe(true);
    for (const malo of ["", "todas", "1"]) {
      expect(error(await consultas.listarTiposDeHabitacion(m.ctx(), { sucursalId: malo }))).toBe(
        "IDENTIFICADOR_INVALIDO",
      );
      expect(error(await consultas.listarHabitaciones(m.ctx(), { sucursalId: malo }))).toBe(
        "IDENTIFICADOR_INVALIDO",
      );
    }
  });
});
