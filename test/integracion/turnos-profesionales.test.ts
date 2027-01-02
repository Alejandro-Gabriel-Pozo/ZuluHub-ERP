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
    // Sin política de alta para MESA (llega con 0431): la fila de agenda se rechaza por RLS.
    expect(await aMano("FRANJA", "MESA")).toBe("42501");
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
    const vincular = (recursoId: string, personaId: string | null) =>
      casos.vincularUsuarioDeProfesional(m.ctx(), { recursoId, personaId });
    expect(codigo(await vincular(uno.id, persona))).toBeNull();
    const repetido = await vincular(uno.id, persona);
    expect(repetido.ok && repetido.valor.yaEstaba).toBe(true);
    const rastro = await auditorias("PROFESIONAL_VINCULADO", uno.id);
    expect(rastro).toEqual([{ antes: { personaId: null }, despues: { personaId: persona } }]);
    expect(codigo(await vincular(dos.id, persona))).toBe("PERSONA_YA_ES_PROFESIONAL");
    // La persona de otra empresa no es de esta: la clave compuesta a la membresía lo impide.
    expect(codigo(await vincular(dos.id, otra.persona))).toBe("PERSONA_NO_ENCONTRADA");
    expect(
      codigo(
        await casos.vincularUsuarioDeProfesional(otra.ctx(), {
          recursoId: uno.id,
          personaId: null,
        }),
      ),
    ).toBe("RECURSO_NO_ENCONTRADO");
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
