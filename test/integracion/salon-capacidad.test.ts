import { afterAll, beforeAll, beforeEach, describe, expect, inject, it, vi } from "vitest";
import {
  COMENSALES_MAXIMOS,
  SILLAS_MAXIMAS_DE_CUENTA,
  SILLAS_MAXIMAS_DE_MESA,
} from "../../src/modulos/salon/dominio/capacidad";
import { montarSalon, type MundoDeSalon } from "./salon-apoyo";
import { nuevaClave, nuevoId, valorDe, type EscenarioDeVentas } from "./ventas-apoyo";

/**
 * Capacidad operativa del salón (dueño, 02/12/2026): la mesa lleva sillas; al abrir la cuenta se piden los comensales (obligatorios, sin valor por defecto); más comensales que sillas avisa y se
 * registra, no bloquea; se pueden corregir mientras la cuenta está abierta (por versión, auditado); al unir mesas se proponen las sumas y quien une las corrige; cambiar de mesa y dividir no
 * pierden ni duplican a nadie; la capacidad es la suma de las sillas de las mesas activas. Con la base real.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

describe.skipIf(base === null)("salón: capacidad operativa", () => {
  let m: MundoDeSalon;
  let e: EscenarioDeVentas;
  let proxima = 0;
  beforeAll(async () => {
    if (base === null) return;
    m = await montarSalon(base);
    e = await m.escenario();
  });
  afterAll(async () => {
    await m.cerrar();
  });
  // El salón es una cuadrícula de 14 × 9 (28 mesas de 2 × 2): una sucursal nueva cada pocas pruebas para no quedarse sin casillas.
  beforeEach(async () => {
    if (proxima > 14) {
      e = await m.escenario();
      proxima = 0;
    }
  });

  /** Una mesa con las sillas que se pida (por defecto 4). `sillas: null` la deja «sin cargar», como las anteriores a la 0128. */
  const mesa = async (sillas: number | null = 4, contexto = e, sucursal = e.sucursal) => {
    const n = ++proxima;
    const id = nuevoId();
    valorDe(
      await m.salon.crearMesa(contexto.gerente, {
        mesaId: id,
        sucursalId: sucursal,
        numero: n,
        forma: "CUADRADA",
        tamano: "CHICA",
        sillas: sillas ?? 4,
        columna: 1 + ((n - 1) % 7) * 2,
        fila: 1 + Math.floor((n - 1) / 7) * 2,
      }),
    );
    if (sillas === null) await m.filas("update mesa set sillas = null where id = $1", [id]);
    return { id, numero: n };
  };
  const abrir = async (mesaId: string, comensales: number, contexto = e.gerente) =>
    m.salon.tomarPedido(contexto, { cuentaId: nuevoId(), mesaId, comensales });
  const conCuenta = async (sillas: number | null, comensales: number) => {
    const mesaDe = await mesa(sillas);
    const r = valorDe(await abrir(mesaDe.id, comensales));
    return { ...mesaDe, cuenta: r.cuentaId };
  };
  const plato = async (cuenta: string) => {
    const lineaId = nuevoId();
    valorDe(
      await m.salon.agregarAlPedido(e.gerente, {
        cuentaId: cuenta,
        lineaId,
        productoId: e.producto,
        opcionIds: [],
        cantidad: "1",
      }),
    );
    return { lineaId };
  };
  const ocupacion = async (cuenta: string) =>
    (
      await m.filas<{
        mesa_id: string;
        comensales: number;
        sillas: number | null;
        excede: boolean;
        version: number;
      }>(
        "select mesa_id, comensales, sillas, excede, version from ocupacion_de_mesa where cuenta_id = $1",
        [cuenta],
      )
    )[0];
  const unir = (
    destino: string,
    origen: string,
    extra: Readonly<{ sillas?: number; comensales?: number }> = {},
    unionId = nuevoId(),
    clave = nuevaClave(),
  ) =>
    m.salon.unirMesas(e.gerente, {
      sucursalDeTrabajo: e.sucursal,
      unionId,
      cuentaDestinoId: destino,
      cuentaOrigenId: origen,
      clave,
      ...extra,
    });
  const capacidad = async () =>
    valorDe(await m.consultasDeSalon.capacidadDelSalon(e.gerente, { sucursalId: e.sucursal }));

  it("la mesa pide sillas de 1 a 40 al crearla y al editarla, y la edición queda auditada con antes y después", async () => {
    const id = nuevoId();
    const datos = {
      mesaId: id,
      sucursalId: e.sucursal,
      numero: 91,
      forma: "REDONDA",
      tamano: "MEDIANA",
      columna: 12,
      fila: 7,
    };
    for (const sillas of [0, SILLAS_MAXIMAS_DE_MESA + 1, 2.5, -1]) {
      expect(await m.salon.crearMesa(e.gerente, { ...datos, sillas })).toEqual({
        ok: false,
        error: "SILLAS_INVALIDAS",
      });
    }
    expect(await m.contar("select count(*) as n from mesa where id = $1", [id])).toBe(0);
    const creada = valorDe(await m.salon.crearMesa(e.gerente, { ...datos, sillas: 6 }));
    expect(creada).toMatchObject({ version: 1, yaExistia: false });
    expect(valorDe(await m.salon.crearMesa(e.gerente, { ...datos, sillas: 6 })).yaExistia).toBe(
      true,
    );
    expect(await m.salon.crearMesa(e.gerente, { ...datos, sillas: 7 })).toEqual({
      ok: false,
      error: "MESA_ID_EN_USO",
    });
    const antes = (await m.auditoria(e.empresa, "MESA_EDITADA")).length;
    const editada = valorDe(
      await m.salon.editarMesa(e.gerente, { ...datos, sillas: 8, versionEsperada: 1 }),
    );
    expect(editada).toMatchObject({ version: 2, yaExistia: false });
    const audit = (await m.auditoria(e.empresa, "MESA_EDITADA")).slice(antes);
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ antes: { sillas: 6 }, despues: { sillas: 8 } });
    expect(valorDe(await m.salon.editarMesa(e.gerente, { ...datos, sillas: 8 })).yaExistia).toBe(
      true,
    );
    expect(await m.salon.editarMesa(e.gerente, { ...datos, sillas: 0 })).toEqual({
      ok: false,
      error: "SILLAS_INVALIDAS",
    });
  });

  it("el operador no carga sillas: crear y editar mesas sigue siendo del gerente y el administrador", async () => {
    const r = await m.salon.crearMesa(e.operador, {
      mesaId: nuevoId(),
      sucursalId: e.sucursal,
      numero: 92,
      forma: "REDONDA",
      tamano: "CHICA",
      columna: 13,
      fila: 5,
      sillas: 4,
    });
    expect(r.ok).toBe(false);
  });

  it("la base repite los rangos: sillas de 1 a 40, comensales de 1 a 99 y sillas de la cuenta de 1 a 99", async () => {
    const a = await conCuenta(4, 2);
    for (const malo of [0, SILLAS_MAXIMAS_DE_MESA + 1]) {
      await expect(
        m.filas("update mesa set sillas = $2 where id = $1", [a.id, malo]),
      ).rejects.toMatchObject({
        constraint: "mesa_sillas_ck",
      });
    }
    for (const malo of [0, COMENSALES_MAXIMOS + 1]) {
      await expect(
        m.filas("update ocupacion_de_mesa set comensales = $2 where cuenta_id = $1", [
          a.cuenta,
          malo,
        ]),
      ).rejects.toMatchObject({ constraint: "ocupacion_comensales_ck" });
    }
    for (const malo of [0, SILLAS_MAXIMAS_DE_CUENTA + 1]) {
      await expect(
        m.filas("update ocupacion_de_mesa set sillas = $2 where cuenta_id = $1", [a.cuenta, malo]),
      ).rejects.toMatchObject({ constraint: "ocupacion_sillas_ck" });
    }
    await expect(
      m.filas("delete from ocupacion_de_mesa where cuenta_id = $1", [a.cuenta]),
    ).rejects.toBeDefined();
  });

  it("tomar pedido pide comensales de 1 a 99 ANTES de abrir nada, y guarda comensales y sillas de la mesa en la misma transacción", async () => {
    const mesaDe = await mesa(6);
    const cuentas = await m.contar("select count(*) as n from cuenta_consumo", []);
    for (const comensales of [0, COMENSALES_MAXIMOS + 1, 2.5, -1]) {
      expect(await abrir(mesaDe.id, comensales)).toEqual({
        ok: false,
        error: "COMENSALES_INVALIDOS",
      });
    }
    expect(await m.contar("select count(*) as n from cuenta_consumo", [])).toBe(cuentas);
    const antes = (await m.auditoria(e.empresa, "PEDIDO_TOMADO")).length;
    const r = valorDe(await abrir(mesaDe.id, 4));
    expect(r).toMatchObject({ yaExistia: false, comensales: 4, sillas: 6, excedeLasSillas: false });
    expect(await ocupacion(r.cuentaId)).toMatchObject({
      mesa_id: mesaDe.id,
      comensales: 4,
      sillas: 6,
      excede: false,
      version: 1,
    });
    const audit = (await m.auditoria(e.empresa, "PEDIDO_TOMADO")).slice(antes);
    expect(audit[0]).toMatchObject({ despues: { comensales: 4, sillas: 6, excede: false } });
  });

  it("más comensales que sillas AVISA y queda registrado, pero no bloquea; sin sillas cargadas no se puede decir", async () => {
    const chica = await mesa(2);
    const r = valorDe(await abrir(chica.id, 5));
    expect(r).toMatchObject({ comensales: 5, sillas: 2, excedeLasSillas: true });
    expect(await ocupacion(r.cuentaId)).toMatchObject({ excede: true });
    const sinSillas = await mesa(null);
    const s = valorDe(await abrir(sinSillas.id, 30));
    expect(s).toMatchObject({ comensales: 30, sillas: null, excedeLasSillas: false });
    expect(await ocupacion(s.cuentaId)).toMatchObject({ sillas: null, excede: false });
    expect((await capacidad()).mesasSinSillas).toBeGreaterThanOrEqual(1);
  });

  it("dos mozos a la vez en la misma mesa libre: una sola cuenta y una sola ocupación, con los comensales del primero", async () => {
    const mesaDe = await mesa(4);
    const [uno, otro] = await Promise.all([
      abrir(mesaDe.id, 3),
      abrir(mesaDe.id, 6, e.administrador),
    ]);
    const a = valorDe(uno);
    const b = valorDe(otro);
    expect(a.cuentaId).toBe(b.cuentaId);
    expect([a.yaExistia, b.yaExistia].sort()).toEqual([false, true]);
    expect(a.comensales).toBe(b.comensales);
    expect(
      await m.contar("select count(*) as n from ocupacion_de_mesa where mesa_id = $1", [mesaDe.id]),
    ).toBe(1);
    // Repetir con la misma clave y otros comensales devuelve lo que ya había y no escribe.
    const claveDeLaCuenta = a.cuentaId;
    const repetido = valorDe(
      await m.salon.tomarPedido(e.gerente, {
        cuentaId: claveDeLaCuenta,
        mesaId: mesaDe.id,
        comensales: 9,
      }),
    );
    expect(repetido).toMatchObject({ yaExistia: true, comensales: a.comensales });
    expect((await ocupacion(a.cuentaId))?.version).toBe(1);
  });

  it("I20: corregir los comensales con el mismo número no escribe ni audita y devuelve yaExistia; dos correcciones a la vez dejan una sola", async () => {
    const c = await conCuenta(4, 3);
    const audAntes = (await m.auditoria(e.empresa, "COMENSALES_CORREGIDOS")).length;
    const igual = valorDe(
      await m.salon.corregirComensales(e.gerente, { cuentaId: c.cuenta, comensales: 3 }),
    );
    expect(igual).toMatchObject({ yaExistia: true, version: 1, comensales: 3 });
    expect((await m.auditoria(e.empresa, "COMENSALES_CORREGIDOS")).length).toBe(audAntes);

    const corregida = valorDe(
      await m.salon.corregirComensales(e.operador, {
        cuentaId: c.cuenta,
        comensales: 5,
        versionEsperada: 1,
      }),
    );
    expect(corregida).toMatchObject({
      yaExistia: false,
      version: 2,
      comensales: 5,
      excedeLasSillas: true,
    });
    const audit = (await m.auditoria(e.empresa, "COMENSALES_CORREGIDOS")).slice(audAntes);
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      antes: { comensales: 3, excede: false },
      despues: { comensales: 5, excede: true },
    });
    // Con una versión vieja se rechaza sin escribir (y con el mismo número, es lo mismo que ya hay).
    expect(
      await m.salon.corregirComensales(e.gerente, {
        cuentaId: c.cuenta,
        comensales: 2,
        versionEsperada: 1,
      }),
    ).toEqual({ ok: false, error: "VERSION_DESACTUALIZADA" });
    expect(
      valorDe(
        await m.salon.corregirComensales(e.gerente, {
          cuentaId: c.cuenta,
          comensales: 5,
          versionEsperada: 1,
        }),
      ).yaExistia,
    ).toBe(true);
    expect((await ocupacion(c.cuenta))?.comensales).toBe(5);

    // Dos correcciones a la vez con la misma versión: gana una, la otra se rechaza.
    const [x, y] = await Promise.all([
      m.salon.corregirComensales(e.gerente, {
        cuentaId: c.cuenta,
        comensales: 6,
        versionEsperada: 2,
      }),
      m.salon.corregirComensales(e.administrador, {
        cuentaId: c.cuenta,
        comensales: 7,
        versionEsperada: 2,
      }),
    ]);
    const resultados = [x, y];
    expect(resultados.filter((r) => r.ok)).toHaveLength(1);
    expect(resultados.filter((r) => !r.ok)).toEqual([
      { ok: false, error: "VERSION_DESACTUALIZADA" },
    ]);
    expect((await ocupacion(c.cuenta))?.version).toBe(3);
  });

  it("corregir valida el número antes de leer nada y solo vale para una cuenta de mesa abierta", async () => {
    const c = await conCuenta(4, 2);
    for (const comensales of [0, COMENSALES_MAXIMOS + 1, 1.5]) {
      expect(
        await m.salon.corregirComensales(e.gerente, { cuentaId: c.cuenta, comensales }),
      ).toEqual({
        ok: false,
        error: "COMENSALES_INVALIDOS",
      });
    }
    expect(
      await m.salon.corregirComensales(e.gerente, { cuentaId: "no-es-un-id", comensales: 2 }),
    ).toEqual({ ok: false, error: "IDENTIFICADOR_INVALIDO" });
    expect(
      await m.salon.corregirComensales(e.gerente, { cuentaId: nuevoId(), comensales: 2 }),
    ).toEqual({ ok: false, error: "CUENTA_NO_ENCONTRADA" });
    // Una cuenta que no es de una mesa (la del mostrador) no tiene comensales.
    const ajena = nuevoId();
    valorDe(await m.casos.abrirCuenta(e.gerente, { cuentaId: ajena, sucursalId: e.sucursal }));
    expect(await m.salon.corregirComensales(e.gerente, { cuentaId: ajena, comensales: 2 })).toEqual(
      {
        ok: false,
        error: "CUENTA_NO_ES_DE_MESA",
      },
    );
    // Liberada (anulada) ya no se corrige.
    valorDe(await m.salon.liberarMesa(e.gerente, { cuentaId: c.cuenta }));
    expect(
      await m.salon.corregirComensales(e.gerente, { cuentaId: c.cuenta, comensales: 3 }),
    ).toEqual({
      ok: false,
      error: "CUENTA_NO_ABIERTA",
    });
  });

  it("otra empresa no ve ni corrige la cuenta, y el aislamiento de la ocupación lo repite la base", async () => {
    const c = await conCuenta(4, 2);
    const otra = await m.escenario();
    expect(
      await m.salon.corregirComensales(otra.gerente, { cuentaId: c.cuenta, comensales: 3 }),
    ).toEqual({ ok: false, error: "CUENTA_NO_ENCONTRADA" });
    // La sucursal de otra empresa es indistinguible de una vacía: no se ve nada de ella.
    expect(
      await m.consultasDeSalon.capacidadDelSalon(otra.gerente, { sucursalId: e.sucursal }),
    ).toMatchObject({ ok: true, valor: { sillas: 0, comensales: 0, mesas: [] } });
    expect((await ocupacion(c.cuenta))?.comensales).toBe(2);
  });

  it("una cuenta abierta antes de la migración (sin ocupación) la recibe al corregir, con las sillas de su mesa", async () => {
    const mesaDe = await mesa(6);
    const cuenta = nuevoId();
    valorDe(
      await m.casos.abrirCuenta(e.gerente, {
        cuentaId: cuenta,
        sucursalId: e.sucursal,
        ancla: { tipo: "salon.mesa", id: mesaDe.id },
        etiqueta: `Mesa ${mesaDe.numero}`,
      }),
    );
    expect(await ocupacion(cuenta)).toBeUndefined();
    expect(valorDe(await abrir(mesaDe.id, 2)).comensales).toBeNull();
    const registrada = valorDe(
      await m.salon.corregirComensales(e.gerente, { cuentaId: cuenta, comensales: 4 }),
    );
    expect(registrada).toMatchObject({ yaExistia: false, version: 1, comensales: 4, sillas: 6 });
    expect(await ocupacion(cuenta)).toMatchObject({ comensales: 4, sillas: 6 });
    expect(
      (await m.auditoria(e.empresa, "COMENSALES_REGISTRADOS")).some((a) => a.entidad_id === cuenta),
    ).toBe(true);
  });

  it("unir propone la suma de sillas y comensales, la corrección de quien une manda, y lo sumado queda registrado", async () => {
    const a = await conCuenta(4, 4);
    const b = await conCuenta(2, 2);
    await plato(a.cuenta);
    await plato(b.cuenta);
    const r = valorDe(await unir(a.cuenta, b.cuenta));
    expect(r).toMatchObject({ yaExistia: false, comensales: 6, sillas: 6, excedeLasSillas: false });
    expect(await ocupacion(a.cuenta)).toMatchObject({
      mesa_id: a.id,
      comensales: 6,
      sillas: 6,
      version: 2,
    });
    const guardada = (
      await m.filas<Record<string, number>>(
        "select sillas_sumadas, comensales_sumados, sillas_resultantes, comensales_resultantes from union_de_mesas where cuenta_destino_id = $1",
        [a.cuenta],
      )
    )[0];
    expect(guardada).toEqual({
      sillas_sumadas: 6,
      comensales_sumados: 6,
      sillas_resultantes: 6,
      comensales_resultantes: 6,
    });

    const c = await conCuenta(4, 4);
    const d = await conCuenta(4, 3);
    await plato(c.cuenta);
    await plato(d.cuenta);
    const corregida = valorDe(await unir(c.cuenta, d.cuenta, { sillas: 6, comensales: 9 }));
    expect(corregida).toMatchObject({ comensales: 9, sillas: 6, excedeLasSillas: true });
    expect(await ocupacion(c.cuenta)).toMatchObject({ comensales: 9, sillas: 6, excede: true });
    const suma = (
      await m.filas<Record<string, number>>(
        "select sillas_sumadas, comensales_sumados, sillas_resultantes, comensales_resultantes from union_de_mesas where cuenta_destino_id = $1",
        [c.cuenta],
      )
    )[0];
    expect(suma).toEqual({
      sillas_sumadas: 8,
      comensales_sumados: 7,
      sillas_resultantes: 6,
      comensales_resultantes: 9,
    });
    const audit = (await m.auditoria(e.empresa, "MESAS_UNIDAS")).find(
      (x) =>
        x.entidad !== undefined &&
        (x.despues as { cuentaDestinoId?: string }).cuentaDestinoId === c.cuenta,
    );
    expect(audit?.despues).toMatchObject({
      sillasSumadas: 8,
      comensalesSumados: 7,
      comensales: 9,
      sillas: 6,
      excede: true,
    });
  });

  it("unir rechaza una corrección fuera de rango o una suma que no entra, sin escribir nada", async () => {
    const a = await conCuenta(4, 4);
    const b = await conCuenta(4, 4);
    await plato(a.cuenta);
    await plato(b.cuenta);
    for (const extra of [{ sillas: 0 }, { sillas: 100 }, { comensales: 0 }, { comensales: 100 }]) {
      const r = await unir(a.cuenta, b.cuenta, extra);
      expect(r.ok).toBe(false);
    }
    expect(
      await m.contar("select count(*) as n from union_de_mesas where cuenta_destino_id = $1", [
        a.cuenta,
      ]),
    ).toBe(0);
    expect((await ocupacion(a.cuenta))?.comensales).toBe(4);
    const grande = await conCuenta(40, 60);
    const otra = await conCuenta(40, 60);
    await plato(grande.cuenta);
    await plato(otra.cuenta);
    expect(await unir(grande.cuenta, otra.cuenta)).toEqual({
      ok: false,
      error: "COMENSALES_INVALIDOS",
    });
    expect(valorDe(await unir(grande.cuenta, otra.cuenta, { comensales: 99 })).comensales).toBe(99);
    // Tres mesas de 40 sillas: la suma de las dos primeras entra (80) y la tercera pasa el tope de 99.
    const tercera = await conCuenta(40, 5);
    await plato(tercera.cuenta);
    expect(await unir(grande.cuenta, tercera.cuenta)).toEqual({
      ok: false,
      error: "SILLAS_INVALIDAS",
    });
    expect(
      valorDe(await unir(grande.cuenta, tercera.cuenta, { sillas: 99, comensales: 99 })).sillas,
    ).toBe(99);
  });

  it("repetir la unión no vuelve a sumar (misma clave: yaExistia), y la unión encadenada acumula", async () => {
    const a = await conCuenta(4, 4);
    const b = await conCuenta(2, 2);
    const c = await conCuenta(2, 1);
    await plato(a.cuenta);
    await plato(b.cuenta);
    await plato(c.cuenta);
    const unionId = nuevoId();
    const clave = nuevaClave();
    valorDe(await unir(a.cuenta, b.cuenta, {}, unionId, clave));
    const otra = valorDe(await unir(a.cuenta, b.cuenta, {}, unionId, clave));
    expect(otra).toMatchObject({ yaExistia: true, comensales: 6, sillas: 6 });
    expect((await ocupacion(a.cuenta))?.version).toBe(2);
    const encadenada = valorDe(await unir(a.cuenta, c.cuenta));
    expect(encadenada).toMatchObject({ comensales: 7, sillas: 8 });
  });

  it("la capacidad suma las sillas de las mesas activas y la ocupación cuenta una sola vez a la mesa unida y a la dividida", async () => {
    const e2 = await m.escenario();
    const solo = async (sillas: number | null) => {
      const n = ++proxima;
      const id = nuevoId();
      valorDe(
        await m.salon.crearMesa(e2.gerente, {
          mesaId: id,
          sucursalId: e2.sucursal,
          numero: n,
          forma: "CUADRADA",
          tamano: "CHICA",
          sillas: sillas ?? 4,
          columna: 1 + ((n - 1) % 7) * 2,
          fila: 1 + Math.floor((n - 1) / 7) * 2,
        }),
      );
      if (sillas === null) await m.filas("update mesa set sillas = null where id = $1", [id]);
      return id;
    };
    // Sin mesas: capacidad cero y sin porcentaje.
    const consultar = async () =>
      valorDe(await m.consultasDeSalon.capacidadDelSalon(e2.gerente, { sucursalId: e2.sucursal }));
    expect(await consultar()).toMatchObject({
      sillas: 0,
      comensales: 0,
      porcentaje: null,
      mesasSinSillas: 0,
    });
    const m1 = await solo(4);
    const m2 = await solo(2);
    const m3 = await solo(6);
    const m4 = await solo(null);
    const desactivada = await solo(8);
    valorDe(await m.salon.desactivarMesa(e2.gerente, { mesaId: desactivada }));
    const abrirEn = async (mesaId: string, comensales: number) =>
      valorDe(await m.salon.tomarPedido(e2.gerente, { cuentaId: nuevoId(), mesaId, comensales }))
        .cuentaId;
    const platoEn = async (cuenta: string) => {
      const lineaId = nuevoId();
      valorDe(
        await m.salon.agregarAlPedido(e2.gerente, {
          cuentaId: cuenta,
          lineaId,
          productoId: e2.producto,
          opcionIds: [],
          cantidad: "1",
        }),
      );
      return { lineaId };
    };
    let c = await consultar();
    expect(c).toMatchObject({ sillas: 12, mesasSinSillas: 1, comensales: 0, porcentaje: 0 });
    const c1 = await abrirEn(m1, 4);
    const c2 = await abrirEn(m2, 3);
    const c3 = await abrirEn(m3, 2);
    c = await consultar();
    expect(c).toMatchObject({ sillas: 12, comensales: 9, porcentaje: 75 });
    expect(c.mesas.find((x) => x.mesaId === m2)).toMatchObject({
      comensales: 3,
      excedeLasSillas: true,
    });
    expect(c.mesas.find((x) => x.mesaId === m4)).toMatchObject({ sillas: null, cuentaId: null });
    expect(c.mesas.some((x) => x.mesaId === desactivada)).toBe(false);

    // Unir m2 con m1: los 3 comensales de m2 pasan a la cuenta de m1; la reserva de m2 no suma de nuevo.
    await platoEn(c1);
    await platoEn(c2);
    valorDe(
      await m.salon.unirMesas(e2.gerente, {
        sucursalDeTrabajo: e2.sucursal,
        unionId: nuevoId(),
        cuentaDestinoId: c1,
        cuentaOrigenId: c2,
        clave: nuevaClave(),
      }),
    );
    c = await consultar();
    expect(c.comensales).toBe(9);
    // Dividir m3: los comensales quedan en la cuenta madre y las hijas no suman.
    const l1 = await platoEn(c3);
    const l2 = await platoEn(c3);
    // Dividir exige todo enviado a cocina.
    valorDe(
      await m.salon.enviarACocina(e2.gerente, {
        envioId: nuevoId(),
        cuentaId: c3,
        claveIdempotencia: nuevaClave(),
      }),
    );
    valorDe(
      await m.salon.dividirCuenta(e2.gerente, {
        divisionId: nuevoId(),
        cuentaId: c3,
        partes: 2,
        asignaciones: [
          { lineaId: l1.lineaId, forma: "ENTERO", parte: 1 },
          { lineaId: l2.lineaId, forma: "ENTERO", parte: 2 },
        ],
        sucursalDeTrabajo: e2.sucursal,
      }),
    );
    c = await consultar();
    expect(c.comensales).toBe(9);
    expect(c.porcentaje).toBe(75);
  });

  it("cambiar de mesa conserva los comensales, toma las sillas de la mesa nueva, recalcula el exceso y lo audita", async () => {
    const origen = await conCuenta(6, 5);
    const chica = await mesa(2);
    const grande = await mesa(8);
    const antes = (await m.auditoria(e.empresa, "MESA_CAMBIADA")).length;
    const r = valorDe(
      await m.salon.cambiarDeMesa(e.gerente, { cuentaId: origen.cuenta, mesaDestinoId: chica.id }),
    );
    expect(r).toEqual({ yaExistia: false, excedeLasSillas: true });
    expect(await ocupacion(origen.cuenta)).toMatchObject({
      mesa_id: chica.id,
      comensales: 5,
      sillas: 2,
      excede: true,
    });
    const audit = (await m.auditoria(e.empresa, "MESA_CAMBIADA")).slice(antes);
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      antes: { comensales: 5, sillas: 6, excede: false },
      despues: { comensales: 5, sillas: 2, excede: true },
    });
    // Repetir al mismo destino no cambia nada ni audita.
    const repetido = valorDe(
      await m.salon.cambiarDeMesa(e.gerente, { cuentaId: origen.cuenta, mesaDestinoId: chica.id }),
    );
    expect(repetido).toEqual({ yaExistia: true, excedeLasSillas: true });
    expect((await m.auditoria(e.empresa, "MESA_CAMBIADA")).length).toBe(antes + 1);
    const ida = valorDe(
      await m.salon.cambiarDeMesa(e.gerente, { cuentaId: origen.cuenta, mesaDestinoId: grande.id }),
    );
    expect(ida).toEqual({ yaExistia: false, excedeLasSillas: false });
    expect(await ocupacion(origen.cuenta)).toMatchObject({
      mesa_id: grande.id,
      sillas: 8,
      excede: false,
    });
  });

  it("cambiar de mesa una cuenta que ya recibió una unión conserva las sillas de la unión", async () => {
    const a = await conCuenta(4, 4);
    const b = await conCuenta(2, 2);
    await plato(a.cuenta);
    await plato(b.cuenta);
    valorDe(await unir(a.cuenta, b.cuenta));
    const libre = await mesa(10);
    valorDe(
      await m.salon.cambiarDeMesa(e.gerente, { cuentaId: a.cuenta, mesaDestinoId: libre.id }),
    );
    expect(await ocupacion(a.cuenta)).toMatchObject({
      mesa_id: libre.id,
      comensales: 6,
      sillas: 6,
    });
  });

  it("cambiar de mesa y corregir comensales a la vez: gana uno y el otro se rechaza o se aplica sobre lo ya cambiado, nunca queda a medias", async () => {
    const c = await conCuenta(4, 3);
    const destino = await mesa(5);
    const [cambio, correccion] = await Promise.all([
      m.salon.cambiarDeMesa(e.gerente, { cuentaId: c.cuenta, mesaDestinoId: destino.id }),
      m.salon.corregirComensales(e.administrador, { cuentaId: c.cuenta, comensales: 7 }),
    ]);
    expect(cambio.ok).toBe(true);
    expect(correccion.ok).toBe(true);
    // Las dos se aplicaron en orden (la cuenta está bloqueada): mesa nueva con sus sillas y los comensales corregidos.
    expect(await ocupacion(c.cuenta)).toMatchObject({
      mesa_id: destino.id,
      comensales: 7,
      sillas: 5,
      excede: true,
    });
  });
});
