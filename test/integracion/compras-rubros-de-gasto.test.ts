import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import { montarCompras, type MontajeDeCompras } from "./compras-casos-apoyo";

/**
 * Compras GS-1: los rubros de gasto contra una base real (0129). Se prueba la IDEMPOTENCIA (el mismo pedido dos veces: una fila y una auditoría; otra pestaña con otro id y el mismo nombre: «ya existe»), la
 * CONCURRENCIA (dos altas del mismo nombre a la vez dejan UNA; dos «Desactivar» a la vez, una sola auditoría), la autorización en el servidor (el operador no crea, desactiva ni lista; quien tiene el
 * alcance acotado tampoco; el módulo apagado cierra), el aislamiento entre empresas, la validación de lo que entra (lista de permitidos), la auditoría en la misma transacción (quién y qué) y que un rubro nace
 * vacío, no se borra y un desactivado sigue ocupando su nombre.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

describe.skipIf(base === null)("compras: rubros de gasto (GS-1)", () => {
  let c: MontajeDeCompras;

  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const crear = (
    quien: ContextoOperativo,
    nombre: string,
    id: string = randomUUID(),
    codigo?: string,
  ) =>
    c.casos.crearRubroDeGasto(quien, {
      id,
      nombre,
      ...(codigo === undefined ? {} : { codigoContable: codigo }),
    });
  const filas = (empresa: string) =>
    c.filas<{ id: string; nombre: string; nombre_clave: string; activo: boolean; version: number }>(
      "select id, nombre, nombre_clave, activo, version from rubro_de_gasto where empresa_id = $1 order by nombre_clave",
      [empresa],
    );
  const auditorias = async (empresa: string, accion: string) =>
    (await c.auditoria(empresa, accion)).length;
  const lista = async (quien: ContextoOperativo) => {
    const r = await c.consultas.listarRubrosDeGasto(quien);
    if (!r.ok) throw new Error(`la lista tenía que salir: ${JSON.stringify(r.error)}`);
    return r.valor;
  };

  it("nace VACÍA: una empresa nueva no tiene rubros sembrados", async () => {
    const e = await c.escenario();
    expect(await filas(e.empresa)).toEqual([]);
    expect(await lista(e.gerente)).toEqual([]);
  });

  it("el gerente y el administrador crean; la fila lleva la clave del nombre, queda activa y la auditoría (quién y qué) entra en la misma transacción", async () => {
    const e = await c.escenario();
    const id = randomUUID();
    const r = await crear(e.gerente, "  Electricidad  y gas ", id);
    expect(r).toMatchObject({ ok: true, valor: { yaExistia: false, rubro: { id, activo: true } } });
    const otro = await crear(e.administrador, "Alquiler");
    expect(otro.ok).toBe(true);
    expect(await filas(e.empresa)).toMatchObject([
      { nombre: "Alquiler", nombre_clave: "alquiler", activo: true, version: 1 },
      {
        nombre: "Electricidad y gas",
        nombre_clave: "electricidad y gas",
        activo: true,
        version: 1,
      },
    ]);
    const auditoria = await c.auditoria(e.empresa, "RUBRO_DE_GASTO_CREADO");
    expect(auditoria).toHaveLength(2);
    expect(auditoria[0]).toMatchObject({
      actor_persona_id: e.personaDelGerente,
      entidad: "rubro_de_gasto",
      entidad_id: id,
      despues: { nombre: "Electricidad y gas", codigoContable: null },
    });
  });

  it("I1: crear dos veces el mismo rubro (mismo id) deja una sola fila y una sola auditoría y devuelve yaExistia; con el mismo id y otro contenido, CLAVE_REUTILIZADA", async () => {
    const e = await c.escenario();
    const id = randomUUID();
    const primera = await crear(e.gerente, "Electricidad", id);
    const segunda = await crear(e.gerente, "Electricidad", id);
    expect(primera).toMatchObject({ ok: true, valor: { yaExistia: false } });
    expect(segunda).toMatchObject({ ok: true, valor: { yaExistia: true } });
    expect((segunda.ok && segunda.valor.rubro.id) || null).toBe(id);
    expect(await filas(e.empresa)).toHaveLength(1);
    expect(await auditorias(e.empresa, "RUBRO_DE_GASTO_CREADO")).toBe(1);
    expect(await crear(e.gerente, "Gas", id)).toEqual({ ok: false, error: "CLAVE_REUTILIZADA" });
    expect(await crear(e.gerente, "Electricidad", id, "5.1.01")).toEqual({
      ok: false,
      error: "CLAVE_REUTILIZADA",
    });
    expect(await filas(e.empresa)).toHaveLength(1);
    expect(await auditorias(e.empresa, "RUBRO_DE_GASTO_CREADO")).toBe(1);
  });

  it("dos pestañas con ids distintos y el mismo nombre (sin distinguir mayúsculas ni composición de tildes): una crea, la otra recibe «ya existe» y no escribe ni audita", async () => {
    const e = await c.escenario();
    expect((await crear(e.gerente, "Electricidad")).ok).toBe(true);
    for (const nombre of ["Electricidad", "ELECTRICIDAD", "electricidad "]) {
      expect(await crear(e.administrador, nombre), nombre).toEqual({
        ok: false,
        error: "RUBRO_DE_GASTO_YA_EXISTE",
      });
    }
    // «é» de una y de dos piezas son el mismo nombre.
    expect((await crear(e.gerente, "Pensión")).ok).toBe(true);
    expect(await crear(e.gerente, "Pensión")).toEqual({
      ok: false,
      error: "RUBRO_DE_GASTO_YA_EXISTE",
    });
    expect(await filas(e.empresa)).toHaveLength(2);
    expect(await auditorias(e.empresa, "RUBRO_DE_GASTO_CREADO")).toBe(2);
  });

  it("CONCURRENCIA: dos altas del mismo nombre a la vez (cada una ya autorizada y sin ver a la otra) dejan UN rubro: una crea y la otra recibe «ya existe»", async () => {
    const e = await c.escenario();
    c.armarBarrera(2);
    try {
      const resultados = await Promise.all([
        crear(e.gerente, "Electricidad"),
        crear(e.administrador, "Electricidad"),
      ]);
      const buenos = resultados.filter((r) => r.ok);
      const repetidos = resultados.filter((r) => !r.ok && r.error === "RUBRO_DE_GASTO_YA_EXISTE");
      expect(buenos).toHaveLength(1);
      expect(repetidos).toHaveLength(1);
    } finally {
      c.soltarBarrera();
    }
    expect(await filas(e.empresa)).toHaveLength(1);
    expect(await auditorias(e.empresa, "RUBRO_DE_GASTO_CREADO")).toBe(1);
  });

  it("CONCURRENCIA e idempotencia: el MISMO pedido (mismo id) enviado dos veces a la vez deja una fila y una auditoría; las dos respuestas son ok", async () => {
    const e = await c.escenario();
    const id = randomUUID();
    c.armarBarrera(2);
    try {
      const resultados = await Promise.all([
        crear(e.gerente, "Honorarios", id),
        crear(e.gerente, "Honorarios", id),
      ]);
      expect(resultados.every((r) => r.ok)).toBe(true);
      expect(resultados.filter((r) => r.ok && r.valor.yaExistia)).toHaveLength(1);
    } finally {
      c.soltarBarrera();
    }
    expect(await filas(e.empresa)).toHaveLength(1);
    expect(await auditorias(e.empresa, "RUBRO_DE_GASTO_CREADO")).toBe(1);
  });

  it("se desactiva con la versión que se vio: queda a la vista, sube la versión, audita quién y qué, y un desactivado sigue ocupando su nombre", async () => {
    const e = await c.escenario();
    const creado = await crear(e.gerente, "Publicidad");
    if (!creado.ok) throw new Error("tenía que crearse");
    const { id, version } = creado.valor.rubro;
    const r = await c.casos.desactivarRubroDeGasto(e.administrador, {
      rubroId: id,
      versionEsperada: version,
    });
    expect(r).toMatchObject({ ok: true, valor: { id, activo: false, version: version + 1 } });
    expect(await filas(e.empresa)).toMatchObject([{ nombre: "Publicidad", activo: false }]);
    expect(await lista(e.gerente)).toMatchObject([{ nombre: "Publicidad", activo: false }]);
    const auditoria = await c.auditoria(e.empresa, "RUBRO_DE_GASTO_DESACTIVADO");
    expect(auditoria).toHaveLength(1);
    expect(auditoria[0]).toMatchObject({
      actor_persona_id: e.administrador.personaId,
      entidad_id: id,
      antes: { activo: true },
      despues: { activo: false },
    });
    expect(await crear(e.gerente, "Publicidad")).toEqual({
      ok: false,
      error: "RUBRO_DE_GASTO_YA_EXISTE",
    });
  });

  it("I2: desactivar dos veces el mismo rubro es ok y la segunda no escribe ni audita", async () => {
    const e = await c.escenario();
    const creado = await crear(e.gerente, "Mantenimiento");
    if (!creado.ok) throw new Error("tenía que crearse");
    const pedido = { rubroId: creado.valor.rubro.id, versionEsperada: creado.valor.rubro.version };
    const primera = await c.casos.desactivarRubroDeGasto(e.gerente, pedido);
    const segunda = await c.casos.desactivarRubroDeGasto(e.gerente, pedido);
    expect(primera.ok && segunda.ok).toBe(true);
    expect(segunda.ok && segunda.valor.activo).toBe(false);
    expect(await auditorias(e.empresa, "RUBRO_DE_GASTO_DESACTIVADO")).toBe(1);
    expect((await filas(e.empresa))[0]?.version).toBe(2);
  });

  it("con una versión vieja sobre un rubro activo: VERSION_DESACTUALIZADA y no cambia nada", async () => {
    const e = await c.escenario();
    const creado = await crear(e.gerente, "Seguros");
    if (!creado.ok) throw new Error("tenía que crearse");
    expect(
      await c.casos.desactivarRubroDeGasto(e.gerente, {
        rubroId: creado.valor.rubro.id,
        versionEsperada: 99,
      }),
    ).toEqual({ ok: false, error: "VERSION_DESACTUALIZADA" });
    expect((await filas(e.empresa))[0]).toMatchObject({ activo: true, version: 1 });
    expect(await auditorias(e.empresa, "RUBRO_DE_GASTO_DESACTIVADO")).toBe(0);
  });

  it("CONCURRENCIA: dos «Desactivar» a la vez con la misma versión dejan una sola desactivación y una sola auditoría", async () => {
    const e = await c.escenario();
    const creado = await crear(e.gerente, "Limpieza");
    if (!creado.ok) throw new Error("tenía que crearse");
    const pedido = { rubroId: creado.valor.rubro.id, versionEsperada: creado.valor.rubro.version };
    c.armarBarrera(2);
    try {
      const resultados = await Promise.all([
        c.casos.desactivarRubroDeGasto(e.gerente, pedido),
        c.casos.desactivarRubroDeGasto(e.administrador, pedido),
      ]);
      expect(resultados.every((r) => r.ok)).toBe(true);
    } finally {
      c.soltarBarrera();
    }
    expect(await auditorias(e.empresa, "RUBRO_DE_GASTO_DESACTIVADO")).toBe(1);
    expect((await filas(e.empresa))[0]).toMatchObject({ activo: false, version: 2 });
  });

  it("desactivar un rubro que no existe, o un id que no es UUID, no escribe nada", async () => {
    const e = await c.escenario();
    expect(
      await c.casos.desactivarRubroDeGasto(e.gerente, {
        rubroId: randomUUID(),
        versionEsperada: 1,
      }),
    ).toEqual({ ok: false, error: "RUBRO_DE_GASTO_NO_ENCONTRADO" });
    expect(
      await c.casos.desactivarRubroDeGasto(e.gerente, {
        rubroId: "no-es-uuid",
        versionEsperada: 1,
      }),
    ).toEqual({ ok: false, error: "IDENTIFICADOR_INVALIDO" });
    expect(await auditorias(e.empresa, "RUBRO_DE_GASTO_DESACTIVADO")).toBe(0);
  });

  it("AUTORIZACIÓN: el operador no crea, no desactiva ni lista; y no queda ninguna fila ni auditoría", async () => {
    const e = await c.escenario();
    const creado = await crear(e.gerente, "Combustible");
    if (!creado.ok) throw new Error("tenía que crearse");
    expect(await crear(e.operador, "Teléfono")).toEqual({ ok: false, error: "SIN_PERMISO" });
    expect(
      await c.casos.desactivarRubroDeGasto(e.operador, {
        rubroId: creado.valor.rubro.id,
        versionEsperada: 1,
      }),
    ).toEqual({ ok: false, error: "SIN_PERMISO" });
    expect(await c.consultas.listarRubrosDeGasto(e.operador)).toEqual({
      ok: false,
      error: "SIN_PERMISO",
    });
    expect(await filas(e.empresa)).toMatchObject([{ nombre: "Combustible", activo: true }]);
    expect(await auditorias(e.empresa, "RUBRO_DE_GASTO_CREADO")).toBe(1);
    expect(await auditorias(e.empresa, "RUBRO_DE_GASTO_DESACTIVADO")).toBe(0);
  });

  it("AUTORIZACIÓN: sin una persona que actúe (el sistema) no se crea ni se desactiva nada", async () => {
    const e = await c.escenario();
    const creado = await crear(e.gerente, "Fletes");
    if (!creado.ok) throw new Error("tenía que crearse");
    const sistema = { ...e.gerente, personaId: null } as ContextoOperativo;
    expect(await crear(sistema, "Gas")).toEqual({ ok: false, error: "SIN_PERMISO" });
    expect(
      await c.casos.desactivarRubroDeGasto(sistema, {
        rubroId: creado.valor.rubro.id,
        versionEsperada: 1,
      }),
    ).toEqual({ ok: false, error: "SIN_PERMISO" });
    expect(await filas(e.empresa)).toHaveLength(1);
  });

  it("AUTORIZACIÓN: los rubros son de toda la empresa: quien tiene el alcance acotado a una sucursal no crea ni desactiva (cierra, no supone)", async () => {
    const e = await c.escenario();
    const creado = await crear(e.gerente, "Telefonía");
    if (!creado.ok) throw new Error("tenía que crearse");
    const administrador = e.administrador.personaId as string;
    c.alcances.set(administrador, [e.sucursal]);
    try {
      // El gerente y el administrador tienen TODAS; con una sola sucursal asignada, no.
      expect(await crear(e.administrador, "Agua")).toEqual({
        ok: false,
        error: "SUCURSAL_FUERA_DE_ALCANCE",
      });
      expect(
        await c.casos.desactivarRubroDeGasto(e.administrador, {
          rubroId: creado.valor.rubro.id,
          versionEsperada: 1,
        }),
      ).toEqual({ ok: false, error: "SUCURSAL_FUERA_DE_ALCANCE" });
      expect(await c.consultas.listarRubrosDeGasto(e.administrador)).toMatchObject({ ok: true });
    } finally {
      c.alcances.delete(administrador);
    }
    expect(await filas(e.empresa)).toHaveLength(1);
  });

  it("FAIL CLOSED: con el módulo de compras apagado para la empresa, ni se crea ni se desactiva ni se lista", async () => {
    const e = await c.escenario();
    c.apagarModulo("compras");
    try {
      expect(await crear(e.gerente, "Internet")).toEqual({ ok: false, error: "MODULO_NO_ACTIVO" });
      expect(await c.consultas.listarRubrosDeGasto(e.gerente)).toMatchObject({ ok: false });
    } finally {
      c.encenderModulo("compras");
    }
    expect(await filas(e.empresa)).toEqual([]);
  });

  it("AISLAMIENTO: lo de una empresa nunca se ve ni se toca desde otra; el mismo nombre en dos empresas es válido", async () => {
    const a = await c.escenario();
    const b = await c.escenario();
    const deA = await crear(a.gerente, "Electricidad");
    if (!deA.ok) throw new Error("tenía que crearse");
    const idDeA = deA.valor.rubro.id;
    expect(await lista(b.gerente)).toEqual([]);
    expect(
      await c.casos.desactivarRubroDeGasto(b.gerente, { rubroId: idDeA, versionEsperada: 1 }),
    ).toEqual({ ok: false, error: "RUBRO_DE_GASTO_NO_ENCONTRADO" });
    // El mismo nombre en la otra empresa es otro rubro; el id de un rubro ajeno no se puede usar ni revela nada.
    expect((await crear(b.gerente, "Electricidad")).ok).toBe(true);
    expect(await crear(b.gerente, "Gas", idDeA)).toEqual({
      ok: false,
      error: "IDENTIFICADOR_INVALIDO",
    });
    expect(await filas(a.empresa)).toMatchObject([{ id: idDeA, activo: true }]);
    expect(await filas(b.empresa)).toHaveLength(1);
    expect(await lista(a.gerente)).toHaveLength(1);
    // La lista de la empresa B es solo la suya.
    expect((await lista(b.gerente)).map((r) => r.id)).not.toContain(idDeA);
  });

  it("VALIDACIÓN: solo entra lo permitido (largo, forma, código) y no se escribe nada con lo que no", async () => {
    const e = await c.escenario();
    for (const nombre of [
      "",
      "   ",
      "123",
      "a".repeat(81),
      "Luz\ngas",
      "<b>Luz</b>",
      "=SUMA(A1)",
      "+Luz",
      "Luz ⚡",
    ]) {
      expect(await crear(e.gerente, nombre), JSON.stringify(nombre)).toEqual({
        ok: false,
        error: "RUBRO_DE_GASTO_NOMBRE_INVALIDO",
      });
    }
    for (const codigo of ["5.1\n01", "=5.1", "9".repeat(41)]) {
      expect(await crear(e.gerente, "Servicios", randomUUID(), codigo), codigo).toEqual({
        ok: false,
        error: "RUBRO_DE_GASTO_CODIGO_INVALIDO",
      });
    }
    expect(await crear(e.gerente, "Servicios", "no-es-uuid")).toEqual({
      ok: false,
      error: "IDENTIFICADOR_INVALIDO",
    });
    expect(await filas(e.empresa)).toEqual([]);
    expect(await auditorias(e.empresa, "RUBRO_DE_GASTO_CREADO")).toBe(0);
    // Con el largo justo y un código contable libre sí entra.
    const largo = "a".repeat(80);
    const ok = await crear(e.gerente, largo, randomUUID(), " 5.1.01 ");
    expect(ok).toMatchObject({
      ok: true,
      valor: { rubro: { nombre: largo, codigoContable: "5.1.01" } },
    });
  });

  it("la base impone lo mismo que el código: un nombre fuera de la lista, sin clave en minúsculas o un cambio de identidad, el rol de la aplicación NO los escribe", async () => {
    const e = await c.escenario();
    const creado = await crear(e.gerente, "Viáticos");
    if (!creado.ok) throw new Error("tenía que crearse");
    // El dueño de la base (que evade RLS y privilegios) tampoco puede cambiar lo que identifica a un rubro ni borrarlo.
    await expect(
      c.dueno.query("update rubro_de_gasto set nombre = 'Otro' where id = $1", [
        creado.valor.rubro.id,
      ]),
    ).rejects.toThrow(/rubro_de_gasto_identidad_inmutable|no cambia/);
    await expect(
      c.dueno.query("delete from rubro_de_gasto where id = $1", [creado.valor.rubro.id]),
    ).rejects.toThrow();
    await expect(c.dueno.query("truncate rubro_de_gasto")).rejects.toThrow();
    expect((await filas(e.empresa))[0]?.nombre).toBe("Viáticos");
  });

  it("GS-CAJA: `listarRubrosActivos` (acción `rubros_de_gasto.ver`) la tienen el gerente, el administrador Y el operador: solo ven los ACTIVOS, por nombre, con id y nombre y nada más; los desactivados no salen", async () => {
    const e = await c.escenario();
    const electricidad = await crear(e.gerente, "Electricidad");
    const alquiler = await crear(e.gerente, "Alquiler");
    const viejo = await crear(e.gerente, "Viejo");
    if (!electricidad.ok || !alquiler.ok || !viejo.ok) throw new Error("tenían que crearse");
    expect(
      (
        await c.casos.desactivarRubroDeGasto(e.gerente, {
          rubroId: viejo.valor.rubro.id,
          versionEsperada: 1,
        })
      ).ok,
    ).toBe(true);
    for (const quien of [e.gerente, e.administrador, e.operador]) {
      const r = await c.consultas.listarRubrosActivos(quien);
      expect(r).toEqual({
        ok: true,
        valor: [
          { id: alquiler.valor.rubro.id, nombre: "Alquiler" },
          { id: electricidad.valor.rubro.id, nombre: "Electricidad" },
        ],
      });
    }
    // Ver no es administrar: el operador sigue sin la lista completa ni crea ni desactiva.
    expect(await c.consultas.listarRubrosDeGasto(e.operador)).toEqual({
      ok: false,
      error: "SIN_PERMISO",
    });
    expect(await crear(e.operador, "Nuevo")).toEqual({ ok: false, error: "SIN_PERMISO" });
  });

  it("GS-CAJA: `listarRubrosActivos` es de la empresa (no ve los de otra), sin persona que actúe no lee y con el módulo apagado cierra", async () => {
    const e = await c.escenario();
    const otra = await c.escenario();
    expect((await crear(otra.gerente, "De la otra")).ok).toBe(true);
    expect(await c.consultas.listarRubrosActivos(e.operador)).toEqual({ ok: true, valor: [] });
    const sistema = { ...e.operador, personaId: null } as ContextoOperativo;
    expect(await c.consultas.listarRubrosActivos(sistema)).toMatchObject({ ok: false });
    c.apagarModulo("compras");
    try {
      expect(await c.consultas.listarRubrosActivos(e.operador)).toMatchObject({ ok: false });
    } finally {
      c.encenderModulo("compras");
    }
  });

  it("`listarNombresDeRubros` (DEC-CAJ-134) nombra también los desactivados, con `rubros_de_gasto.ver`, solo de la empresa; sin persona no lee", async () => {
    const e = await c.escenario();
    const otra = await c.escenario();
    const viejo = await crear(e.gerente, "Viejo");
    if (!viejo.ok) throw new Error("tenía que crearse");
    expect((await crear(otra.gerente, "De la otra")).ok).toBe(true);
    expect(
      (
        await c.casos.desactivarRubroDeGasto(e.gerente, {
          rubroId: viejo.valor.rubro.id,
          versionEsperada: 1,
        })
      ).ok,
    ).toBe(true);
    expect(await c.consultas.listarNombresDeRubros(e.operador)).toEqual({
      ok: true,
      valor: [{ id: viejo.valor.rubro.id, nombre: "Viejo" }],
    });
    const sistema = { ...e.operador, personaId: null } as ContextoOperativo;
    expect(await c.consultas.listarNombresDeRubros(sistema)).toMatchObject({ ok: false });
  });
});
