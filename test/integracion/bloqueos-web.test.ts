import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { errorDeCodigo, type Respuesta } from "../../src/capacidades/experiencia/respuesta";
import {
  bloquearLaHabitacion,
  cambiarDeHabitacion,
  levantarElBloqueo,
  verLosBloqueos,
} from "../../src/composicion/bloqueos-web";
import {
  reservasDelPedido,
  type PedidoEnLaVentana,
} from "../../apps/web/ui/plantillas/reservas/modelo-de-bloqueos";
import {
  crearElTipo,
  crearLaHabitacion,
  type DependenciasDeReservasWeb,
} from "../../src/composicion/reservas-web";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import { sumarDiasCiviles } from "../../src/primitivas/tiempo/fecha-civil";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { ahoraDeLaCorrida, hoyDeNegocio } from "./reloj-de-la-corrida";
import {
  armarCasosDeReservas,
  armarConsultasDeReservas,
  crearEntornoDeReservas,
  crearMundoDeReservas,
  sumarPersonaDeReservas,
  type MundoDeReservas,
  REGLAS_CON_RESERVAS_EN_DESARROLLO,
} from "./reservas-apoyo";
import { personaConRolPropio } from "./roles-propios-apoyo";
import { nombreUnico } from "./unicos";

/**
 * La pantalla «Bloqueos» de la web (`bloqueos-web.ts`, maqueta v6/v7 del dueño; DEC-RES-032) contra una base real y los roles reales: lo que la pantalla recibe (lista blanca), que
 * bloquear dos veces es un solo bloqueo y una sola auditoría, el texto propio de «habitación ocupada», que la sucursal la fija el servidor (vacía cierra; lo de otra sucursal o de otra
 * empresa no existe), que levantar dos veces no escribe de nuevo, que el operador bloquea pero no levanta y que con el módulo en desarrollo no sale ningún dato.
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

describe.skipIf(base === null)("bloqueos de la web", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeReservas>;
  let casosCompletos: ReturnType<typeof armarCasosDeReservas>;
  let dueno: pg.Client;
  let d: DependenciasDeReservasWeb;
  let a: MundoDeReservas;
  let b: MundoDeReservas;
  let norte: string;
  let operador: () => ContextoOperativo;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeReservas(propia.base, 6);
    const casos = armarCasosDeReservas(entorno);
    casosCompletos = casos;
    const consultas = armarConsultasDeReservas(entorno);
    d = {
      casosDeUso: () => casos,
      consultas: () => consultas,
      respuesta: { registrar: () => undefined },
    };
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    a = await crearMundoDeReservas(entornoBase, dueno);
    b = await crearMundoDeReservas(entornoBase, dueno);
    norte = (
      await dueno.query<{ id: string }>(
        "insert into sucursal (empresa_id, nombre) values ($1, 'Norte') returning id",
        [a.empresa],
      )
    ).rows[0]?.id as string;
    const deOperador = await sumarPersonaDeReservas(dueno, a, "OPERADOR");
    operador = () => deOperador();
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  const dia = (desplazamiento: number): string => {
    const r = sumarDiasCiviles(hoyDeNegocio(), desplazamiento);
    if (!r.ok) throw new Error(r.error);
    return r.valor;
  };
  const codigo = (r: Respuesta<unknown>) => (r.ok ? null : r.error.codigo);
  const dato = <T>(r: Respuesta<T>): T => {
    if (!r.ok) throw new Error(`se esperaba ok y fue ${r.error.codigo}`);
    return r.dato;
  };
  const contar = async (texto: string, parametros: unknown[]) =>
    Number((await dueno.query<{ n: string }>(texto, parametros)).rows[0]?.n);
  const auditadas = (entidad: string, accion: string) =>
    contar("select count(*) as n from auditoria_empresa where entidad_id = $1 and accion = $2", [
      entidad,
      accion,
    ]);
  const habitacion = async (
    mundo: MundoDeReservas = a,
    sucursal: string = mundo.sucursal,
  ): Promise<string> => {
    const tipoId = dato(
      await crearElTipo(d, mundo.ctx(), sucursal, {
        claveDeCreacion: randomUUID(),
        nombre: nombreUnico("Tipo"),
        encuadre: "HOSPEDAJE",
        ...DOBLE,
      }),
    ).tipoId;
    return dato(
      await crearLaHabitacion(d, mundo.ctx(), sucursal, {
        claveDeCreacion: randomUUID(),
        nombre: nombreUnico("Hab"),
        tipoId,
        horaEntrada: "14:00",
        horaSalida: "10:00",
      }),
    ).habitacionId;
  };
  const bloquear = (
    habitacionId: string,
    parcial: Record<string, unknown> = {},
    ctx: () => ContextoOperativo = a.ctx,
    sucursal: string = a.sucursal,
  ) =>
    bloquearLaHabitacion(d, ctx(), sucursal, {
      claveDeCreacion: randomUUID(),
      habitacionId,
      desde: dia(5),
      hasta: dia(8),
      motivo: "Pintura",
      ...parcial,
    });

  it("BLOQUEAR con una reserva: sin aceptarlo es «ocupada»; con «Bloquear igual» entra y la reserva queda «Para resolver»", async () => {
    const mundo = await crearMundoDeReservas(entornoBase, dueno);
    const hab = await habitacion(mundo);
    const estadia = await casosCompletos.crearEstadia(mundo.ctx(), {
      id: randomUUID(),
      habitacionId: hab,
      entrada: dia(5),
      salida: dia(8),
      titular: "Ana Paz",
      adultos: 1,
      menores: 0,
    });
    expect(estadia.ok).toBe(true);
    const sin = await bloquear(hab, { reservasAceptadas: "" }, mundo.ctx, mundo.sucursal);
    expect(sin.ok ? null : sin.error.codigo).toBe("RESERVAS_HABITACION_OCUPADA");
    const antes = dato(await verLosBloqueos(d, mundo.ctx(), mundo.sucursal));
    const estadiaId = estadia.ok ? estadia.valor.estadia.id : "";
    expect(antes.reservas).toEqual([
      {
        id: estadiaId,
        habitacionId: hab,
        titular: "Ana Paz",
        desde: dia(5),
        hasta: dia(8),
        presente: { desde: `${dia(5)}T14:00`, hasta: `${dia(8)}T10:00` },
      },
    ]);
    expect(antes.paraResolver).toEqual([]);
    dato(await bloquear(hab, { reservasAceptadas: estadiaId }, mundo.ctx, mundo.sucursal));
    const despues = dato(await verLosBloqueos(d, mundo.ctx(), mundo.sucursal));
    expect(despues.paraResolver).toMatchObject([
      { titular: "Ana Paz", desde: dia(5), hasta: dia(8) },
    ]);
    // «Cambiar habitación»: solo a una libre del mismo tipo; la reserva sale de «Para resolver» y el doble toque no repite.
    const otra = await habitacion(mundo);
    const cambio = despues.paraResolver[0]?.cambio;
    expect(cambio?.libres.map((h) => h.id)).not.toContain(hab);
    const cambiar = (habitacionId: string) =>
      cambiarDeHabitacion(d, mundo.ctx(), mundo.sucursal, {
        estadiaId,
        versionEsperada: cambio?.versionEsperada,
        habitacionId,
      });
    // La otra habitación es de otro tipo: no.
    expect(codigo(await cambiar(otra))).toBe(GENERICO);
    const { rows } = await dueno.query<{ categoria_id: string }>(
      "select categoria_id from categoria_del_recurso where recurso_id = $1",
      [hab],
    );
    const igual = dato(
      await crearLaHabitacion(d, mundo.ctx(), mundo.sucursal, {
        claveDeCreacion: randomUUID(),
        nombre: nombreUnico("Hab"),
        tipoId: rows[0]?.categoria_id,
        horaEntrada: "14:00",
        horaSalida: "10:00",
      }),
    ).habitacionId;
    const conLibre = dato(await verLosBloqueos(d, mundo.ctx(), mundo.sucursal));
    expect(conLibre.paraResolver[0]?.cambio?.libres.map((h) => h.id)).toEqual([igual]);
    const [uno, dos] = await Promise.all([cambiar(igual), cambiar(igual)]);
    expect([dato(uno).yaEstaba, dato(dos).yaEstaba].sort()).toEqual([false, true]);
    expect(dato(await verLosBloqueos(d, mundo.ctx(), mundo.sucursal)).paraResolver).toEqual([]);
  });

  it("POR HORAS: lo que la ventana lista como afectado es lo que el servidor exige aceptar (las dos reglas no se separan)", async () => {
    const mundo = await crearMundoDeReservas(entornoBase, dueno);
    const hab = await habitacion(mundo);
    const estadia = await casosCompletos.crearEstadia(mundo.ctx(), {
      id: randomUUID(),
      habitacionId: hab,
      entrada: dia(5),
      salida: dia(8),
      titular: "Ana Paz",
      adultos: 2,
      menores: 0,
    });
    expect(estadia.ok).toBe(true);
    const lista = dato(await verLosBloqueos(d, mundo.ctx(), mundo.sucursal));
    const probar = async (pedido: PedidoEnLaVentana) => {
      const { conNoches, soloEnHoras } = reservasDelPedido(
        lista.reservas.map((r) => ({ ...r, linea: r.titular })),
        hab,
        pedido,
      );
      const ids = [...conNoches, ...soloEnHoras].map((r) => r.id);
      const crudo = {
        desde: pedido.desde,
        hasta: pedido.sinFin ? "" : pedido.hasta,
        horaDesde: pedido.horaDesde,
        horaHasta: pedido.sinFin ? "" : pedido.horaHasta,
        sinFin: pedido.sinFin,
      };
      // Con una lista vacía, el servidor tiene que dejar bloquear; con alguna, exigirla.
      if (ids.length > 0) {
        const sin = await bloquear(
          hab,
          { ...crudo, reservasAceptadas: "" },
          mundo.ctx,
          mundo.sucursal,
        );
        expect(codigo(sin), JSON.stringify(pedido)).toBe("RESERVAS_HABITACION_OCUPADA");
      }
      const con = dato(
        await bloquear(
          hab,
          { ...crudo, reservasAceptadas: ids.join(",") },
          mundo.ctx,
          mundo.sucursal,
        ),
      );
      dato(await levantarElBloqueo(d, mundo.ctx(), mundo.sucursal, con));
      return ids.length;
    };
    const horas = (desde: string, horaDesde: string, hasta: string, horaHasta: string) => ({
      desde,
      horaDesde,
      hasta,
      horaHasta,
      sinFin: false,
    });
    // Antes de que llegue, justo al llegar, el día que se va antes y después de la salida.
    expect(await probar(horas(dia(5), "08:00", dia(5), "14:00"))).toBe(0);
    expect(await probar(horas(dia(5), "13:00", dia(5), "14:01"))).toBe(1);
    expect(await probar(horas(dia(8), "09:00", dia(8), "11:00"))).toBe(1);
    expect(await probar(horas(dia(8), "10:00", dia(8), "11:00"))).toBe(0);
    expect(
      await probar({ desde: dia(8), hasta: "", horaDesde: "09:00", horaHasta: "", sinFin: true }),
    ).toBe(1);
  });

  it("lo que quedó en el pasado lo dice el servidor, por horas y por noches", async () => {
    const mundo = await crearMundoDeReservas(entornoBase, dueno);
    const hab = await habitacion(mundo);
    const porHoras = await bloquear(
      hab,
      { desde: dia(-1), hasta: dia(-1), horaDesde: "08:00", horaHasta: "09:00" },
      mundo.ctx,
      mundo.sucursal,
    );
    expect(codigo(porHoras)).toBe("RESERVAS_BLOQUEO_HORARIO_TERMINADO");
    const porNoches = await bloquear(
      hab,
      { desde: dia(-3), hasta: dia(-1), horaDesde: "", horaHasta: "" },
      mundo.ctx,
      mundo.sucursal,
    );
    expect(codigo(porNoches)).toBe("RESERVAS_BLOQUEO_HORARIO_TERMINADO");
  });

  it("TERMINADOS: figuran 24 horas sin confundirse con el renovado, levantar uno lo dice y uno levantado antes no es «terminado»", async () => {
    const mundo = await crearMundoDeReservas(entornoBase, dueno);
    const hab = await habitacion(mundo);
    const horas = async (horaDesde: string, horaHasta: string) =>
      dato(
        await bloquear(
          hab,
          { desde: dia(1), hasta: dia(1), horaDesde, horaHasta },
          mundo.ctx,
          mundo.sucursal,
        ),
      ).bloqueoId;
    const primero = await horas("10:00", "16:00");
    const renovado = await horas("16:00", "18:00");
    const levantado = await horas("20:00", "22:00");
    dato(await levantarElBloqueo(d, mundo.ctx(), mundo.sucursal, { bloqueoId: levantado }));
    /** El contexto de una hora de Argentina del día del bloqueo. */
    const a_las =
      (hora: string, masHoras = 0) =>
      () => ({
        ...mundo.ctx(),
        ahora: new Date(Date.parse(`${dia(1)}T${hora}:00-03:00`) + masHoras * 3_600_000),
      });
    const estados = async (ctx: () => ContextoOperativo) =>
      new Map(
        dato(await verLosBloqueos(d, ctx(), mundo.sucursal)).bloqueos.map((b) => [b.id, b.estado]),
      );
    const justo = await estados(a_las("16:00"));
    expect([justo.get(primero), justo.get(renovado), justo.get(levantado)]).toEqual([
      "TERMINADO",
      "VIGENTE",
      "LEVANTADO",
    ]);
    expect((await estados(a_las("16:00", 23))).get(primero)).toBe("TERMINADO");
    expect((await estados(a_las("16:00", 25))).get(primero)).toBeUndefined();
    const intento = () =>
      levantarElBloqueo(d, a_las("16:30")(), mundo.sucursal, { bloqueoId: primero });
    const [uno, dos] = await Promise.all([intento(), intento()]);
    expect([codigo(uno), codigo(dos)]).toEqual([
      "RESERVAS_BLOQUEO_TERMINADO",
      "RESERVAS_BLOQUEO_TERMINADO",
    ]);
    expect(await auditadas(primero, "BLOQUEO_LEVANTADO")).toBe(0);
    // Otra sucursal u otra empresa siguen sin verlo.
    expect(codigo(await levantarElBloqueo(d, a.ctx(), a.sucursal, { bloqueoId: primero }))).toBe(
      GENERICO,
    );
  });

  it("LISTA: solo lo declarado, con el día de negocio, los bloqueos con su habitación y las habitaciones que se ofrecen", async () => {
    const mundo = await crearMundoDeReservas(entornoBase, dueno);
    const hab = await habitacion(mundo);
    const { bloqueoId } = dato(await bloquear(hab, {}, mundo.ctx, mundo.sucursal));
    const lista = dato(await verLosBloqueos(d, mundo.ctx(), mundo.sucursal));
    expect(Object.keys(lista).sort()).toEqual([
      "ahora",
      "ayer",
      "bloqueos",
      "habitaciones",
      "hoy",
      "paraResolver",
      "reservas",
    ]);
    expect(lista.hoy).toBe(hoyDeNegocio());
    expect(lista.habitaciones.map((h) => Object.keys(h).sort())).toEqual([["id", "nombre"]]);
    const fila = lista.bloqueos.find((x) => x.id === bloqueoId);
    expect(Object.keys(fila ?? {}).sort()).toEqual(
      [
        "desde",
        "estado",
        "habitacion",
        "habitacionId",
        "hasta",
        "id",
        "levantadoDesde",
        "motivo",
        "noches",
        "horaDesde",
        "horaHasta",
        "sinFin",
      ].sort(),
    );
    expect(fila).toMatchObject({
      habitacionId: hab,
      desde: dia(5),
      hasta: dia(8),
      noches: 3,
      horaDesde: null,
      horaHasta: null,
      sinFin: false,
      motivo: "Pintura",
      estado: "VIGENTE",
      levantadoDesde: null,
    });
  });

  it("BLOQUEAR: guardar dos veces con la misma clave es un solo bloqueo y una sola auditoría", async () => {
    const hab = await habitacion();
    const pedido = { claveDeCreacion: randomUUID(), desde: dia(10), hasta: dia(12) };
    const primero = dato(await bloquear(hab, pedido));
    const segundo = dato(await bloquear(hab, pedido));
    expect(primero.yaExistia).toBe(false);
    expect(segundo).toEqual({ bloqueoId: pedido.claveDeCreacion, yaExistia: true });
    expect(
      await contar("select count(*) as n from bloqueo where id = $1", [pedido.claveDeCreacion]),
    ).toBe(1);
    expect(await auditadas(pedido.claveDeCreacion, "BLOQUEO_CREADO")).toBe(1);
    // La misma clave con otro contenido no es una repetición: sale el genérico y no escribe.
    expect(codigo(await bloquear(hab, { ...pedido, motivo: "Otro" }))).toBe(GENERICO);
  });

  it("BLOQUEAR: una habitación ocupada esas noches sale con su texto propio y no queda nada", async () => {
    const hab = await habitacion();
    dato(await bloquear(hab, { desde: dia(5), hasta: dia(8) }));
    const clave = randomUUID();
    const r = await bloquear(hab, { claveDeCreacion: clave, desde: dia(7), hasta: dia(9) });
    expect(codigo(r)).toBe("RESERVAS_HABITACION_OCUPADA");
    expect(await contar("select count(*) as n from bloqueo where id = $1", [clave])).toBe(0);
  });

  it("BLOQUEAR: dos pedidos distintos a la vez sobre las mismas noches: uno entra y el otro recibe «ocupada»", async () => {
    const hab = await habitacion();
    const [x, y] = await Promise.all([
      bloquear(hab, { desde: dia(20), hasta: dia(24) }),
      bloquear(hab, { desde: dia(22), hasta: dia(26) }),
    ]);
    expect([codigo(x), codigo(y)].sort()).toEqual([null, "RESERVAS_HABITACION_OCUPADA"].sort());
  });

  it("BLOQUEAR: lo que no tiene la forma pedida o no es de la sucursal es el genérico y no escribe", async () => {
    const hab = await habitacion();
    const antes = await contar("select count(*) as n from bloqueo where empresa_id = $1", [
      a.empresa,
    ]);
    for (const malo of [
      { desde: "20/12/2026" },
      { hasta: "" },
      { motivo: "" },
      { habitacionId: "x" },
      { motivo: "<b>" },
      { desde: dia(9), hasta: dia(9) },
    ]) {
      expect(codigo(await bloquear(hab, malo)), JSON.stringify(malo)).toBe(GENERICO);
    }
    // Sin sucursal de trabajo cierra (nunca «todas»); una habitación de otra sucursal o de otra empresa no existe.
    expect(codigo(await bloquear(hab, {}, a.ctx, ""))).toBe(GENERICO);
    const deNorte = await habitacion(a, norte);
    expect(codigo(await bloquear(deNorte))).toBe(GENERICO);
    expect(codigo(await bloquear(await habitacion(b), {}, a.ctx))).toBe(GENERICO);
    expect(
      await contar("select count(*) as n from bloqueo where empresa_id = $1", [a.empresa]),
    ).toBe(antes);
  });

  it("LEVANTAR: levanta desde hoy; repetirlo es éxito sin escribir ni auditar; ya no figura entre los vigentes", async () => {
    const hab = await habitacion();
    const { bloqueoId } = dato(await bloquear(hab, { desde: dia(5), hasta: dia(8) }));
    const primero = dato(await levantarElBloqueo(d, a.ctx(), a.sucursal, { bloqueoId }));
    const segundo = dato(await levantarElBloqueo(d, a.ctx(), a.sucursal, { bloqueoId }));
    expect(primero).toEqual({ bloqueoId, yaEstaba: false });
    expect(segundo).toEqual({ bloqueoId, yaEstaba: true });
    expect(await auditadas(bloqueoId, "BLOQUEO_LEVANTADO")).toBe(1);
    const fila = dato(await verLosBloqueos(d, a.ctx(), a.sucursal)).bloqueos.find(
      (x) => x.id === bloqueoId,
    );
    expect(fila).toMatchObject({ estado: "LEVANTADO", levantadoDesde: dia(5) });
    // Las mismas noches vuelven a estar libres.
    dato(await bloquear(hab, { desde: dia(5), hasta: dia(8) }));
  });

  it("LEVANTAR: lo que no es de la sucursal de trabajo, de otra empresa o sin forma es el genérico y no cambia nada", async () => {
    const hab = await habitacion();
    const { bloqueoId } = dato(await bloquear(hab));
    const deNorte = dato(await bloquear(await habitacion(a, norte), {}, a.ctx, norte)).bloqueoId;
    expect(codigo(await levantarElBloqueo(d, a.ctx(), a.sucursal, { bloqueoId: deNorte }))).toBe(
      GENERICO,
    );
    expect(codigo(await levantarElBloqueo(d, b.ctx(), b.sucursal, { bloqueoId }))).toBe(GENERICO);
    expect(codigo(await levantarElBloqueo(d, a.ctx(), "", { bloqueoId }))).toBe(GENERICO);
    expect(codigo(await levantarElBloqueo(d, a.ctx(), a.sucursal, { bloqueoId: "x" }))).toBe(
      GENERICO,
    );
    expect(
      await contar(
        "select count(*) as n from bloqueo where id = any($1) and levantado_desde is not null",
        [[bloqueoId, deNorte]],
      ),
    ).toBe(0);
  });

  it("PERMISOS: el operador ve la lista y bloquea, pero no levanta; con permiso solo de ver, ni bloquea", async () => {
    const hab = await habitacion();
    const lista = dato(await verLosBloqueos(d, operador(), a.sucursal));
    expect(lista.habitaciones.some((h) => h.id === hab)).toBe(true);
    const { bloqueoId } = dato(await bloquear(hab, {}, operador));
    expect(
      codigo(await levantarElBloqueo(d, operador(), a.sucursal, { bloqueoId })),
    ).not.toBeNull();
    expect(
      await contar("select count(*) as n from bloqueo where id = $1 and levantado_desde is null", [
        bloqueoId,
      ]),
    ).toBe(1);
    const soloVer = await personaConRolPropio(dueno, {
      empresa: a.empresa,
      sucursal: a.sucursal,
      acciones: ["bloqueos.ver", "habitaciones.ver"],
      ahora: ahoraDeLaCorrida(),
    });
    expect(dato(await verLosBloqueos(d, soloVer, a.sucursal)).bloqueos.length).toBeGreaterThan(0);
    expect(codigo(await bloquear(await habitacion(), {}, () => soloVer))).not.toBeNull();
    // Lo delegable: un rol propio con «bloquear» y «levantar» puede las dos cosas.
    const delegado = await personaConRolPropio(dueno, {
      empresa: a.empresa,
      sucursal: a.sucursal,
      acciones: ["bloqueos.ver", "bloqueos.crear", "bloqueos.levantar", "habitaciones.ver"],
      ahora: ahoraDeLaCorrida(),
    });
    const propio = dato(await bloquear(await habitacion(), {}, () => delegado)).bloqueoId;
    expect(
      dato(await levantarElBloqueo(d, delegado, a.sucursal, { bloqueoId: propio })).yaEstaba,
    ).toBe(false);
  });

  it("PERMISOS: con el módulo en desarrollo no sale ningún dato", async () => {
    const consultas = armarConsultasDeReservas(entorno, REGLAS_CON_RESERVAS_EN_DESARROLLO);
    const casos = armarCasosDeReservas(entorno, REGLAS_CON_RESERVAS_EN_DESARROLLO);
    const cerrado: DependenciasDeReservasWeb = {
      casosDeUso: () => casos,
      consultas: () => consultas,
      respuesta: d.respuesta,
    };
    const lista = await verLosBloqueos(cerrado, a.ctx(), a.sucursal);
    expect(lista.ok).toBe(false);
    expect(Object.keys(lista)).toEqual(["ok", "error"]);
    expect(
      (
        await bloquearLaHabitacion(cerrado, a.ctx(), a.sucursal, {
          claveDeCreacion: randomUUID(),
          habitacionId: await habitacion(),
          desde: dia(5),
          hasta: dia(8),
          motivo: "Pintura",
        })
      ).ok,
    ).toBe(false);
  });

  it("el genérico es el de siempre", () => {
    expect(errorDeCodigo(GENERICO).codigo).toBe(GENERICO);
  });
});
