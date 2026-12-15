import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  montarCatalogo,
  nombreAlAzarDeProducto,
  nuevoId,
  valorDe,
  type EscenarioDeCatalogo,
} from "./catalogo-apoyo";

/**
 * El cambio de clase de un producto, VENDIBLE <-> REVENTA (decisión del dueño, 11/12/2026, «Sí, aprobadas las tres»; migración 0170). Con el rol de la aplicación y la base real: el cambio y su
 * auditoría, la repetición, las clases que no se cambian, la versión vieja, lo que ata (la regla vive en la base y su detalle se prueba en `producto-cambio-de-clase-migracion.test.ts`), el
 * permiso, el aislamiento entre empresas y dos cambios a la vez.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });

describe.skipIf(base === null)("catálogo: el cambio de clase de un producto", () => {
  let c: Awaited<ReturnType<typeof montarCatalogo>>;
  let e: EscenarioDeCatalogo;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCatalogo(base);
    e = await c.escenario();
  });
  afterAll(async () => {
    if (base === null) return;
    await c.cerrar();
  });

  const crear = async (claseDeUso: string = "VENDIBLE") =>
    valorDe(
      await c.casos.crearProducto(e.gerente, {
        id: nuevoId(),
        claseDeUso,
        nombre: nombreAlAzarDeProducto(),
        unidadBaseId: "UNIDAD",
        // Solo lo que se vende lleva alícuota (la ficha de las demás clases la prohíbe).
        ...(claseDeUso === "VENDIBLE" || claseDeUso === "REVENTA" ? { alicuota: "21" } : {}),
      }),
    ).productoId;
  const fila = async (id: string) =>
    (await c.filas("select clase_de_uso, version from producto where id = $1", [id]))[0];
  const auditorias = (id: string) =>
    c.contar(
      "select count(*) as n from auditoria_empresa where entidad_id = $1 and accion = 'PRODUCTO_CLASE_CAMBIADA'",
      [id],
    );

  it("pasa de VENDIBLE a REVENTA y de vuelta: sube la versión, audita quién, de qué a qué, y no activa el control de stock", async () => {
    const id = await crear("VENDIBLE");
    const a = valorDe(
      await c.casos.cambiarClaseDeProducto(e.gerente, {
        productoId: id,
        claseNueva: "REVENTA",
        versionEsperada: 1,
      }),
    );
    expect(a).toEqual({ version: 2, yaEstaba: false });
    expect(await fila(id)).toMatchObject({ clase_de_uso: "REVENTA", version: 2 });
    // Al pasar a REVENTA el control de stock NO se activa solo (decisión del dueño).
    expect(
      await c.contar("select count(*) as n from articulo_de_stock where producto_id = $1", [id]),
    ).toBe(0);
    const [auditoria] = await c.filas(
      "select actor_persona_id, antes, despues from auditoria_empresa where entidad_id = $1 and accion = 'PRODUCTO_CLASE_CAMBIADA'",
      [id],
    );
    expect(auditoria).toMatchObject({
      actor_persona_id: e.personaDelGerente,
      antes: { claseDeUso: "VENDIBLE", version: 1 },
      despues: { claseDeUso: "REVENTA", version: 2 },
    });
    const b = valorDe(
      await c.casos.cambiarClaseDeProducto(e.administrador, {
        productoId: id,
        claseNueva: "VENDIBLE",
        versionEsperada: 2,
      }),
    );
    expect(b).toEqual({ version: 3, yaEstaba: false });
    expect(await fila(id)).toMatchObject({ clase_de_uso: "VENDIBLE", version: 3 });
    expect(await auditorias(id)).toBe(2);
  });

  it("I1: repetir cambiarClaseDeProducto con la clase ya aplicada es yaEstaba y no escribe ni audita", async () => {
    const id = await crear("REVENTA");
    const pedido = { productoId: id, claseNueva: "VENDIBLE", versionEsperada: 1 };
    expect(valorDe(await c.casos.cambiarClaseDeProducto(e.gerente, pedido))).toEqual({
      version: 2,
      yaEstaba: false,
    });
    // El doble clic o el reintento tras un corte: mismo pedido (con la versión vieja), mismo resultado, ninguna escritura nueva.
    expect(valorDe(await c.casos.cambiarClaseDeProducto(e.gerente, pedido))).toEqual({
      version: 2,
      yaEstaba: true,
    });
    expect(await fila(id)).toMatchObject({ clase_de_uso: "VENDIBLE", version: 2 });
    expect(await auditorias(id)).toBe(1);
  });

  it("solo se cambia entre VENDIBLE y REVENTA: cualquier otra clase, de origen o de destino, es CLASE_INVALIDA y no escribe", async () => {
    const insumo = await crear("INSUMO");
    const vendible = await crear("VENDIBLE");
    for (const [productoId, claseNueva] of [
      [insumo, "REVENTA"],
      [insumo, "VENDIBLE"],
      [vendible, "ELABORADO"],
      [vendible, "INSUMO"],
      [vendible, "MATERIA_PRIMA"],
      [vendible, "CUALQUIERA"],
    ] as const) {
      expect(
        await c.casos.cambiarClaseDeProducto(e.gerente, {
          productoId,
          claseNueva,
          versionEsperada: 1,
        }),
      ).toEqual({ ok: false, error: "CLASE_INVALIDA" });
    }
    expect(await fila(insumo)).toMatchObject({ clase_de_uso: "INSUMO", version: 1 });
    expect(await fila(vendible)).toMatchObject({ clase_de_uso: "VENDIBLE", version: 1 });
    expect(await auditorias(insumo)).toBe(0);
  });

  it("una versión vieja es VERSION_DESACTUALIZADA; un producto que no existe, o un id que no es un id, PRODUCTO_NO_ENCONTRADO; uno desactivado, PRODUCTO_INACTIVO", async () => {
    const id = await crear("VENDIBLE");
    expect(
      await c.casos.cambiarClaseDeProducto(e.gerente, {
        productoId: id,
        claseNueva: "REVENTA",
        versionEsperada: 7,
      }),
    ).toEqual({ ok: false, error: "VERSION_DESACTUALIZADA" });
    for (const productoId of [randomUUID(), "no-es-un-id"]) {
      expect(
        await c.casos.cambiarClaseDeProducto(e.gerente, {
          productoId,
          claseNueva: "REVENTA",
          versionEsperada: 1,
        }),
      ).toEqual({ ok: false, error: "PRODUCTO_NO_ENCONTRADO" });
    }
    await c.dueno.query("update producto set activo = false where id = $1", [id]);
    expect(
      await c.casos.cambiarClaseDeProducto(e.gerente, {
        productoId: id,
        claseNueva: "REVENTA",
        versionEsperada: 1,
      }),
    ).toEqual({ ok: false, error: "PRODUCTO_INACTIVO" });
    // La clase no cambió (la versión subió por la desactivación hecha a mano, no por el cambio de clase).
    expect(await fila(id)).toMatchObject({ clase_de_uso: "VENDIBLE" });
    expect(await auditorias(id)).toBe(0);
  });

  it("si algo ata al producto la base lo rechaza (CLASE_CON_DEPENDENCIAS) y no queda nada a medias: ni clase nueva, ni versión, ni auditoría", async () => {
    const id = await crear("REVENTA");
    await c.dueno.query(
      `insert into presentacion_de_producto (empresa_id, producto_id, nombre, nombre_clave, cantidad) values ($1, $2, 'Caja', 'caja', 6)`,
      [e.empresa, id],
    );
    expect(
      await c.casos.cambiarClaseDeProducto(e.gerente, {
        productoId: id,
        claseNueva: "VENDIBLE",
        versionEsperada: 1,
      }),
    ).toEqual({ ok: false, error: "CLASE_CON_DEPENDENCIAS" });
    expect(await fila(id)).toMatchObject({ clase_de_uso: "REVENTA", version: 1 });
    expect(await auditorias(id)).toBe(0);
  });

  it("el operador no puede; un administrador de una sola sucursal tampoco (la clase es de toda la empresa)", async () => {
    const id = await crear("VENDIBLE");
    for (const quien of [e.operador, e.administradorDeUnaSucursal]) {
      const r = await c.casos.cambiarClaseDeProducto(quien, {
        productoId: id,
        claseNueva: "REVENTA",
        versionEsperada: 1,
      });
      expect(r.ok).toBe(false);
    }
    expect(await fila(id)).toMatchObject({ clase_de_uso: "VENDIBLE", version: 1 });
  });

  it("aislamiento: el gerente de otra empresa no ve ni cambia el producto (es indistinguible de uno que no existe)", async () => {
    const id = await crear("VENDIBLE");
    const otra = await c.escenario();
    expect(
      await c.casos.cambiarClaseDeProducto(otra.gerente, {
        productoId: id,
        claseNueva: "REVENTA",
        versionEsperada: 1,
      }),
    ).toEqual({ ok: false, error: "PRODUCTO_NO_ENCONTRADO" });
    expect(await fila(id)).toMatchObject({ clase_de_uso: "VENDIBLE", version: 1 });
  });

  it("concurrencia: dos cambios a la vez al mismo producto con la misma clase pedida dejan una sola escritura y una sola auditoría", async () => {
    for (let ronda = 0; ronda < 10; ronda += 1) {
      const id = await crear("VENDIBLE");
      c.armarBarrera(2);
      let resultados;
      try {
        resultados = await Promise.all([
          c.casos.cambiarClaseDeProducto(e.gerente, {
            productoId: id,
            claseNueva: "REVENTA",
            versionEsperada: 1,
          }),
          c.casos.cambiarClaseDeProducto(e.administrador, {
            productoId: id,
            claseNueva: "REVENTA",
            versionEsperada: 1,
          }),
        ]);
      } finally {
        c.soltarBarrera();
      }
      const salidas = resultados.map((r) => valorDe(r));
      expect(salidas.filter((s) => !s.yaEstaba)).toHaveLength(1);
      expect(salidas.filter((s) => s.yaEstaba)).toHaveLength(1);
      expect(await fila(id)).toMatchObject({ clase_de_uso: "REVENTA", version: 2 });
      expect(await auditorias(id)).toBe(1);
    }
  });

  it("concurrencia: un cambio a REVENTA y otro a VENDIBLE a la vez terminan en una de las dos clases, sin error y con una auditoría por cambio real", async () => {
    for (let ronda = 0; ronda < 10; ronda += 1) {
      const id = await crear("VENDIBLE");
      c.armarBarrera(2);
      let resultados;
      try {
        resultados = await Promise.all([
          c.casos.cambiarClaseDeProducto(e.gerente, {
            productoId: id,
            claseNueva: "REVENTA",
            versionEsperada: 1,
          }),
          c.casos.cambiarClaseDeProducto(e.administrador, {
            productoId: id,
            claseNueva: "VENDIBLE",
            versionEsperada: 1,
          }),
        ]);
      } finally {
        c.soltarBarrera();
      }
      // El de VENDIBLE ya estaba (yaEstaba) o llegó después con la versión vieja (VERSION_DESACTUALIZADA): en los dos casos, una sola clase final y coherente con el libro de auditoría.
      const final = await fila(id);
      const cambios = await auditorias(id);
      expect(["REVENTA", "VENDIBLE"]).toContain(final?.["clase_de_uso"]);
      expect(cambios).toBe(final?.["clase_de_uso"] === "REVENTA" ? 1 : 0);
      for (const r of resultados) {
        expect(r.ok || r.error === "VERSION_DESACTUALIZADA").toBe(true);
      }
    }
  });
});
