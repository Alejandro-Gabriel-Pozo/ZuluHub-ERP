import { aplicarLaCompartida, revertirLaCompartida } from "./reservas-renglones-apoyo";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  ERRORES_DE_RESERVAS_POR_RESTRICCION,
  type Capacidad,
} from "../../src/modulos/reservas/publico";
import { ahoraDeLaCorrida } from "./reloj-de-la-corrida";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { personaConRolPropio } from "./roles-propios-apoyo";
import {
  armarCasosDeReservas,
  armarConsultasDeReservas,
  crearEntornoDeReservas,
  crearMundoDeReservas,
  sumarPersonaDeReservas,
  type MundoDeReservas,
} from "./reservas-apoyo";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
import { nombreUnico } from "./unicos";

/**
 * La lista de tipos de habitación de la EMPRESA y su asignación a los tipos de sucursal (0234, plan B' de Tarifas, B1) con una base real y los roles reales: permisos (incluido el delegado),
 * repetición, versión, auditoría, aislamiento entre empresas y concurrencia con DOS conexiones.
 * Previene: dos tipos de la empresa con el mismo nombre por un doble clic, dos tipos de una sucursal en el mismo tipo de empresa, uno dado de baja que sigue asignado y datos de otra empresa.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 60_000 });

const id = (): string => randomUUID();
const DOBLE: Capacidad = {
  maximoAdultos: 2,
  maximoMenores: 0,
  plazas: 2,
  plazasEnCamaCompartida: 2,
  maximoCamasExtra: 0,
  maximoCunas: 0,
};

describe.skipIf(base === null)("reservas: tipos de habitación de la empresa", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeReservas>;
  let dueno: pg.Client;
  let casos: ReturnType<typeof armarCasosDeReservas>;
  let consultas: ReturnType<typeof armarConsultasDeReservas>;
  let m: MundoDeReservas;
  let otra: MundoDeReservas;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeReservas(propia.base, 8);
    casos = armarCasosDeReservas(entorno);
    consultas = armarConsultasDeReservas(entorno);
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

  const auditorias = async (accion: string, entidadId: string) =>
    Number(
      (
        await dueno.query<{ n: string }>(
          "select count(*) as n from auditoria_empresa where accion = $1 and entidad_id = $2",
          [accion, entidadId],
        )
      ).rows[0]?.n,
    );
  const crearDeEmpresa = async (nombre = nombreUnico("Doble"), mundo = m) => {
    const r = await casos.crearTipoDeEmpresa(mundo.ctx(), { id: id(), nombre });
    if (!r.ok) throw new Error(JSON.stringify(r.error));
    return r.valor.tipo;
  };
  const crearDeSucursal = async (mundo = m, sucursal = mundo.sucursal) => {
    const r = await casos.crearTipoDeHabitacion(mundo.ctx(), {
      id: id(),
      sucursalId: sucursal,
      nombre: nombreUnico("Tipo"),
      encuadre: "HOSPEDAJE",
      capacidad: DOBLE,
    });
    if (!r.ok) throw new Error(JSON.stringify(r.error));
    return r.valor.tipo;
  };
  const asignar = (
    tipo: { id: string; version: number; nombre: string; encuadre: string },
    tipoDeEmpresaId: string | null,
    ctx = m.ctx,
  ) =>
    casos.editarTipoDeHabitacion(ctx(), {
      tipoId: tipo.id,
      versionEsperada: tipo.version,
      nombre: tipo.nombre,
      encuadre: tipo.encuadre,
      tipoDeEmpresaId,
    });
  const baja = (tipo: { id: string; version: number }, mundo = m) =>
    casos.darDeBajaTipoDeEmpresa(mundo.ctx(), {
      tipoDeEmpresaId: tipo.id,
      versionEsperada: tipo.version,
    });

  it("crear un tipo de la empresa dos veces con el mismo id deja uno y una auditoría y devuelve yaExistia; con otro nombre, CLAVE_REUTILIZADA", async () => {
    const clave = id();
    const nombre = nombreUnico("Suite");
    const primero = await casos.crearTipoDeEmpresa(m.ctx(), { id: clave, nombre });
    const segundo = await casos.crearTipoDeEmpresa(m.ctx(), { id: clave, nombre });
    expect(primero).toMatchObject({ ok: true, valor: { yaExistia: false } });
    expect(segundo).toMatchObject({ ok: true, valor: { yaExistia: true } });
    expect(await auditorias("TIPO_DE_EMPRESA_CREADO", clave)).toBe(1);
    expect(await casos.crearTipoDeEmpresa(m.ctx(), { id: clave, nombre: `${nombre} B` })).toEqual({
      ok: false,
      error: "CLAVE_REUTILIZADA",
    });
  });

  it("dos altas a la vez con el mismo nombre (sin distinguir mayúsculas) dejan uno solo", async () => {
    const nombre = nombreUnico("Triple");
    const resultados = await Promise.all([
      casos.crearTipoDeEmpresa(m.ctx(), { id: id(), nombre }),
      casos.crearTipoDeEmpresa(m.ctx(), { id: id(), nombre: nombre.toUpperCase() }),
    ]);
    expect(resultados.map((r) => (r.ok ? "ok" : r.error)).sort()).toEqual([
      "TIPO_DE_EMPRESA_YA_EXISTE",
      "ok",
    ]);
  });

  it("renombrar con el nombre que ya tiene devuelve yaEstaba sin escribir ni auditar, aunque la versión sea vieja", async () => {
    const tipo = await crearDeEmpresa();
    const nuevo = nombreUnico("Renombrado");
    const editar = (nombre: string, versionEsperada: number) =>
      casos.editarTipoDeEmpresa(m.ctx(), { tipoDeEmpresaId: tipo.id, versionEsperada, nombre });
    expect(await editar(nuevo, tipo.version)).toMatchObject({
      ok: true,
      valor: { yaEstaba: false },
    });
    expect(await editar(nuevo, tipo.version)).toMatchObject({
      ok: true,
      valor: { yaEstaba: true },
    });
    expect(await editar(nombreUnico("Otro"), tipo.version)).toEqual({
      ok: false,
      error: "VERSION_DESACTUALIZADA",
    });
    expect(await auditorias("TIPO_DE_EMPRESA_EDITADO", tipo.id)).toBe(1);
  });

  it("dar de baja dos veces devuelve yaEstaba la segunda sin escribir ni auditar de nuevo", async () => {
    const tipo = await crearDeEmpresa();
    expect(await baja(tipo)).toMatchObject({ ok: true, valor: { yaEstaba: false } });
    expect(await baja(tipo)).toMatchObject({ ok: true, valor: { yaEstaba: true } });
    expect(await auditorias("TIPO_DE_EMPRESA_DADO_DE_BAJA", tipo.id)).toBe(1);
    // El nombre queda libre y el dado de baja ya no se lista ni se asigna.
    await crearDeEmpresa(tipo.nombre);
    const lista = await consultas.listarTiposDeEmpresa(m.ctx());
    expect(lista.ok && lista.valor.some((t) => t.id === tipo.id)).toBe(false);
    expect(await asignar(await crearDeSucursal(), tipo.id)).toEqual({
      ok: false,
      error: "TIPO_DE_EMPRESA_INACTIVO",
    });
  });

  it("asignar, repetir y quitar: queda en el tipo de la sucursal y en la auditoría; en uso no se da de baja", async () => {
    const deEmpresa = await crearDeEmpresa();
    const deSucursal = await crearDeSucursal();
    const asignado = await asignar(deSucursal, deEmpresa.id);
    expect(asignado).toMatchObject({
      ok: true,
      valor: { yaEstaba: false, tipo: { tipoDeEmpresaId: deEmpresa.id } },
    });
    expect(await asignar(deSucursal, deEmpresa.id)).toMatchObject({
      ok: true,
      valor: { yaEstaba: true },
    });
    expect(await baja(deEmpresa)).toEqual({ ok: false, error: "TIPO_DE_EMPRESA_EN_USO" });
    if (!asignado.ok) throw new Error("sin asignar");
    expect(await asignar(asignado.valor.tipo, null)).toMatchObject({
      ok: true,
      valor: { tipo: { tipoDeEmpresaId: null } },
    });
    expect(await baja(deEmpresa)).toMatchObject({ ok: true });
  });

  it("sin el dato, editar el tipo de la sucursal no toca la asignación", async () => {
    const deEmpresa = await crearDeEmpresa();
    const asignado = await asignar(await crearDeSucursal(), deEmpresa.id);
    if (!asignado.ok) throw new Error(JSON.stringify(asignado.error));
    const { tipo } = asignado.valor;
    const editado = await casos.editarTipoDeHabitacion(m.ctx(), {
      tipoId: tipo.id,
      versionEsperada: tipo.version,
      nombre: nombreUnico("Nuevo"),
      encuadre: tipo.encuadre,
    });
    expect(editado).toMatchObject({ ok: true, valor: { tipo: { tipoDeEmpresaId: deEmpresa.id } } });
  });

  it("en una sucursal un solo tipo por tipo de empresa, también con dos asignaciones a la vez; en otra sucursal sí", async () => {
    const deEmpresa = await crearDeEmpresa();
    const [a, b] = [await crearDeSucursal(), await crearDeSucursal()];
    const resultados = await Promise.all([asignar(a, deEmpresa.id), asignar(b, deEmpresa.id)]);
    expect(resultados.map((r) => (r.ok ? "ok" : r.error)).sort()).toEqual([
      "TIPO_DE_EMPRESA_YA_USADO_EN_LA_SUCURSAL",
      "ok",
    ]);
    const sucursal = (
      await dueno.query<{ id: string }>(
        "insert into sucursal (empresa_id, nombre) values ($1, $2) returning id",
        [m.empresa, nombreUnico("Norte")],
      )
    ).rows[0]?.id as string;
    expect(await asignar(await crearDeSucursal(m, sucursal), deEmpresa.id)).toMatchObject({
      ok: true,
    });
  });

  it("baja contra asignación a la vez: nunca queda un tipo de sucursal apuntando a uno dado de baja", async () => {
    for (let vuelta = 0; vuelta < 6; vuelta++) {
      const deEmpresa = await crearDeEmpresa();
      const deSucursal = await crearDeSucursal();
      const [b, a] = await Promise.all([baja(deEmpresa), asignar(deSucursal, deEmpresa.id)]);
      expect([b.ok, a.ok].filter(Boolean)).toHaveLength(1);
      const rotos = await dueno.query(
        "select 1 from categoria_de_recurso c join tipo_de_habitacion_de_empresa t on t.id = c.tipo_de_empresa_id where not t.activo",
      );
      expect(rotos.rowCount).toBe(0);
    }
  });

  it("la base lo impide aunque no lo haga el caso de uso: baja en uso, asignación de uno dado de baja y de otra empresa", async () => {
    const deEmpresa = await crearDeEmpresa();
    const deSucursal = await crearDeSucursal();
    await asignar(deSucursal, deEmpresa.id);
    await expect(
      dueno.query("update tipo_de_habitacion_de_empresa set activo = false where id = $1", [
        deEmpresa.id,
      ]),
    ).rejects.toMatchObject({ constraint: "tipo_empresa_sin_uso" });
    const ajeno = await crearDeEmpresa(nombreUnico("Ajeno"), otra);
    await expect(
      dueno.query("update categoria_de_recurso set tipo_de_empresa_id = $1 where id = $2", [
        ajeno.id,
        (await crearDeSucursal()).id,
      ]),
    ).rejects.toMatchObject({ constraint: "categoria_tipo_de_empresa_activo" });
  });

  it("otra empresa no ve, renombra, da de baja ni asigna los tipos de esta", async () => {
    const deEmpresa = await crearDeEmpresa();
    const lista = await consultas.listarTiposDeEmpresa(otra.ctx());
    expect(lista.ok && lista.valor.some((t) => t.id === deEmpresa.id)).toBe(false);
    const noEsta = { ok: false, error: "TIPO_DE_EMPRESA_NO_ENCONTRADO" };
    expect(
      await casos.editarTipoDeEmpresa(otra.ctx(), {
        tipoDeEmpresaId: deEmpresa.id,
        versionEsperada: deEmpresa.version,
        nombre: nombreUnico("X"),
      }),
    ).toEqual(noEsta);
    expect(await baja(deEmpresa, otra)).toEqual(noEsta);
    const ajeno = await crearDeSucursal(otra);
    expect(await asignar(ajeno, deEmpresa.id, otra.ctx)).toEqual(noEsta);
    // El mismo nombre en otra empresa no choca.
    await crearDeEmpresa(deEmpresa.nombre, otra);
  });

  it("el operador mira pero no gestiona; con el permiso delegado (sin alcance TODAS) crea, renombra y da de baja", async () => {
    const operador = await sumarPersonaDeReservas(dueno, m, "OPERADOR");
    const sinPermiso = { ok: false, error: "SIN_PERMISO" };
    expect((await consultas.listarTiposDeEmpresa(operador())).ok).toBe(true);
    expect(
      await casos.crearTipoDeEmpresa(operador(), { id: id(), nombre: nombreUnico("Op") }),
    ).toEqual(sinPermiso);
    const delegado = await personaConRolPropio(dueno, {
      empresa: m.empresa,
      sucursal: m.sucursal,
      acciones: ["tipos_de_empresa.editar"],
      ahora: ahoraDeLaCorrida(),
    });
    const creado = await casos.crearTipoDeEmpresa(delegado, {
      id: id(),
      nombre: nombreUnico("Delegado"),
    });
    if (!creado.ok) throw new Error(JSON.stringify(creado.error));
    const renombrado = await casos.editarTipoDeEmpresa(delegado, {
      tipoDeEmpresaId: creado.valor.tipo.id,
      versionEsperada: creado.valor.tipo.version,
      nombre: nombreUnico("Delegado B"),
    });
    if (!renombrado.ok) throw new Error(JSON.stringify(renombrado.error));
    expect(
      await casos.darDeBajaTipoDeEmpresa(delegado, {
        tipoDeEmpresaId: creado.valor.tipo.id,
        versionEsperada: renombrado.valor.tipo.version,
      }),
    ).toMatchObject({ ok: true });
  });

  it("revertir 0234 frena con datos y sin datos quita todo y se puede volver a aplicar", async () => {
    const aparte = await crearBaseAparte(base!);
    const cliente = new pg.Client({ connectionString: aparte.base.dueno });
    await cliente.connect();
    try {
      const leer = (ruta: string) => readFile(join(CARPETA_DE_MIGRACIONES, ruta), "utf8");
      const reversion = await leer("reversiones/0234_revertir_tipos_de_habitacion_de_empresa.sql");
      const migracion = await leer("0234_tipos_de_habitacion_de_empresa.sql");
      const tabla = async () =>
        (
          await cliente.query<{ t: string | null }>(
            "select to_regclass('public.tipo_de_habitacion_de_empresa')::text as t",
          )
        ).rows[0]?.t;
      // La base nueva no tiene datos: revierte y borra su fila del registro.
      // La tarifa compartida (0237) cuelga de la asignación: se revierte antes y se vuelve a poner después.
      await cliente.query(await revertirLaCompartida());
      await cliente.query(reversion);
      expect(await tabla()).toBeNull();
      expect(
        (
          await cliente.query("select 1 from migracion where nombre = $1", [
            "0234_tipos_de_habitacion_de_empresa.sql",
          ])
        ).rowCount,
      ).toBe(0);
      await cliente.query(migracion);
      await cliente.query(await aplicarLaCompartida());
      expect(await tabla()).toBe("tipo_de_habitacion_de_empresa");
    } finally {
      await cliente.end();
      await aparte.destruir();
    }
    // Con un tipo de empresa cargado (la base de estas pruebas): frena y no cambia nada.
    await crearDeEmpresa();
    const sql = await readFile(
      join(CARPETA_DE_MIGRACIONES, "reversiones/0234_revertir_tipos_de_habitacion_de_empresa.sql"),
      "utf8",
    );
    await expect(dueno.query(sql)).rejects.toMatchObject({ code: "55000" });
    await dueno.query("rollback");
    expect(
      (await dueno.query("select 1 from tipo_de_habitacion_de_empresa")).rowCount,
    ).toBeGreaterThan(0);
  });

  it("el mapa de restricciones a errores tiene las de la tabla nueva y las de la asignación", async () => {
    const { rows } = await dueno.query<{ nombre: string }>(
      `select conname as nombre from pg_constraint
        where conrelid = 'tipo_de_habitacion_de_empresa'::regclass and contype in ('p', 'u', 'c', 'f', 'x')
        union select indexname from pg_indexes where indexname in ('tipo_empresa_nombre_uk', 'categoria_tipo_de_empresa_uk')
        union select (regexp_matches(pg_get_functiondef(p.oid), 'CONSTRAINT = ''([a-z_]+)''', 'g'))[1]
          from pg_proc p where p.proname in ('tipo_empresa_validar_alta', 'tipo_empresa_validar_cambio', 'categoria_validar_tipo_de_empresa')
        union select 'categoria_tipo_de_empresa_fkey'`,
    );
    for (const { nombre } of rows) {
      expect(Object.keys(ERRORES_DE_RESERVAS_POR_RESTRICCION)).toContain(nombre);
    }
    expect(rows).toHaveLength(13);
  });
});
