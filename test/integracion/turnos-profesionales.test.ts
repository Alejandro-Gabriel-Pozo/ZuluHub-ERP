import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { PERMISOS_DE_EMPRESA } from "../../src/capacidades/permisos/empresa";
import { sumarDiasCiviles } from "../../src/primitivas/tiempo/fecha-civil";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { conAppDe } from "./fiscal-apoyo";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
import { hoyDeNegocio } from "./reloj-de-la-corrida";
import {
  armarCasosDeReservas,
  armarConsultasDeReservas,
  crearEntornoDeReservas,
  crearMundoDeReservas,
  sumarPersonaDeReservas,
  type MundoDeReservas,
} from "./reservas-apoyo";

/**
 * Alta de profesionales (0425) con una base real y el rol real de la aplicación: lo único que se suma es un recurso por franja de clase PROFESIONAL, y el hotel no cambia.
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

describe.skipIf(base === null)("profesionales de turnos (0425)", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeReservas>;
  let dueno: pg.Client;
  let casos: ReturnType<typeof armarCasosDeReservas>;
  let m: MundoDeReservas;
  let otra: MundoDeReservas;
  let operador: Awaited<ReturnType<typeof sumarPersonaDeReservas>>;

  beforeAll(async () => {
    propia = await crearBaseAparte(base as NonNullable<typeof base>);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeReservas(propia.base, 6);
    casos = armarCasosDeReservas(entorno, REGLAS);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    const plan = { plan: ["reservas", "turnos"] as const };
    m = await crearMundoDeReservas(entornoBase, dueno, plan);
    otra = await crearMundoDeReservas(entornoBase, dueno, plan);
    operador = await sumarPersonaDeReservas(dueno, m, "OPERADOR");
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  const alta = (id = randomUUID(), extra: Record<string, unknown> = {}) => ({
    id,
    sucursalId: m.sucursal,
    nombre: `Sol ${id.slice(0, 8)}`,
    ...extra,
  });
  const codigo = (r: { ok: true } | { ok: false; error: unknown }) => (r.ok ? null : r.error);
  const auditorias = async (accion: string, entidad: string) =>
    (
      await dueno.query<{ antes: unknown; despues: unknown }>(
        "select antes, despues from auditoria_empresa where accion = $1 and entidad_id = $2",
        [accion, entidad],
      )
    ).rows;

  /** Alta de un recurso escrita a mano con el rol de la aplicación, y el COMMIT. */
  const aMano = (modelo: string | null, clase: string | null) =>
    conAppDe(propia.base, m, async (s) => {
      const id = randomUUID();
      const recurso = await s.intentar(
        modelo === null
          ? `insert into recurso (id, empresa_id, sucursal_id, nombre, activo_desde, creado_por, dado_de_alta_en)
             values ($1, $2, $3, $4, current_date, $5, now())`
          : `insert into recurso (id, empresa_id, sucursal_id, nombre, activo_desde, creado_por, dado_de_alta_en, modelo)
             values ($1, $2, $3, $4, current_date, $5, now(), '${modelo}')`,
        [id, m.empresa, m.sucursal, `R ${id.slice(0, 8)}`, m.persona],
      );
      if (!recurso.ok) return recurso.restriccion ?? recurso.codigo;
      if (clase !== null) {
        const agenda = await s.intentar(
          `insert into recurso_de_agenda (recurso_id, empresa_id, sucursal_id, clase, creado_por, dado_de_alta_en)
           values ($1, $2, $3, $4, $5, now())`,
          [id, m.empresa, m.sucursal, clase, m.persona],
        );
        if (!agenda.ok) return agenda.restriccion ?? agenda.codigo;
      }
      const fin = await s.confirmar();
      return fin.ok ? null : (fin.restriccion ?? fin.codigo);
    });

  it("la base no deja nada a medias: franja sin clase, clase de mesa, habitación sin tipo ni un modelo inventado", async () => {
    expect(await aMano("FRANJA", null)).toBe("recurso_con_clase");
    // La mesa la habilita 0431, y exige decir cuál.
    expect(await aMano("FRANJA", "MESA")).toBe("recurso_de_agenda_clase_ck");
    expect(await aMano(null, null)).toBe("recurso_con_tipo");
    expect(await aMano("OTRO", null)).toBe("recurso_modelo_ck");
    expect(await aMano("FRANJA", "PROFESIONAL")).toBeNull();
  });

  it("cargar el mismo profesional dos veces (a la vez o después) deja uno y una auditoría; con otro contenido, CLAVE_REUTILIZADA", async () => {
    const pedido = alta();
    const cargar = () => casos.crearProfesional(m.ctx(), pedido);
    const dos = await Promise.all([cargar(), cargar()]);
    expect(dos.map((r) => (r.ok ? r.valor.yaEstaba : r.error)).sort()).toEqual([false, true]);
    const otraVez = await cargar();
    expect(otraVez.ok && otraVez.valor.yaEstaba).toBe(true);
    expect(await auditorias("PROFESIONAL_CREADO", pedido.id)).toHaveLength(1);
    expect(codigo(await casos.crearProfesional(m.ctx(), { ...pedido, nombre: "Otro" }))).toBe(
      "CLAVE_REUTILIZADA",
    );
    expect(
      codigo(await casos.crearProfesional(m.ctx(), alta(randomUUID(), { nombre: pedido.nombre }))),
    ).toBe("PROFESIONAL_YA_EXISTE");
    expect(codigo(await casos.crearProfesional(operador(), alta()))).toBe("SIN_PERMISO");
  });

  it("vincular el usuario deja antes y después, repetirlo no escribe, y un usuario no es dos profesionales de la sucursal", async () => {
    const uno = alta();
    const dos = alta();
    await casos.crearProfesional(m.ctx(), uno);
    await casos.crearProfesional(m.ctx(), dos);
    const persona = operador().personaId as string;
    // Nombre y usuario van en el mismo guardado, con la versión que se leyó.
    const vincular = (
      pedido: ReturnType<typeof alta>,
      versionEsperada: number,
      personaId: string | null,
      ctx = m.ctx,
    ) =>
      casos.cambiarProfesional(ctx(), {
        recursoId: pedido.id,
        versionEsperada,
        nombre: pedido.nombre,
        bajaDesde: null,
        personaId,
      });
    const hecho = await vincular(uno, 1, persona);
    expect(codigo(hecho)).toBeNull();
    const repetido = await vincular(uno, 1, persona);
    expect(repetido.ok && repetido.valor.yaEstaba).toBe(true);
    const rastro = await auditorias("PROFESIONAL_CAMBIADO", uno.id);
    expect(rastro).toEqual([
      {
        antes: { nombre: uno.nombre, bajaDesde: null, personaId: null },
        despues: { nombre: uno.nombre, bajaDesde: null, personaId: persona },
      },
    ]);
    // Otra persona que leyó la versión vieja no pisa el usuario sin enterarse.
    expect(codigo(await vincular(uno, 1, null))).toBe("VERSION_DESACTUALIZADA");
    expect(codigo(await vincular(dos, 1, persona))).toBe("PERSONA_YA_ES_PROFESIONAL");
    // La persona de otra empresa no es de esta: la clave compuesta a la membresía lo impide.
    expect(codigo(await vincular(dos, 1, otra.persona))).toBe("PERSONA_NO_ENCONTRADA");
    expect(codigo(await vincular(uno, 2, null, otra.ctx))).toBe("RECURSO_NO_ENCONTRADO");
  });

  it("renombrar y dar de baja dejan antes y después, no cancelan sus turnos y desde ese día no recibe más", async () => {
    const pedido = alta();
    const creado = await casos.crearProfesional(m.ctx(), pedido);
    if (!creado.ok) throw new Error(JSON.stringify(creado.error));
    const servicio = randomUUID();
    await casos.crearServicioDeTurno(m.ctx(), {
      id: servicio,
      sucursalId: m.sucursal,
      nombre: `Corte ${servicio.slice(0, 8)}`,
      duracionMinutos: 30,
    });
    await casos.asignarProfesionalAlServicio(m.ctx(), {
      servicioId: servicio,
      recursoId: pedido.id,
      orden: 1,
      activo: true,
    });
    const turno = (fecha: string, horaDesde: string) =>
      casos.crearTurno(m.ctx(), {
        id: randomUUID(),
        servicioId: servicio,
        recursoId: pedido.id,
        fecha,
        horaDesde,
        cliente: "Ana Pérez",
      });
    expect(codigo(await turno(dia(4), "10:00"))).toBeNull();
    const cambiar = (versionEsperada: number, nombre: string, bajaDesde: string | null) =>
      casos.cambiarProfesional(m.ctx(), {
        recursoId: pedido.id,
        versionEsperada,
        nombre,
        bajaDesde,
        personaId: null,
      });
    const version = creado.valor.profesional.version;
    expect(codigo(await cambiar(version, "Sol Nueva", dia(0)))).toBe("FECHA_EN_EL_PASADO");
    const hecho = await cambiar(version, "Sol Nueva", dia(2));
    expect(hecho.ok && hecho.valor.turnosPendientes).toBe(1);
    const repetido = await cambiar(version, "Sol Nueva", dia(2));
    expect(repetido.ok && repetido.valor.yaEstaba).toBe(true);
    expect(codigo(await cambiar(version, "Otra", dia(2)))).toBe("VERSION_DESACTUALIZADA");
    const rastro = await auditorias("PROFESIONAL_CAMBIADO", pedido.id);
    expect(rastro).toEqual([
      {
        antes: { nombre: pedido.nombre, bajaDesde: null, personaId: null },
        despues: { nombre: "Sol Nueva", bajaDesde: dia(2), personaId: null },
      },
    ]);
    expect(codigo(await turno(dia(3), "11:00"))).toBe("RECURSO_DADO_DE_BAJA");
    expect(codigo(await turno(dia(1), "11:00"))).toBeNull();
    expect(
      codigo(
        await casos.cambiarProfesional(operador(), {
          recursoId: pedido.id,
          versionEsperada: 1,
          nombre: "X y",
          bajaDesde: null,
          personaId: null,
        }),
      ),
    ).toBe("SIN_PERMISO");
  });

  it("dar de baja y dar un turno a la vez: o el turno entra y se cuenta, o se rechaza", async () => {
    for (let i = 0; i < 6; i++) {
      const pedido = alta();
      const creado = await casos.crearProfesional(m.ctx(), pedido);
      if (!creado.ok) throw new Error(JSON.stringify(creado.error));
      const servicio = randomUUID();
      await casos.crearServicioDeTurno(m.ctx(), {
        id: servicio,
        sucursalId: m.sucursal,
        nombre: `Barba ${servicio.slice(0, 8)}`,
        duracionMinutos: 30,
      });
      await casos.asignarProfesionalAlServicio(m.ctx(), {
        servicioId: servicio,
        recursoId: pedido.id,
        orden: 1,
        activo: true,
      });
      const [baja, turno] = await Promise.all([
        casos.cambiarProfesional(m.ctx(), {
          recursoId: pedido.id,
          versionEsperada: creado.valor.profesional.version,
          nombre: pedido.nombre,
          bajaDesde: dia(2),
          personaId: null,
        }),
        casos.crearTurno(m.ctx(), {
          id: randomUUID(),
          servicioId: servicio,
          recursoId: pedido.id,
          fecha: dia(3),
          horaDesde: "09:00",
          cliente: "Ana Pérez",
        }),
      ]);
      if (!baja.ok) throw new Error(JSON.stringify(baja.error));
      expect(baja.valor.turnosPendientes).toBe(turno.ok ? 1 : 0);
      if (!turno.ok) expect(turno.error).toBe("RECURSO_DADO_DE_BAJA");
    }
  });

  it("con profesionales cargados, las habitaciones y la disponibilidad del hotel no cambian", async () => {
    const consultas = armarConsultasDeReservas(entorno);
    const foto = async () => [
      await consultas.listarHabitaciones(m.ctx(), { sucursalId: m.sucursal }),
      await consultas.disponibilidad(m.ctx(), {
        sucursalId: m.sucursal,
        desde: dia(1),
        hasta: dia(3),
      }),
    ];
    const antes = await foto();
    expect(codigo(await casos.crearProfesional(m.ctx(), alta()))).toBeNull();
    expect(await foto()).toEqual(antes);
  });

  it("la reversión de 0425 quita los permisos sin tocar los datos, y no corre dos veces", async () => {
    // Las reversiones van de la última a la primera: 0431 se apoya en 0425.
    await dueno.query(
      await readFile(
        join(
          CARPETA_DE_MIGRACIONES,
          "reversiones/0431_revertir_configuracion_y_mesas_reservables.sql",
        ),
        "utf8",
      ),
    );
    const reversion = await readFile(
      join(CARPETA_DE_MIGRACIONES, "reversiones/0425_revertir_alta_de_profesionales.sql"),
      "utf8",
    );
    const contar = async () =>
      (await dueno.query<{ n: string }>("select count(*) as n from recurso_de_agenda")).rows[0]?.n;
    const antes = await contar();
    await dueno.query(reversion);
    expect(await contar()).toEqual(antes);
    expect(await aMano("FRANJA", "PROFESIONAL")).toBe("42501");
    await expect(dueno.query(reversion)).rejects.toThrow(/0425 no está aplicada/);
  });
});
