import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { PERMISOS_DE_EMPRESA } from "../../src/capacidades/permisos/empresa";
import { sumarDiasCiviles } from "../../src/primitivas/tiempo/fecha-civil";
import { productoDeBase } from "./catalogo-apoyo";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { hoyDeNegocio } from "./reloj-de-la-corrida";
import {
  armarCasosDeReservas,
  armarConsultasDeReservas,
  crearEntornoDeReservas,
  crearMundoDeReservas,
  sumarPersonaDeReservas,
  type MundoDeReservas,
} from "./reservas-apoyo";
import { quitarVerTodasAlOperador } from "./turnos-apoyo";

/**
 * Servicios de turno (0422) con una base real: cargarlos y cambiarlos deja rastro, «cualquiera» reparte parejo y nunca da dos veces al mismo, y repetir no duplica ni mueve el reparto.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 60_000 });

const dia = (n: number): string => {
  const r = sumarDiasCiviles(hoyDeNegocio(), n);
  if (!r.ok) throw new Error(r.error);
  return r.valor;
};
const REGLAS = {
  catalogo: {
    ...CATALOGO_DE_MODULOS,
    turnos: { ...CATALOGO_DE_MODULOS.turnos, estado: "disponible" as const },
  },
  permisos: PERMISOS_DE_EMPRESA,
};

describe.skipIf(base === null)("servicios de turno", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeReservas>;
  let dueno: pg.Client;
  let casos: ReturnType<typeof armarCasosDeReservas>;
  let m: MundoDeReservas;
  let operador: Awaited<ReturnType<typeof sumarPersonaDeReservas>>;

  beforeAll(async () => {
    propia = await crearBaseAparte(base as NonNullable<typeof base>);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeReservas(propia.base, 8);
    casos = armarCasosDeReservas(entorno, REGLAS);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    m = await crearMundoDeReservas(entornoBase, dueno, { plan: ["reservas", "turnos"] });
    operador = await sumarPersonaDeReservas(dueno, m, "OPERADOR");
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  const profesional = async (persona: string | null = null): Promise<string> => {
    const id = randomUUID();
    await dueno.query("set session_replication_role = replica");
    await dueno.query(
      `insert into recurso (id, empresa_id, sucursal_id, modelo, nombre, activo_desde, creado_por, dado_de_alta_en)
       values ($1, $2, $3, 'FRANJA', $4, current_date - 1, $5, now())`,
      [id, m.empresa, m.sucursal, `Pro ${id.slice(0, 8)}`, randomUUID()],
    );
    await dueno.query(
      `insert into recurso_de_agenda (recurso_id, empresa_id, sucursal_id, clase, persona_id, creado_por, dado_de_alta_en)
       values ($1, $2, $3, 'PROFESIONAL', $4, $5, now())`,
      [id, m.empresa, m.sucursal, persona, randomUUID()],
    );
    await dueno.query("reset session_replication_role");
    return id;
  };
  const alta = (id = randomUUID(), extra: Record<string, unknown> = {}) => ({
    id,
    sucursalId: m.sucursal,
    nombre: `Corte ${id.slice(0, 8)}`,
    duracionMinutos: 30,
    ...extra,
  });
  const codigo = (r: { ok: true } | { ok: false; error: unknown }) => (r.ok ? null : r.error);
  const asignar = (servicioId: string, recursoId: string, orden: number, activo = true) =>
    casos.asignarProfesionalAlServicio(m.ctx(), { servicioId, recursoId, orden, activo });
  const servicioCon = async (cuantos: number) => {
    const id = randomUUID();
    const creado = await casos.crearServicioDeTurno(m.ctx(), alta(id));
    if (!creado.ok) throw new Error(JSON.stringify(creado.error));
    const pros: string[] = [];
    for (let i = 0; i < cuantos; i++) {
      const p = await profesional();
      pros.push(p);
      expect(codigo(await asignar(id, p, i + 1))).toBeNull();
    }
    return { id, pros };
  };
  const cualquiera = (servicioId: string, horaDesde: string, id = randomUUID()) =>
    casos.crearTurno(m.ctx(), { id, servicioId, fecha: dia(3), horaDesde, cliente: "Ana Pérez" });
  const auditorias = async (accion: string, entidad: string) =>
    (
      await dueno.query<{ antes: unknown; despues: unknown }>(
        "select antes, despues from auditoria_empresa where accion = $1 and entidad_id = $2",
        [accion, entidad],
      )
    ).rows;
  const ultima = async (servicio: string) =>
    (
      await dueno.query<{ r: string; u: string }>(
        "select recurso_id as r, ultima_asignacion_en::text as u from profesional_de_servicio where servicio_id = $1 order by orden",
        [servicio],
      )
    ).rows;

  it("cargar el mismo servicio dos veces (a la vez o después) deja uno y una auditoría; con otro contenido, CLAVE_REUTILIZADA", async () => {
    const id = randomUUID();
    const pedido = alta(id, { sena: { tipo: "FIJA", importe: "1500.5" } });
    const cargar = () => casos.crearServicioDeTurno(m.ctx(), pedido);
    const dos = await Promise.all([cargar(), cargar()]);
    expect(dos.map((r) => (r.ok ? r.valor.yaEstaba : r.error)).sort()).toEqual([false, true]);
    const otra = await cargar();
    expect(otra.ok && otra.valor.yaEstaba).toBe(true);
    expect(otra.ok && otra.valor.servicio.sena).toEqual({ tipo: "FIJA", importe: "1500.50" });
    expect(
      codigo(await casos.crearServicioDeTurno(m.ctx(), { ...pedido, duracionMinutos: 45 })),
    ).toBe("CLAVE_REUTILIZADA");
    expect(await auditorias("SERVICIO_DE_TURNO_CREADO", id)).toHaveLength(1);
    expect(
      codigo(
        await casos.crearServicioDeTurno(m.ctx(), alta(randomUUID(), { nombre: pedido.nombre })),
      ),
    ).toBe("SERVICIO_YA_EXISTE");
  });

  /**
   * La carrera repetida: el índice del nombre se revisa junto con el del id, y el que pierde puede chocar primero con cualquiera. Las dos respuestas tienen que ser «hecho» y «ya estaba», nunca un error.
   */
  it("la misma alta a la vez, 40 veces: siempre una la hace y la otra la ve hecha (servicio, profesional y asignación)", async () => {
    const dos = async (pedir: () => Promise<{ ok: boolean; error?: unknown; valor?: unknown }>) => {
      const r = await Promise.all([pedir(), pedir()]);
      return r
        .map((x) => (x.ok ? String((x.valor as { yaEstaba: boolean }).yaEstaba) : x.error))
        .sort();
    };
    for (let i = 0; i < 40; i++) {
      const id = randomUUID();
      const servicio = alta(id);
      expect([i, await dos(() => casos.crearServicioDeTurno(m.ctx(), servicio))]).toEqual([
        i,
        ["false", "true"],
      ]);
      const pro = { id: randomUUID(), sucursalId: m.sucursal, nombre: `Pro ${id.slice(9, 18)}` };
      expect([i, await dos(() => casos.crearProfesional(m.ctx(), pro))]).toEqual([
        i,
        ["false", "true"],
      ]);
      expect([i, await dos(() => asignar(id, pro.id, 1))]).toEqual([i, ["false", "true"]]);
    }
  });

  it("cambiar un servicio deja antes y después en la auditoría, y pedir lo que ya tiene no escribe", async () => {
    const { id } = await servicioCon(0);
    const cambiar = (versionEsperada: number, duracionMinutos: number, activo = true) =>
      casos.cambiarServicioDeTurno(m.ctx(), {
        servicioId: id,
        versionEsperada,
        nombre: `Corte ${id.slice(0, 8)}`,
        duracionMinutos,
        sena: { tipo: "PORCENTAJE", porcentaje: 30 },
        activo,
      });
    expect(codigo(await cambiar(1, 45))).toBeNull();
    const repetido = await cambiar(1, 45);
    expect(repetido.ok && repetido.valor.yaEstaba).toBe(true);
    expect(codigo(await cambiar(1, 60))).toBe("VERSION_DESACTUALIZADA");
    const rastro = await auditorias("SERVICIO_DE_TURNO_CAMBIADO", id);
    expect(rastro).toHaveLength(1);
    expect(rastro[0]?.antes).toMatchObject({ duracionMinutos: 30, sena: null });
    expect(rastro[0]?.despues).toMatchObject({ duracionMinutos: 45 });
    expect(codigo(await cambiar(2, 45, false))).toBeNull();
    expect(codigo(await cualquiera(id, "08:00"))).toBe("SERVICIO_DADO_DE_BAJA");
  });

  it("asignar dos veces lo mismo deja una fila y una auditoría; cambiarla guarda antes y después", async () => {
    const { id } = await servicioCon(0);
    const p = await profesional();
    const dos = await Promise.all([asignar(id, p, 1), asignar(id, p, 1)]);
    expect(dos.map((r) => (r.ok ? r.valor.yaEstaba : r.error)).sort()).toEqual([false, true]);
    expect(await auditorias("PROFESIONAL_DE_SERVICIO_ASIGNADO", id)).toHaveLength(1);
    expect(codigo(await asignar(id, p, 1, false))).toBeNull();
    const [cambio] = await auditorias("PROFESIONAL_DE_SERVICIO_CAMBIADO", id);
    expect(cambio?.antes).toMatchObject({ activo: true });
    expect(cambio?.despues).toMatchObject({ activo: false });
    expect(codigo(await cualquiera(id, "08:00"))).toBe("SIN_PROFESIONAL_LIBRE");
    expect(
      codigo(
        await casos.crearTurno(m.ctx(), {
          id: randomUUID(),
          servicioId: id,
          recursoId: p,
          fecha: dia(3),
          horaDesde: "08:00",
          cliente: "Ana Pérez",
        }),
      ),
    ).toBe("PROFESIONAL_NO_ATIENDE");
  });

  it("«cualquiera» reparte al que hace más que no recibe, y el fin sale de la duración", async () => {
    const { id, pros } = await servicioCon(2);
    const dados: string[] = [];
    for (const hora of ["09:00", "10:00", "11:00"]) {
      const r = await cualquiera(id, hora);
      if (!r.ok) throw new Error(JSON.stringify(r.error));
      expect(r.valor.turno.fin.getTime() - r.valor.turno.inicio.getTime()).toBe(30 * 60_000);
      dados.push(r.valor.turno.recursoId);
    }
    expect(dados).toEqual([pros[0], pros[1], pros[0]]);
  });

  it("dos «cualquiera» a la vez en la misma franja: profesionales distintos; con uno solo, entra uno", async () => {
    for (let i = 0; i < 4; i++) {
      const { id, pros } = await servicioCon(2);
      const dos = await Promise.all([cualquiera(id, "12:00"), cualquiera(id, "12:00")]);
      const quienes = dos.map((r) => (r.ok ? r.valor.turno.recursoId : r.error));
      expect([...quienes].sort()).toEqual([...pros].sort());
      expect(codigo(await cualquiera(id, "12:00"))).toBe("SIN_PROFESIONAL_LIBRE");
    }
    const uno = await servicioCon(1);
    const r = await Promise.all([cualquiera(uno.id, "13:00"), cualquiera(uno.id, "13:00")]);
    expect(r.filter((x) => x.ok)).toHaveLength(1);
    expect(["SIN_PROFESIONAL_LIBRE", "RECURSO_OCUPADO"]).toContain(
      r.map(codigo).find((c) => c !== null),
    );
  });

  it("el mismo pedido «cualquiera» repetido (a la vez o después) da un solo turno y no mueve el reparto otra vez", async () => {
    const { id: servicio } = await servicioCon(2);
    const id = randomUUID();
    const dos = await Promise.all([
      cualquiera(servicio, "14:00", id),
      cualquiera(servicio, "14:00", id),
    ]);
    expect(dos.map((r) => (r.ok ? r.valor.yaExistia : r.error)).sort()).toEqual([false, true]);
    const despues = await ultima(servicio);
    const otra = await cualquiera(servicio, "14:00", id);
    expect(otra.ok && otra.valor.yaExistia).toBe(true);
    expect(await ultima(servicio)).toEqual(despues);
    const turnos = await dueno.query("select 1 from turno where servicio_id = $1", [servicio]);
    expect(turnos.rowCount).toBe(1);
  });

  it("los libres son los que atienden, siguen y no tienen nada; el operador solo ve su agenda", async () => {
    await quitarVerTodasAlOperador(dueno);
    const consultas = armarConsultasDeReservas(entorno, REGLAS);
    const { id, pros } = await servicioCon(2);
    const mio = await profesional(operador().personaId);
    expect(codigo(await asignar(id, mio, 3))).toBeNull();
    const libres = async (ctx = m.ctx) => {
      const r = await consultas.profesionalesLibres(ctx(), {
        servicioId: id,
        fecha: dia(3),
        horaDesde: "15:00",
      });
      return r.ok ? r.valor.map((p) => p.recursoId) : r.error;
    };
    expect(await libres()).toEqual([...pros, mio]);
    await casos.crearTurno(m.ctx(), {
      id: randomUUID(),
      servicioId: id,
      recursoId: pros[0],
      fecha: dia(3),
      horaDesde: "15:00",
      cliente: "Ana Pérez",
    });
    expect(await libres()).toEqual([pros[1], mio]);
    expect(await libres(operador)).toEqual([mio]);
    expect(codigo(await casos.crearServicioDeTurno(operador(), alta()))).toBe("SIN_PERMISO");
  });

  it("el servicio apunta a un producto de tipo servicio de la empresa, o a ninguno", async () => {
    const vendible = await productoDeBase(dueno, m.empresa, { tipo: "SERVICIO" });
    const bien = await productoDeBase(dueno, m.empresa, { clase: "VENDIBLE" });
    const insumo = await productoDeBase(dueno, m.empresa, { clase: "INSUMO" });
    const cargar = (productoId: string | null) =>
      casos.crearServicioDeTurno(m.ctx(), alta(randomUUID(), { productoId }));
    const hecho = await cargar(vendible);
    expect(hecho.ok && hecho.valor.servicio.productoId).toBe(vendible);
    expect(codigo(await cargar(bien))).toBe("PRODUCTO_NO_VENDIBLE");
    expect(codigo(await cargar(null))).toBeNull();
    expect(codigo(await cargar(insumo))).toBe("PRODUCTO_NO_VENDIBLE");
    expect(codigo(await cargar(randomUUID()))).toBe("PRODUCTO_NO_VENDIBLE");
  });

  it("una duración o una seña que no valen no entran", async () => {
    const malos = [
      { duracionMinutos: 0 },
      { duracionMinutos: 1441 },
      { sena: { tipo: "FIJA", importe: "0" } },
      { sena: { tipo: "PORCENTAJE", porcentaje: 101 } },
    ];
    const r = await Promise.all(
      malos.map((x) => casos.crearServicioDeTurno(m.ctx(), alta(randomUUID(), x))),
    );
    expect(r.map(codigo)).toEqual([
      "DURACION_INVALIDA",
      "DURACION_INVALIDA",
      "SENA_DE_SERVICIO_INVALIDA",
      "SENA_DE_SERVICIO_INVALIDA",
    ]);
  });
});
