import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { type Respuesta } from "../../src/capacidades/experiencia/respuesta";
import { bloquearLaHabitacion, levantarElBloqueo } from "../../src/composicion/bloqueos-web";
import { MAXIMO_DE_TIPOS, verElCalendario } from "../../src/composicion/calendario-web";
import {
  crearElTipo,
  crearLaHabitacion,
  type DependenciasDeReservasWeb,
} from "../../src/composicion/reservas-web";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import { diaDeLaSemana, sumarDias } from "../../src/primitivas/tiempo/dias";
import { fechaCivilDesdeTexto, type FechaCivil } from "../../src/primitivas/tiempo/fecha-civil";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { ahoraDeLaCorrida, hoyDeNegocio } from "./reloj-de-la-corrida";
import {
  armarCasosDeReservas,
  armarConsultasDeReservas,
  crearEntornoDeReservas,
  crearMundoDeReservas,
  type MundoDeReservas,
  REGLAS_CON_RESERVAS_EN_DESARROLLO,
} from "./reservas-apoyo";
import { personaConRolPropio } from "./roles-propios-apoyo";
import { nombreUnico } from "./unicos";

/**
 * El «Calendario» de Reservas de la web (`calendario-web.ts`, maqueta v8 del dueño; DEC-RES-041) contra una base real y los roles reales: una semana con fin de semana con una reserva de varias habitaciones,
 * una estadía que sigue después del domingo, un bloqueo y un tipo con su cupo; una estadía en curso y los cuadros de hoy (también cuando hoy no está a la vista); que no entra nada de otra empresa ni
 * de otra sucursal; que sin un permiso esa PARTE no sale (y sin el de ver habitaciones no sale nada); que lo que no ocupa (cancelada, bloqueo levantado) no se dibuja; el tope de tipos y que con el
 * módulo en desarrollo no sale ningún dato. Solo lee: no deja ninguna escritura ni auditoría.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 60_000 });

const GENERICO = "CATALOGO_ACCION_NO_PERMITIDA";
const DOBLE = {
  maximoAdultos: "2",
  maximoMenores: "1",
  plazas: "2",
  plazasEnCamaCompartida: "2",
  maximoCamasExtra: "1",
  maximoCunas: "1",
};

describe.skipIf(base === null)("calendario de la web", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeReservas>;
  let dueno: pg.Client;
  let d: DependenciasDeReservasWeb;
  let casos: ReturnType<typeof armarCasosDeReservas>;
  let a: MundoDeReservas;
  let norte: string;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeReservas(propia.base, 6);
    casos = armarCasosDeReservas(entorno);
    const consultas = armarConsultasDeReservas(entorno);
    d = {
      casosDeUso: () => casos,
      consultas: () => consultas,
      respuesta: { registrar: () => undefined },
    };
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    a = await crearMundoDeReservas(entornoBase, dueno);
    norte = (
      await dueno.query<{ id: string }>(
        "insert into sucursal (empresa_id, nombre) values ($1, 'Norte') returning id",
        [a.empresa],
      )
    ).rows[0]?.id as string;
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  const civil = (texto: string): FechaCivil => {
    const f = fechaCivilDesdeTexto(texto);
    if (!f.ok) throw new Error(texto);
    return f.valor;
  };
  const dia = (desplazamiento: number): string => {
    const r = sumarDias(civil(hoyDeNegocio()), desplazamiento);
    if (!r.ok) throw new Error(r.error);
    return r.valor;
  };
  /** El primer lunes a partir de hoy + `desde` días. */
  const lunes = (desde: number): string => {
    let n = desde;
    while (diaDeLaSemana(civil(dia(n))) !== 1) n += 1;
    return dia(n);
  };
  const mas = (fecha: string, dias: number): string => {
    const r = sumarDias(civil(fecha), dias);
    if (!r.ok) throw new Error(r.error);
    return r.valor;
  };
  const codigo = (r: Respuesta<unknown>) => (r.ok ? null : r.error.codigo);
  const dato = <T>(r: Respuesta<T>): T => {
    if (!r.ok) throw new Error(`se esperaba ok y fue ${r.error.codigo}`);
    return r.dato;
  };
  const valor = <T>(r: { ok: boolean; valor?: T; error?: unknown }): T => {
    if (!r.ok) throw new Error(`se esperaba ok y fue ${JSON.stringify(r.error)}`);
    return r.valor as T;
  };
  const contar = async (texto: string, parametros: unknown[]) =>
    Number((await dueno.query<{ n: string }>(texto, parametros)).rows[0]?.n);

  const tipo = async (mundo: MundoDeReservas, sucursal: string, nombre: string) =>
    dato(
      await crearElTipo(d, mundo.ctx(), sucursal, {
        claveDeCreacion: randomUUID(),
        nombre: nombreUnico(nombre),
        encuadre: "HOSPEDAJE",
        ...DOBLE,
      }),
    ).tipoId;
  const habitacionDe = async (
    mundo: MundoDeReservas,
    sucursal: string,
    tipoId: string,
    nombre: string,
  ) =>
    dato(
      await crearLaHabitacion(d, mundo.ctx(), sucursal, {
        claveDeCreacion: randomUUID(),
        nombre: nombreUnico(nombre),
        tipoId,
        horaEntrada: "14:00",
        horaSalida: "10:00",
      }),
    ).habitacionId;
  const estadia = async (
    mundo: MundoDeReservas,
    habitacionId: string,
    entrada: string,
    salida: string,
    parcial: Record<string, unknown> = {},
  ) =>
    valor(
      await casos.crearEstadia(mundo.ctx(), {
        id: randomUUID(),
        habitacionId,
        entrada,
        salida,
        titular: "Ana Pérez",
        adultos: 2,
        menores: 0,
        ...parcial,
      }),
    ).estadia;
  const ver = (
    mundo: MundoDeReservas,
    pedido: Record<string, unknown> = {},
    sucursal: string = mundo.sucursal,
    ctx: () => ContextoOperativo = mundo.ctx,
  ) => verElCalendario(d, ctx(), sucursal, pedido);

  /** Un mundo nuevo con dos tipos («Estándar» con tres habitaciones y «Adaptada» con una) y un armado con su cama que admiten las tres primeras. */
  async function hotel() {
    const mundo = await crearMundoDeReservas(entornoBase, dueno);
    const estandar = await tipo(mundo, mundo.sucursal, "Estandar");
    const adaptada = await tipo(mundo, mundo.sucursal, "Adaptada");
    const [h1, h2, h3] = [
      await habitacionDe(mundo, mundo.sucursal, estandar, "H"),
      await habitacionDe(mundo, mundo.sucursal, estandar, "H"),
      await habitacionDe(mundo, mundo.sucursal, estandar, "H"),
    ] as [string, string, string];
    const h4 = await habitacionDe(mundo, mundo.sucursal, adaptada, "A");
    const armado = valor(
      await casos.crearArmado(mundo.ctx(), {
        id: randomUUID(),
        nombre: "Doble matrimonial",
        plazas: 2,
      }),
    ).armado;
    const cama = valor(
      await casos.crearCama(mundo.ctx(), {
        id: randomUUID(),
        nombre: "Matrimonial",
        descripcion: "1 cama",
      }),
    ).cama;
    valor(
      await casos.definirCamasDelArmado(mundo.ctx(), { armadoId: armado.id, camaIds: [cama.id] }),
    );
    for (const h of [h1, h2, h3]) {
      valor(
        await casos.definirArmadosDeLaHabitacion(mundo.ctx(), {
          habitacionId: h,
          armadoIds: [armado.id],
        }),
      );
    }
    return { mundo, estandar, adaptada, h1, h2, h3, h4, armado, cama };
  }
  const nombreDe = async (id: string) =>
    (await dueno.query<{ nombre: string }>("select nombre from recurso where id = $1", [id]))
      .rows[0]?.nombre;

  it("SEMANA CON FIN DE SEMANA: un grupo de dos habitaciones, una estadía que sigue, un bloqueo y el cupo de cada tipo", async () => {
    const { mundo, estandar, adaptada, h1, h2, h3, h4, armado, cama } = await hotel();
    const lun = lunes(8);
    const reserva = valor(
      await casos.crearReserva(mundo.ctx(), {
        id: randomUUID(),
        habitaciones: [
          {
            id: randomUUID(),
            habitacionId: h1,
            entrada: mas(lun, 1),
            salida: mas(lun, 4),
            titular: "Coro Patagonia",
            adultos: 2,
            menores: 0,
          },
          {
            id: randomUUID(),
            habitacionId: h2,
            entrada: mas(lun, 1),
            salida: mas(lun, 4),
            titular: "Coro Patagonia",
            adultos: 2,
            menores: 0,
          },
        ],
      }),
    );
    const suelta = await estadia(mundo, h3, mas(lun, 4), mas(lun, 9), {
      titular: "Núñez, Rolando",
      armadoId: armado.id,
      camaId: cama.id,
    });
    const bloqueo = dato(
      await bloquearLaHabitacion(d, mundo.ctx(), mundo.sucursal, {
        claveDeCreacion: randomUUID(),
        habitacionId: h4,
        desde: mas(lun, 2),
        hasta: mas(lun, 4),
        motivo: "Pintura",
      }),
    );
    const escrituras = await contar(
      "select count(*) as n from auditoria_empresa where empresa_id = $1",
      [mundo.empresa],
    );

    const c = dato(await ver(mundo, { desde: mas(lun, 3) }));
    // Solo lee: no audita nada.
    expect(
      await contar("select count(*) as n from auditoria_empresa where empresa_id = $1", [
        mundo.empresa,
      ]),
    ).toBe(escrituras);

    expect(Object.keys(c).sort()).toEqual(
      [
        "anterior",
        "bloqueos",
        "deHoy",
        "desde",
        "estadias",
        "hasta",
        "hoy",
        "noches",
        "siguiente",
        "tipos",
        "totales",
        "vista",
      ].sort(),
    );
    expect(c).toMatchObject({
      vista: "semana",
      hoy: hoyDeNegocio(),
      desde: lun,
      hasta: mas(lun, 7),
      anterior: mas(lun, -7),
      siguiente: mas(lun, 7),
    });
    // Una semana de lunes a domingo: las dos últimas noches son sábado y domingo.
    expect(c.noches).toHaveLength(7);
    expect(c.noches.map((n) => diaDeLaSemana(civil(n)))).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(c.tipos.map((t) => t.id).sort()).toEqual([adaptada, estandar].sort());
    const delEstandar = c.tipos.find((t) => t.id === estandar);
    const delAdaptada = c.tipos.find((t) => t.id === adaptada);
    // Estándar: lunes libre; martes a jueves, h1 y h2 reservadas; de viernes a domingo, h3.
    expect(delEstandar?.cupos.map((q) => [q.habitaciones, q.ocupadas, q.libres])).toEqual([
      [3, 0, 3],
      [3, 2, 1],
      [3, 2, 1],
      [3, 2, 1],
      [3, 1, 2],
      [3, 1, 2],
      [3, 1, 2],
    ]);
    // Adaptada: la única habitación bloqueada miércoles y jueves (no habilitada).
    expect(
      delAdaptada?.cupos.map((q) => [q.habitaciones, q.bloqueadas, q.habilitadas, q.libres]),
    ).toEqual([
      [1, 0, 1, 1],
      [1, 0, 1, 1],
      [1, 1, 0, 0],
      [1, 1, 0, 0],
      [1, 0, 1, 1],
      [1, 0, 1, 1],
      [1, 0, 1, 1],
    ]);
    // Todo el hotel, noche por noche: las cuatro habitaciones, con la ocupación sobre las habilitadas.
    expect(
      c.totales.map((q) => [q.habitaciones, q.habilitadas, q.ocupadas, q.ocupacionPorcentaje]),
    ).toEqual([
      [4, 4, 0, 0],
      [4, 4, 2, 50],
      [4, 3, 2, 67],
      [4, 3, 2, 67],
      [4, 4, 1, 25],
      [4, 4, 1, 25],
      [4, 4, 1, 25],
    ]);
    // Las habitaciones de cada tipo, con los armados que admiten.
    expect(delEstandar?.habitaciones.map((h) => h.id).sort()).toEqual([h1, h2, h3].sort());
    expect(delEstandar?.habitaciones.every((h) => h.armados?.join() === "Doble matrimonial")).toBe(
      true,
    );
    expect(delAdaptada?.habitaciones).toEqual([
      { id: h4, nombre: (await nombreDe(h4)) ?? "", armados: [] },
    ]);
    // Las estadías: lista blanca; las dos de la reserva comparten su id; la suelta sigue después del domingo.
    expect(c.estadias).toHaveLength(3);
    expect(Object.keys(c.estadias?.[0] ?? {}).sort()).toEqual(
      [
        "armado",
        "cama",
        "entrada",
        "estado",
        "habitacionId",
        "huesped",
        "id",
        "noches",
        "reservaId",
        "salida",
      ].sort(),
    );
    const grupo = c.estadias?.filter((e) => e.reservaId === reserva.reserva.id) ?? [];
    expect(grupo.map((e) => e.habitacionId).sort()).toEqual([h1, h2].sort());
    expect(
      grupo.every(
        (e) => e.huesped === "Coro Patagonia" && e.estado === "CONFIRMADA" && e.noches === 3,
      ),
    ).toBe(true);
    expect(c.estadias?.find((e) => e.id === suelta.id)).toEqual({
      id: suelta.id,
      reservaId: null,
      habitacionId: h3,
      huesped: "Núñez, Rolando",
      estado: "CONFIRMADA",
      entrada: mas(lun, 4),
      salida: mas(lun, 9),
      noches: 5,
      armado: "Doble matrimonial",
      cama: "Matrimonial",
    });
    expect(c.bloqueos).toEqual([
      {
        id: bloqueo.bloqueoId,
        habitacionId: h4,
        desde: mas(lun, 2),
        hasta: mas(lun, 4),
        horaDesde: null,
        horaHasta: null,
        sinFin: false,
        motivo: "Pintura",
      },
    ]);
    // Hoy no está a la vista: los cuadros salen igual de una lectura aparte (sin nada hoy).
    expect(c.deHoy).toMatchObject({ llegadas: 0, salidas: 0, enLaCasa: 0 });
    expect(c.deHoy.totales).toMatchObject({
      habitaciones: 4,
      ocupadas: 0,
      libres: 4,
      ocupacionPorcentaje: 0,
    });
  });

  it("EN CURSO: una estadía en la casa, una que llega y una que se va hoy; los cuadros valen con hoy a la vista y sin ella", async () => {
    const { mundo, h1, h2, h3 } = await hotel();
    // Las habitaciones se ofrecen desde hoy: lo que «se va hoy» y «llega hoy» se ve desde dentro de dos días.
    const enCasa = await estadia(mundo, h1, dia(0), dia(5), { titular: "En la casa" });
    valor(await casos.registrarEntrada(mundo.ctx(), { estadiaId: enCasa.id }));
    await estadia(mundo, h2, dia(2), dia(4), { titular: "Llega hoy" });
    await estadia(mundo, h3, dia(0), dia(2), { titular: "Sale hoy" });
    const dentroDeDos = () => mundo.ctx(new Date(ahoraDeLaCorrida().getTime() + 2 * 86_400_000));

    const c = dato(await ver(mundo, {}, mundo.sucursal, dentroDeDos));
    expect(c.hoy).toBe(dia(2));
    expect(c.noches).toContain(dia(2));
    expect(c.estadias?.map((e) => [e.huesped, e.estado]).sort()).toEqual(
      [
        ["En la casa", "EN_CASA"],
        ["Llega hoy", "CONFIRMADA"],
        ["Sale hoy", "CONFIRMADA"],
      ].sort(),
    );
    expect(c.deHoy).toMatchObject({ llegadas: 1, salidas: 1, enLaCasa: 1 });
    // Hoy a la vista: el cupo de hoy es el de la columna de hoy.
    expect(c.deHoy.totales).toEqual(c.totales[c.noches.indexOf(dia(2))]);
    expect(c.deHoy.totales).toMatchObject({ ocupadas: 2, libres: 2 });
    // Con otra semana a la vista, los cuadros siguen siendo los de hoy.
    const otra = dato(await ver(mundo, { desde: mas(dia(2), 21) }, mundo.sucursal, dentroDeDos));
    expect(otra.estadias).toEqual([]);
    expect(otra.deHoy).toMatchObject({ llegadas: 1, salidas: 1, enLaCasa: 1 });
    expect(otra.deHoy.totales).toMatchObject({ ocupadas: 2, libres: 2 });
    // Y en el lunes siguiente, cuando la estadía de la casa cruza a la semana de mañana, también.
    expect(c.estadias?.find((e) => e.huesped === "En la casa")?.noches).toBe(5);
  });

  it("MES: de 28 a 31 noches y sin pedido válido, la semana de hoy", async () => {
    const { mundo, h1 } = await hotel();
    await estadia(mundo, h1, dia(0), dia(2));
    const mes = dato(await ver(mundo, { vista: "mes" }));
    expect(mes.vista).toBe("mes");
    expect(mes.noches.length).toBeGreaterThanOrEqual(28);
    expect(mes.noches.length).toBeLessThanOrEqual(31);
    expect(mes.desde.endsWith("-01")).toBe(true);
    expect(mes.estadias).toHaveLength(1);
    for (const raro of [
      { vista: "año", desde: "ayer" },
      { vista: ["mes"], desde: 5 },
      { desde: "2026-02-30" },
    ]) {
      const c = dato(await ver(mundo, raro));
      expect(c.vista).toBe("semana");
      expect(c.noches).toHaveLength(7);
      expect(c.noches).toContain(hoyDeNegocio());
    }
  });

  it("LO QUE NO OCUPA no se dibuja: una estadía cancelada y un bloqueo levantado desde hoy", async () => {
    const { mundo, h1, h4 } = await hotel();
    // Todo cae dentro del mes siguiente y se mira ESE mes: con días contados desde hoy, a fin de mes la vigente quedaba afuera de la vista.
    const mesQueViene = `${mas(`${hoyDeNegocio().slice(0, 7)}-01`, 31).slice(0, 7)}-01`;
    const noche = (n: number) => mas(mesQueViene, n);
    const e = await estadia(mundo, h1, noche(1), noche(3), { titular: "Cancelada" });
    await estadia(mundo, h1, noche(4), noche(5), { titular: "Vigente" });
    valor(
      await casos.cancelarEstadia(mundo.ctx(), { estadiaId: e.id, motivo: "Lo pidió el huésped" }),
    );
    const bloqueo = dato(
      await bloquearLaHabitacion(d, mundo.ctx(), mundo.sucursal, {
        claveDeCreacion: randomUUID(),
        habitacionId: h4,
        desde: noche(1),
        hasta: noche(5),
        motivo: "Obra",
      }),
    );
    dato(await levantarElBloqueo(d, mundo.ctx(), mundo.sucursal, { bloqueoId: bloqueo.bloqueoId }));
    const c = dato(await ver(mundo, { vista: "mes", desde: mesQueViene }));
    expect(c.estadias?.map((x) => x.huesped)).toEqual(["Vigente"]);
    // El bloqueo levantado desde hoy (todavía no había empezado) ya no bloquea ninguna noche que falte: no queda nada que dibujar.
    expect(c.bloqueos).toEqual([]);
  });

  it("CON HORA Y SIN FIN: viajan sus horas y su marca; uno de horas sin noches se entrega; levantado, sin horas ni «sin fin»", async () => {
    const { mundo, h1, h2, h3, h4 } = await hotel();
    const mesQueViene = `${mas(`${hoyDeNegocio().slice(0, 7)}-01`, 31).slice(0, 7)}-01`;
    const noche = (n: number) => mas(mesQueViene, n);
    const bloquear = async (habitacionId: string, pedido: Record<string, unknown>) =>
      dato(
        await bloquearLaHabitacion(d, mundo.ctx(), mundo.sucursal, {
          claveDeCreacion: randomUUID(),
          habitacionId,
          desde: noche(1),
          motivo: "Limpieza",
          ...pedido,
        }),
      ).bloqueoId;
    const horas = { horaDesde: "10:00", horaHasta: "16:00" };
    const delDia = await bloquear(h1, { hasta: noche(1), ...horas });
    const abierto = await bloquear(h2, { sinFin: true });
    const levantadoDelDia = await bloquear(h3, { hasta: noche(1), ...horas });
    const abiertoLevantado = await bloquear(h4, { sinFin: true });
    for (const bloqueoId of [levantadoDelDia, abiertoLevantado]) {
      dato(await levantarElBloqueo(d, mundo.ctx(), mundo.sucursal, { bloqueoId }));
    }

    const c = dato(await ver(mundo, { vista: "mes", desde: mesQueViene }));
    // Los levantados antes de empezar no bloquean nada: no se entregan.
    expect(c.bloqueos?.map((b) => b.id).sort()).toEqual([delDia, abierto].sort());
    expect(c.bloqueos?.find((b) => b.id === delDia)).toMatchObject({
      desde: noche(1),
      hasta: noche(1),
      horaDesde: "10:00",
      horaHasta: "16:00",
      sinFin: false,
    });
    expect(c.bloqueos?.find((b) => b.id === abierto)).toMatchObject({
      desde: noche(1),
      horaDesde: null,
      horaHasta: null,
      sinFin: true,
    });
  });

  it("AISLAMIENTO: nada de otra empresa ni de otra sucursal; la sucursal la fija el servidor", async () => {
    const t = await tipo(a, a.sucursal, "Propio");
    const h = await habitacionDe(a, a.sucursal, t, "H");
    await estadia(a, h, dia(0), dia(2), { titular: "Del hotel" });
    const ajena = await hotel();
    await estadia(ajena.mundo, ajena.h1, dia(0), dia(2), { titular: "De otra empresa" });
    const tipoNorte = await tipo(a, norte, "Norte");
    const habNorte = await habitacionDe(a, norte, tipoNorte, "N");
    await estadia(a, habNorte, dia(0), dia(2), { titular: "Del norte" });

    const propia = dato(await ver(a));
    expect(propia.estadias?.map((e) => e.huesped)).toEqual(["Del hotel"]);
    expect(propia.tipos.flatMap((x) => x.habitaciones.map((y) => y.id))).toEqual([h]);
    expect(JSON.stringify(propia)).not.toContain("De otra empresa");
    expect(JSON.stringify(propia)).not.toContain("Del norte");

    // La sucursal norte se mira solo desde su sucursal (el gerente opera en todas las de su empresa).
    const delNorte = dato(await ver(a, {}, norte));
    expect(delNorte.estadias?.map((e) => e.huesped)).toEqual(["Del norte"]);
    expect(delNorte.tipos.flatMap((x) => x.habitaciones.map((y) => y.id))).toEqual([habNorte]);
    // «Ninguna» no es «todas» y una sucursal que no existe no devuelve nada.
    // Una sucursal de otra empresa sale vacía (o cerrada): nunca con lo suyo.
    const deOtra = await ver(a, {}, ajena.mundo.sucursal);
    if (deOtra.ok) {
      expect(deOtra.dato.tipos).toEqual([]);
      expect(deOtra.dato.estadias).toEqual([]);
      expect(JSON.stringify(deOtra.dato)).not.toContain("De otra empresa");
    }
    expect(codigo(await ver(a, {}, ""))).toBe(GENERICO);
    const inexistente = await ver(a, {}, randomUUID());
    if (inexistente.ok) expect(inexistente.dato.tipos).toEqual([]);
    // El pedido no puede traer la empresa ni la sucursal: lo que no se lee, no se usa.
    const pedido = {
      sucursalId: ajena.mundo.sucursal,
      empresaId: ajena.mundo.empresa,
      vista: "semana",
    };
    expect(dato(await ver(a, pedido)).estadias?.map((e) => e.huesped)).toEqual(["Del hotel"]);
  });

  it("CIERRA POR PARTES: cada parte exige su permiso y, sin él, no sale; sin ver habitaciones no sale nada", async () => {
    const { mundo, h1, h4 } = await hotel();
    await estadia(mundo, h1, dia(0), dia(2));
    dato(
      await bloquearLaHabitacion(d, mundo.ctx(), mundo.sucursal, {
        claveDeCreacion: randomUUID(),
        habitacionId: h4,
        // Desde hoy: así cae dentro de la semana que se ve cualquier día de la semana (desde mañana, un domingo, ya sería la semana siguiente).
        desde: dia(0),
        hasta: dia(2),
        motivo: "Pintura",
      }),
    );
    const con = (acciones: string[]) =>
      personaConRolPropio(dueno, {
        empresa: mundo.empresa,
        sucursal: mundo.sucursal,
        acciones,
        ahora: ahoraDeLaCorrida(),
      });
    const como = async (acciones: string[]) => {
      const ctx = await con(acciones);
      return ver(mundo, {}, mundo.sucursal, () => ctx);
    };
    // Solo ver habitaciones: el cupo y las habitaciones, sin estadías, bloqueos ni armados.
    const base = dato(await como(["habitaciones.ver"]));
    expect(base.tipos).toHaveLength(2);
    expect(base.estadias).toBeNull();
    expect(base.bloqueos).toBeNull();
    expect(base.deHoy).toMatchObject({ llegadas: null, salidas: null, enLaCasa: null });
    expect(base.tipos.flatMap((t) => t.habitaciones).every((h) => h.armados === null)).toBe(true);
    // Con estadías, solo ellas (sin los nombres del armado ni de la cama, que son de otros permisos).
    const conEstadias = dato(await como(["habitaciones.ver", "estadias.ver"]));
    expect(conEstadias.estadias).toHaveLength(1);
    expect(conEstadias.estadias?.[0]).toMatchObject({ armado: null, cama: null });
    expect(conEstadias.bloqueos).toBeNull();
    expect(conEstadias.deHoy.llegadas).toBe(1);
    // Con bloqueos, solo ellos.
    const conBloqueos = dato(await como(["habitaciones.ver", "bloqueos.ver"]));
    expect(conBloqueos.bloqueos).toHaveLength(1);
    expect(conBloqueos.estadias).toBeNull();
    // Con armados, las habitaciones nombran los suyos.
    const conArmados = dato(await como(["habitaciones.ver", "armados.ver"]));
    expect(
      conArmados.tipos
        .flatMap((t) => t.habitaciones)
        .some((h) => h.armados?.join() === "Doble matrimonial"),
    ).toBe(true);
    // Sin ver habitaciones no hay calendario, por mucho que se vean las demás partes.
    const sinBase = await como(["estadias.ver", "bloqueos.ver", "armados.ver", "camas.ver"]);
    expect(sinBase.ok).toBe(false);
    expect(Object.keys(sinBase)).toEqual(["ok", "error"]);
  });

  it("TOPE: más tipos de los que se dibujan salen con el genérico, nunca una grilla recortada", async () => {
    const mundo = await crearMundoDeReservas(entornoBase, dueno);
    for (let i = 0; i < MAXIMO_DE_TIPOS + 1; i += 1) {
      await habitacionDe(
        mundo,
        mundo.sucursal,
        await tipo(mundo, mundo.sucursal, `T${String(i)}`),
        "H",
      );
    }
    expect(codigo(await ver(mundo))).toBe(GENERICO);
  });

  it("MÓDULO EN DESARROLLO: no sale ningún dato", async () => {
    const consultas = armarConsultasDeReservas(entorno, REGLAS_CON_RESERVAS_EN_DESARROLLO);
    const cerrado: DependenciasDeReservasWeb = {
      casosDeUso: () => casos,
      consultas: () => consultas,
      respuesta: d.respuesta,
    };
    const r = await verElCalendario(cerrado, a.ctx(), a.sucursal, {});
    expect(r.ok).toBe(false);
    expect(Object.keys(r)).toEqual(["ok", "error"]);
  });

  it("SIN MÓDULO: una empresa sin `reservas` en su plan no ve nada", async () => {
    const sinModulo = await crearMundoDeReservas(entornoBase, dueno, { plan: [], activados: [] });
    expect((await ver(sinModulo)).ok).toBe(false);
  });
});
