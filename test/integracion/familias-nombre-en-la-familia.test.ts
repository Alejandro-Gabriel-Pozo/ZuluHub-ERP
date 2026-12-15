import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  montarCatalogo,
  productoDeBase,
  valorDe,
  type EscenarioDeCatalogo,
} from "./catalogo-apoyo";
import { nombreUnico } from "./unicos";

/**
 * FAM-1: el nombre de un producto DENTRO de la familia, contra una base real y por los casos de uso de verdad. Críticos: repetición (mismo estado, dos veces),
 * concurrencia (dos ponen el mismo nombre a productos distintos; dos cambian con la misma versión), aislamiento por empresa, permiso y que solo se muestre
 * (el producto no cambia).
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });

describe.skipIf(base === null)("familias: nombre dentro de la familia (FAM-1)", () => {
  let c: Awaited<ReturnType<typeof montarCatalogo>>;
  beforeAll(async () => {
    if (base !== null) c = await montarCatalogo(base);
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const auditorias = async (e: EscenarioDeCatalogo, accion: string) =>
    (await c.auditoria(e.empresa, accion)).length;
  const producto = (e: EscenarioDeCatalogo) => productoDeBase(c.dueno, e.empresa);
  /** Una familia con dos productos adentro, lista para ponerles nombre. */
  async function familiaConDos(e: EscenarioDeCatalogo) {
    const { familiaId } = valorDe(
      await c.casos.crearFamilia(e.gerente, { id: randomUUID(), nombre: nombreUnico("Gaseosa") }),
    );
    const a = await producto(e);
    const b = await producto(e);
    let version = 1;
    for (const productoId of [a, b]) {
      version = valorDe(
        await c.casos.agregarProductoAFamilia(e.gerente, {
          familiaId,
          productoId,
          versionEsperada: version,
        }),
      ).version;
    }
    return { familiaId, a, b, version };
  }
  const nombreGuardado = async (familiaId: string, productoId: string) =>
    (
      await c.dueno.query<{
        nombre_en_familia: string | null;
        nombre_en_familia_clave: string | null;
      }>(
        "select nombre_en_familia, nombre_en_familia_clave from miembro_de_familia where familia_id = $1 and producto_id = $2 and quitado_en is null",
        [familiaId, productoId],
      )
    ).rows[0];

  it("agregar con nombre lo guarda con su clave; sin nombre queda vacío", async () => {
    const e = await c.escenario();
    const { familiaId } = valorDe(
      await c.casos.crearFamilia(e.gerente, { id: randomUUID(), nombre: nombreUnico("Gaseosa") }),
    );
    const a = await producto(e);
    const b = await producto(e);
    const r = valorDe(
      await c.casos.agregarProductoAFamilia(e.gerente, {
        familiaId,
        productoId: a,
        versionEsperada: 1,
        nombreEnLaFamilia: "  Zero ",
      }),
    );
    await c.casos.agregarProductoAFamilia(e.gerente, {
      familiaId,
      productoId: b,
      versionEsperada: r.version,
    });
    expect(await nombreGuardado(familiaId, a)).toEqual({
      nombre_en_familia: "Zero",
      nombre_en_familia_clave: "zero",
    });
    expect(await nombreGuardado(familiaId, b)).toEqual({
      nombre_en_familia: null,
      nombre_en_familia_clave: null,
    });
  });

  it("cambiar: repetir el nombre ya puesto es yaEstaba aunque la versión esperada sea vieja, sin escribir ni auditar", async () => {
    const e = await c.escenario();
    const { familiaId, a, version } = await familiaConDos(e);
    const primera = valorDe(
      await c.casos.cambiarNombreEnLaFamilia(e.gerente, {
        familiaId,
        productoId: a,
        versionEsperada: version,
        nombreEnLaFamilia: "Zero",
      }),
    );
    expect(primera).toEqual({ version: version + 1, yaEstaba: false });
    const segunda = valorDe(
      await c.casos.cambiarNombreEnLaFamilia(e.gerente, {
        familiaId,
        productoId: a,
        versionEsperada: version,
        nombreEnLaFamilia: "Zero",
      }),
    );
    expect(segunda).toEqual({ version: version + 1, yaEstaba: true });
    expect(await auditorias(e, "NOMBRE_EN_FAMILIA_CAMBIADO")).toBe(1);
  });

  it("cambiar y quitar el nombre: audita antes y después; quitarlo dos veces es yaEstaba", async () => {
    const e = await c.escenario();
    const { familiaId, a, version } = await familiaConDos(e);
    const puesto = valorDe(
      await c.casos.cambiarNombreEnLaFamilia(e.gerente, {
        familiaId,
        productoId: a,
        versionEsperada: version,
        nombreEnLaFamilia: "Zero",
      }),
    );
    const cambiado = valorDe(
      await c.casos.cambiarNombreEnLaFamilia(e.gerente, {
        familiaId,
        productoId: a,
        versionEsperada: puesto.version,
        nombreEnLaFamilia: "Light",
      }),
    );
    const quitado = valorDe(
      await c.casos.cambiarNombreEnLaFamilia(e.gerente, {
        familiaId,
        productoId: a,
        versionEsperada: cambiado.version,
        nombreEnLaFamilia: null,
      }),
    );
    expect(quitado.yaEstaba).toBe(false);
    expect(await nombreGuardado(familiaId, a)).toEqual({
      nombre_en_familia: null,
      nombre_en_familia_clave: null,
    });
    const otraVez = valorDe(
      await c.casos.cambiarNombreEnLaFamilia(e.gerente, {
        familiaId,
        productoId: a,
        versionEsperada: 1,
        nombreEnLaFamilia: null,
      }),
    );
    expect(otraVez).toEqual({ version: quitado.version, yaEstaba: true });
    const filas = await c.auditoria(e.empresa, "NOMBRE_EN_FAMILIA_CAMBIADO");
    expect(filas).toHaveLength(3);
  });

  it("valida: nombre inválido, repetido en la familia (sin mayúsculas), no miembro, versión vieja y ids", async () => {
    const e = await c.escenario();
    const { familiaId, a, b, version } = await familiaConDos(e);
    const poner = (productoId: string, nombre: string | null, versionEsperada = version) =>
      c.casos.cambiarNombreEnLaFamilia(e.gerente, {
        familiaId,
        productoId,
        versionEsperada,
        nombreEnLaFamilia: nombre,
      });
    expect(await poner(a, "<b>")).toEqual({ ok: false, error: "NOMBRE_EN_FAMILIA_INVALIDO" });
    expect(await poner(a, "")).toEqual({ ok: false, error: "NOMBRE_EN_FAMILIA_INVALIDO" });
    const puesto = valorDe(await poner(a, "Zero"));
    expect(await poner(b, "ZERO", puesto.version)).toEqual({
      ok: false,
      error: "NOMBRE_EN_FAMILIA_REPETIDO",
    });
    expect(await poner(b, "Light", version)).toEqual({
      ok: false,
      error: "VERSION_DESACTUALIZADA",
    });
    expect(await poner(await producto(e), "Otro", puesto.version)).toEqual({
      ok: false,
      error: "PRODUCTO_NO_EN_LA_FAMILIA",
    });
    expect(await poner("no-es-uuid", "Otro")).toEqual({
      ok: false,
      error: "IDENTIFICADOR_INVALIDO",
    });
    expect(
      await c.casos.agregarProductoAFamilia(e.gerente, {
        familiaId,
        productoId: await producto(e),
        versionEsperada: puesto.version,
        nombreEnLaFamilia: "zero",
      }),
    ).toEqual({ ok: false, error: "NOMBRE_EN_FAMILIA_REPETIDO" });
  });

  it("el mismo nombre se puede usar en otra familia, y de nuevo al quitar o cambiar al primero", async () => {
    const e = await c.escenario();
    const una = await familiaConDos(e);
    const otra = await familiaConDos(e);
    await c.casos.cambiarNombreEnLaFamilia(e.gerente, {
      familiaId: una.familiaId,
      productoId: una.a,
      versionEsperada: una.version,
      nombreEnLaFamilia: "Zero",
    });
    expect(
      valorDe(
        await c.casos.cambiarNombreEnLaFamilia(e.gerente, {
          familiaId: otra.familiaId,
          productoId: otra.a,
          versionEsperada: otra.version,
          nombreEnLaFamilia: "Zero",
        }),
      ).yaEstaba,
    ).toBe(false);
    // Quitar al miembro de la familia libera el nombre dentro de ella.
    const quitado = valorDe(
      await c.casos.quitarProductoDeFamilia(e.gerente, {
        familiaId: una.familiaId,
        productoId: una.a,
        versionEsperada: una.version + 1,
      }),
    );
    expect(
      valorDe(
        await c.casos.cambiarNombreEnLaFamilia(e.gerente, {
          familiaId: una.familiaId,
          productoId: una.b,
          versionEsperada: quitado.version,
          nombreEnLaFamilia: "Zero",
        }),
      ).yaEstaba,
    ).toBe(false);
  });

  it("concurrencia: dos ponen el MISMO nombre a productos distintos de la familia: gana uno, el otro recibe NOMBRE_EN_FAMILIA_REPETIDO", async () => {
    const e = await c.escenario();
    const { familiaId, a, b, version } = await familiaConDos(e);
    const poner = (productoId: string) =>
      c.casos.cambiarNombreEnLaFamilia(e.gerente, {
        familiaId,
        productoId,
        versionEsperada: version,
        nombreEnLaFamilia: "Zero",
      });
    const [x, y] = await Promise.all([poner(a), poner(b)]);
    const errores = [x, y].map((r) => (r.ok ? "ok" : r.error)).sort();
    expect(errores).toHaveLength(2);
    expect(errores.filter((r) => r === "ok")).toHaveLength(1);
    expect(["NOMBRE_EN_FAMILIA_REPETIDO", "VERSION_DESACTUALIZADA"]).toContain(
      errores.find((r) => r !== "ok"),
    );
    expect(
      await c.contar(
        "select count(*) as n from miembro_de_familia where familia_id = $1 and nombre_en_familia_clave = 'zero' and quitado_en is null",
        [familiaId],
      ),
    ).toBe(1);
    expect(await auditorias(e, "NOMBRE_EN_FAMILIA_CAMBIADO")).toBe(1);
  });

  it("concurrencia: el mismo cambio dos veces a la vez deja un solo cambio y una auditoría", async () => {
    const e = await c.escenario();
    const { familiaId, a, version } = await familiaConDos(e);
    const poner = () =>
      c.casos.cambiarNombreEnLaFamilia(e.gerente, {
        familiaId,
        productoId: a,
        versionEsperada: version,
        nombreEnLaFamilia: "Zero",
      });
    const [x, y] = await Promise.all([poner(), poner()]);
    expect([valorDe(x).yaEstaba, valorDe(y).yaEstaba].sort()).toEqual([false, true]);
    expect(await auditorias(e, "NOMBRE_EN_FAMILIA_CAMBIADO")).toBe(1);
  });

  it("la base impone la unicidad aunque la aplicación no la mire (índice parcial por familia)", async () => {
    const e = await c.escenario();
    const { familiaId, a, b } = await familiaConDos(e);
    await c.dueno.query(
      "update miembro_de_familia set nombre_en_familia = 'Zero', nombre_en_familia_clave = 'zero' where familia_id = $1 and producto_id = $2 and quitado_en is null",
      [familiaId, a],
    );
    await expect(
      c.dueno.query(
        "update miembro_de_familia set nombre_en_familia = 'ZERO', nombre_en_familia_clave = 'zero' where familia_id = $1 and producto_id = $2 and quitado_en is null",
        [familiaId, b],
      ),
    ).rejects.toMatchObject({ constraint: "miembro_nombre_en_familia_uk" });
    // Nombre sin clave, o clave sin nombre: la base lo rechaza.
    await expect(
      c.dueno.query(
        "update miembro_de_familia set nombre_en_familia = 'Light' where familia_id = $1 and producto_id = $2 and quitado_en is null",
        [familiaId, b],
      ),
    ).rejects.toMatchObject({ constraint: "miembro_nombre_en_familia_clave_ck" });
  });

  it("solo se muestra: el nombre del producto no cambia; el permiso y la empresa se respetan", async () => {
    const e = await c.escenario();
    const otra = await c.escenario();
    const { familiaId, a, version } = await familiaConDos(e);
    const antes = (
      await c.dueno.query<{ nombre: string }>("select nombre from producto where id = $1", [a])
    ).rows[0];
    expect(
      await c.casos.cambiarNombreEnLaFamilia(e.operador, {
        familiaId,
        productoId: a,
        versionEsperada: version,
        nombreEnLaFamilia: "Zero",
      }),
    ).toMatchObject({ ok: false });
    expect(
      await c.casos.cambiarNombreEnLaFamilia(otra.gerente, {
        familiaId,
        productoId: a,
        versionEsperada: version,
        nombreEnLaFamilia: "Zero",
      }),
    ).toEqual({ ok: false, error: "FAMILIA_NO_ENCONTRADA" });
    valorDe(
      await c.casos.cambiarNombreEnLaFamilia(e.gerente, {
        familiaId,
        productoId: a,
        versionEsperada: version,
        nombreEnLaFamilia: "Zero",
      }),
    );
    expect((await c.dueno.query("select nombre from producto where id = $1", [a])).rows[0]).toEqual(
      antes,
    );
    const ficha = valorDe(await c.consultas.verFamilia(e.gerente, { familiaId }));
    expect(ficha.miembros.find((m) => m.productoId === a)?.nombreEnLaFamilia).toBe("Zero");
    expect(ficha.miembros.find((m) => m.productoId !== a)?.nombreEnLaFamilia).toBeNull();
  });
});
