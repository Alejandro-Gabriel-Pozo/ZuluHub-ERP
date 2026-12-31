import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { montarCatalogo, valorDe, type EscenarioDeCatalogo } from "./catalogo-apoyo";
import { nombreUnico } from "./unicos";

/**
 * El selector de cómo se muestra una familia en la carta (0163), contra una base real y por el caso de uso de verdad (`editarFamilia`). Críticos: repetición (misma forma dos veces: sin escribir ni auditar),
 * concurrencia (dos eligen formas distintas con la misma versión: gana uno y el otro recibe el aviso de versión; la misma forma dos veces a la vez deja un solo cambio), auditoría de quién y qué cambió,
 * permiso y aislamiento por empresa, y que una forma que no existe se rechace.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });

describe.skipIf(base === null)("familias: forma de mostrarla en la carta (selector)", () => {
  let c: Awaited<ReturnType<typeof montarCatalogo>>;
  beforeAll(async () => {
    if (base !== null) c = await montarCatalogo(base);
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const familia = async (e: EscenarioDeCatalogo) =>
    valorDe(
      await c.casos.crearFamilia(e.gerente, { id: randomUUID(), nombre: nombreUnico("Gaseosa") }),
    ).familiaId;
  const guardada = async (familiaId: string) =>
    (
      await c.dueno.query<{ forma_en_la_vidriera: string | null; version: number }>(
        "select forma_en_la_vidriera, version from familia_de_producto where id = $1",
        [familiaId],
      )
    ).rows[0];
  const auditorias = async (e: EscenarioDeCatalogo) =>
    (await c.auditoria(e.empresa, "FAMILIA_EDITADA")).length;

  it("nace sin forma elegida y elegir una la guarda, sube la versión y audita el antes y el después", async () => {
    const e = await c.escenario();
    const familiaId = await familia(e);
    expect(await guardada(familiaId)).toEqual({ forma_en_la_vidriera: null, version: 1 });
    const r = valorDe(
      await c.casos.editarFamilia(e.gerente, {
        familiaId,
        versionEsperada: 1,
        formaEnLaCarta: "TABLA",
      }),
    );
    expect(r).toEqual({ version: 2, yaEstaba: false });
    expect(await guardada(familiaId)).toEqual({ forma_en_la_vidriera: "TABLA", version: 2 });
    const [auditoria] = await c.auditoria(e.empresa, "FAMILIA_EDITADA");
    expect(auditoria).toMatchObject({
      antes: { formaEnLaCarta: null },
      despues: { formaEnLaCarta: "TABLA" },
    });
  });

  it("repetir la misma forma es yaEstaba aunque la versión esperada sea vieja, sin escribir ni auditar", async () => {
    const e = await c.escenario();
    const familiaId = await familia(e);
    await c.casos.editarFamilia(e.gerente, {
      familiaId,
      versionEsperada: 1,
      formaEnLaCarta: "EN_FILA",
    });
    const otra = valorDe(
      await c.casos.editarFamilia(e.gerente, {
        familiaId,
        versionEsperada: 1,
        formaEnLaCarta: "EN_FILA",
      }),
    );
    expect(otra).toEqual({ version: 2, yaEstaba: true });
    expect(await auditorias(e)).toBe(1);
  });

  it("cambiar la forma sin tocar los interruptores no los cambia, y los interruptores solos no tocan la forma elegida", async () => {
    const e = await c.escenario();
    const familiaId = await familia(e);
    await c.casos.editarFamilia(e.gerente, {
      familiaId,
      versionEsperada: 1,
      agruparEnCarta: true,
      formaEnLaCarta: "DESCRIPCION",
    });
    await c.casos.editarFamilia(e.gerente, { familiaId, versionEsperada: 2, agruparEnPos: true });
    const fila = (
      await c.dueno.query<{
        agrupar_en_vidriera: boolean;
        agrupar_en_pos: boolean;
        forma_en_la_vidriera: string | null;
      }>(
        "select agrupar_en_vidriera, agrupar_en_pos, forma_en_la_vidriera from familia_de_producto where id = $1",
        [familiaId],
      )
    ).rows[0];
    expect(fila).toEqual({
      agrupar_en_vidriera: true,
      agrupar_en_pos: true,
      forma_en_la_vidriera: "DESCRIPCION",
    });
  });

  it("concurrencia: dos eligen formas distintas con la misma versión: gana uno y el otro recibe VERSION_DESACTUALIZADA", async () => {
    const e = await c.escenario();
    const familiaId = await familia(e);
    const elegir = (formaEnLaCarta: "TABLA" | "EN_FILA") =>
      c.casos.editarFamilia(e.gerente, { familiaId, versionEsperada: 1, formaEnLaCarta });
    const [x, y] = await Promise.all([elegir("TABLA"), elegir("EN_FILA")]);
    const resultados = [x, y].map((r) => (r.ok ? "ok" : r.error));
    expect(resultados.filter((r) => r === "ok")).toHaveLength(1);
    expect(resultados.filter((r) => r === "VERSION_DESACTUALIZADA")).toHaveLength(1);
    const fila = await guardada(familiaId);
    expect(fila?.version).toBe(2);
    expect(["TABLA", "EN_FILA"]).toContain(fila?.forma_en_la_vidriera);
    expect(await auditorias(e)).toBe(1);
  });

  it("concurrencia: la misma forma dos veces a la vez deja un solo cambio y una auditoría", async () => {
    const e = await c.escenario();
    const familiaId = await familia(e);
    const elegir = () =>
      c.casos.editarFamilia(e.gerente, { familiaId, versionEsperada: 1, formaEnLaCarta: "TABLA" });
    const [x, y] = await Promise.all([elegir(), elegir()]);
    expect([valorDe(x).yaEstaba, valorDe(y).yaEstaba].sort()).toEqual([false, true]);
    expect((await guardada(familiaId))?.version).toBe(2);
    expect(await auditorias(e)).toBe(1);
  });

  it("una forma que no existe se rechaza sin escribir; sin permiso y desde otra empresa no cambia nada", async () => {
    const e = await c.escenario();
    const otra = await c.escenario();
    const familiaId = await familia(e);
    expect(
      await c.casos.editarFamilia(e.gerente, {
        familiaId,
        versionEsperada: 1,
        formaEnLaCarta: "AUTOMATICO" as never,
      }),
    ).toMatchObject({ ok: false, error: "FORMA_DE_FAMILIA_INVALIDA" });
    expect(
      await c.casos.editarFamilia(e.operador, {
        familiaId,
        versionEsperada: 1,
        formaEnLaCarta: "TABLA",
      }),
    ).toMatchObject({ ok: false });
    expect(
      await c.casos.editarFamilia(otra.gerente, {
        familiaId,
        versionEsperada: 1,
        formaEnLaCarta: "TABLA",
      }),
    ).toMatchObject({ ok: false, error: "FAMILIA_NO_ENCONTRADA" });
    expect(await guardada(familiaId)).toEqual({ forma_en_la_vidriera: null, version: 1 });
    expect(await auditorias(e)).toBe(0);
  });
});
