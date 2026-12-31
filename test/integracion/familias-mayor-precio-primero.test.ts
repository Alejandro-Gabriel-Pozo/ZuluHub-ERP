import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { montarCatalogo, valorDe, type EscenarioDeCatalogo } from "./catalogo-apoyo";
import { nombreUnico } from "./unicos";

/**
 * «Mayor precio primero» de una familia (0169, DEC-CAT-039), contra una base real y por el caso de uso de verdad (`editarFamilia`). Críticos: repetición (el mismo estado dos veces: sin escribir ni auditar),
 * concurrencia (dos pedidos contrarios con la misma versión: gana uno y el otro recibe el aviso de versión; el mismo estado dos veces a la vez deja un solo cambio), auditoría de quién y qué cambió,
 * permiso y aislamiento por empresa, y que no pise ni sea pisado por los otros interruptores.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });

describe.skipIf(base === null)("familias: «Mayor precio primero»", () => {
  let c: Awaited<ReturnType<typeof montarCatalogo>>;
  beforeAll(async () => {
    if (base !== null) c = await montarCatalogo(base);
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const familia = async (e: EscenarioDeCatalogo) =>
    valorDe(
      await c.casos.crearFamilia(e.gerente, { id: randomUUID(), nombre: nombreUnico("Bodega") }),
    ).familiaId;
  const guardada = async (familiaId: string) =>
    (
      await c.dueno.query<{ mayor_precio_primero: boolean; version: number }>(
        "select mayor_precio_primero, version from familia_de_producto where id = $1",
        [familiaId],
      )
    ).rows[0];
  const auditorias = async (e: EscenarioDeCatalogo) =>
    (await c.auditoria(e.empresa, "FAMILIA_EDITADA")).length;

  it("nace apagada; encenderla la guarda, sube la versión y audita el antes y el después", async () => {
    const e = await c.escenario();
    const familiaId = await familia(e);
    expect(await guardada(familiaId)).toEqual({ mayor_precio_primero: false, version: 1 });
    const r = valorDe(
      await c.casos.editarFamilia(e.gerente, {
        familiaId,
        versionEsperada: 1,
        mayorPrecioPrimero: true,
      }),
    );
    expect(r).toEqual({ version: 2, yaEstaba: false });
    expect(await guardada(familiaId)).toEqual({ mayor_precio_primero: true, version: 2 });
    const [auditoria] = await c.auditoria(e.empresa, "FAMILIA_EDITADA");
    expect(auditoria).toMatchObject({
      antes: { mayorPrecioPrimero: false },
      despues: { mayorPrecioPrimero: true },
    });
  });

  it("repetir el mismo estado es yaEstaba aunque la versión esperada sea vieja, sin escribir ni auditar; apagarla se puede y vuelve al orden de alta", async () => {
    const e = await c.escenario();
    const familiaId = await familia(e);
    await c.casos.editarFamilia(e.gerente, {
      familiaId,
      versionEsperada: 1,
      mayorPrecioPrimero: true,
    });
    const otra = valorDe(
      await c.casos.editarFamilia(e.gerente, {
        familiaId,
        versionEsperada: 1,
        mayorPrecioPrimero: true,
      }),
    );
    expect(otra).toEqual({ version: 2, yaEstaba: true });
    expect(await auditorias(e)).toBe(1);
    valorDe(
      await c.casos.editarFamilia(e.gerente, {
        familiaId,
        versionEsperada: 2,
        mayorPrecioPrimero: false,
      }),
    );
    expect(await guardada(familiaId)).toEqual({ mayor_precio_primero: false, version: 3 });
  });

  it("no pisa ni es pisado por los otros interruptores ni por la forma elegida", async () => {
    const e = await c.escenario();
    const familiaId = await familia(e);
    await c.casos.editarFamilia(e.gerente, {
      familiaId,
      versionEsperada: 1,
      mayorPrecioPrimero: true,
      formaEnLaCarta: "TABLA",
    });
    await c.casos.editarFamilia(e.gerente, {
      familiaId,
      versionEsperada: 2,
      agruparEnCarta: true,
      agruparEnPos: true,
    });
    const fila = (
      await c.dueno.query<{
        agrupar_en_vidriera: boolean;
        agrupar_en_pos: boolean;
        forma_en_la_vidriera: string | null;
        mayor_precio_primero: boolean;
      }>(
        "select agrupar_en_vidriera, agrupar_en_pos, forma_en_la_vidriera, mayor_precio_primero from familia_de_producto where id = $1",
        [familiaId],
      )
    ).rows[0];
    expect(fila).toEqual({
      agrupar_en_vidriera: true,
      agrupar_en_pos: true,
      forma_en_la_vidriera: "TABLA",
      mayor_precio_primero: true,
    });
  });

  it("concurrencia: dos pedidos contrarios con la misma versión: gana uno y el otro recibe VERSION_DESACTUALIZADA", async () => {
    const e = await c.escenario();
    const familiaId = await familia(e);
    // Partimos de «encendida»; un pedido apaga y otro cambia la forma con la misma versión.
    await c.casos.editarFamilia(e.gerente, {
      familiaId,
      versionEsperada: 1,
      mayorPrecioPrimero: true,
    });
    const [x, y] = await Promise.all([
      c.casos.editarFamilia(e.gerente, {
        familiaId,
        versionEsperada: 2,
        mayorPrecioPrimero: false,
      }),
      c.casos.editarFamilia(e.gerente, {
        familiaId,
        versionEsperada: 2,
        formaEnLaCarta: "EN_FILA",
      }),
    ]);
    const resultados = [x, y].map((r) => (r.ok ? "ok" : r.error));
    expect(resultados.filter((r) => r === "ok")).toHaveLength(1);
    expect(resultados.filter((r) => r === "VERSION_DESACTUALIZADA")).toHaveLength(1);
    expect((await guardada(familiaId))?.version).toBe(3);
    expect(await auditorias(e)).toBe(2);
  });

  it("concurrencia e idempotencia: el mismo estado dos veces a la vez deja un solo cambio y una auditoría", async () => {
    const e = await c.escenario();
    const familiaId = await familia(e);
    const encender = () =>
      c.casos.editarFamilia(e.gerente, { familiaId, versionEsperada: 1, mayorPrecioPrimero: true });
    const [x, y] = await Promise.all([encender(), encender()]);
    expect([valorDe(x).yaEstaba, valorDe(y).yaEstaba].sort()).toEqual([false, true]);
    expect((await guardada(familiaId))?.version).toBe(2);
    expect(await auditorias(e)).toBe(1);
  });

  it("sin permiso y desde otra empresa no cambia nada", async () => {
    const e = await c.escenario();
    const otra = await c.escenario();
    const familiaId = await familia(e);
    expect(
      await c.casos.editarFamilia(e.operador, {
        familiaId,
        versionEsperada: 1,
        mayorPrecioPrimero: true,
      }),
    ).toMatchObject({ ok: false });
    expect(
      await c.casos.editarFamilia(otra.gerente, {
        familiaId,
        versionEsperada: 1,
        mayorPrecioPrimero: true,
      }),
    ).toMatchObject({ ok: false, error: "FAMILIA_NO_ENCONTRADA" });
    expect(await guardada(familiaId)).toEqual({ mayor_precio_primero: false, version: 1 });
    expect(await auditorias(e)).toBe(0);
  });
});
