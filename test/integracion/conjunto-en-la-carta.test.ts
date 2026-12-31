import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { EntradaDeLugar } from "../../src/modulos/catalogo/casos-de-uso/conjuntos";
import {
  montarCatalogo,
  nombreAlAzarDeProducto,
  nuevoId,
  precioDeBase,
  productoDeBase,
  valorDe,
  type EscenarioDeCatalogo,
} from "./catalogo-apoyo";

/**
 * «Sale en la carta» de una promoción (E8-T10, PR-E3; migración 0212) con la base real: prender, apagar, cambiar de sección, los permisos (`productos.editar` Y
 * `productos.cambiar_precio`), la perilla `conjuntos` (prender sí la exige, apagar no), el local dentro del alcance, la repetición (clic doble) y la concurrencia (dos personas a la vez),
 * y que cada cambio deje su auditoría en la misma transacción (condición del dueño, 19/12/2026).
 * Previene: dos filas o un estado a medias por dos pedidos a la vez, una auditoría duplicada por un reintento, un cambio sin rastro, y poner en la carta algo que no es una promoción.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const AHORA = "2026-01-01T00:00:00Z";

describe.skipIf(base === null)("sale en la carta: casos de uso del catálogo", () => {
  let c: Awaited<ReturnType<typeof montarCatalogo>>;
  let e: EscenarioDeCatalogo;
  let bebidas = "";
  let platos = "";
  let hamburguesa = "";

  const seccion = async (nombre: string): Promise<string> => {
    const id = nuevoId();
    await c.dueno.query(
      "insert into seccion_de_vidriera (id, empresa_id, nombre, nombre_clave, orden) values ($1, $2, $3, $4, 0)",
      [id, e.empresa, nombre, nombre.toLowerCase()],
    );
    return id;
  };
  const contenido = (): EntradaDeLugar[] => [
    { tipo: "FIJO", cantidad: 1, productoId: hamburguesa },
  ];
  const crearCombo = async (): Promise<string> => {
    const id = nuevoId();
    valorDe(
      await c.casos.crearConjunto(e.administrador, {
        id,
        precioId: nuevoId(),
        versionId: nuevoId(),
        nombre: nombreAlAzarDeProducto("Combo"),
        precio: "5000",
        componentes: contenido(),
      }),
    );
    return id;
  };
  const pedido = (productoId: string, sale: boolean, seccionId = bebidas) => ({
    productoId,
    sucursalId: e.sucursal,
    sale,
    seccionId,
  });
  const filas = (combo: string) =>
    c.filas(
      "select sucursal_id, seccion_de_vidriera_id, sale, version from conjunto_en_la_vidriera where producto_id = $1 order by sucursal_id",
      [combo],
    );
  const auditorias = async (accion: string, combo: string) =>
    (await c.auditoria(e.empresa, accion)).filter((a) => a["entidad_id"] === combo);

  beforeAll(async () => {
    if (base === null) return;
    c = await montarCatalogo(base, { conjuntos: true, conexiones: 6 });
    e = await c.escenario();
    bebidas = await seccion("Bebidas");
    platos = await seccion("Platos");
    hamburguesa = await productoDeBase(c.dueno, e.empresa, {
      nombre: nombreAlAzarDeProducto("Hamburguesa"),
    });
    await c.dueno.query("update producto set seccion_de_vidriera_id = $2 where id = $1", [
      hamburguesa,
      platos,
    ]);
    await precioDeBase(c.dueno, {
      empresa: e.empresa,
      producto: hamburguesa,
      precio: "1000",
      desde: AHORA,
    });
  });
  afterAll(async () => {
    await c?.cerrar();
  });

  it("una promoción nace APAGADA: sin fila no sale, y apagar lo que nunca se prendió no escribe ni audita", async () => {
    const combo = await crearCombo();
    expect(await filas(combo)).toEqual([]);
    expect(valorDe(await c.casos.cambiarSaleEnLaCarta(e.gerente, pedido(combo, false)))).toEqual({
      yaEstaba: true,
    });
    expect(await filas(combo)).toEqual([]);
    expect(await auditorias("PROMOCION_FUERA_DE_LA_CARTA", combo)).toHaveLength(0);
  });

  it("prender deja una fila y su auditoría (antes y después, con el local); apagar deja la fila apagada y su auditoría", async () => {
    const combo = await crearCombo();
    expect(valorDe(await c.casos.cambiarSaleEnLaCarta(e.gerente, pedido(combo, true)))).toEqual({
      yaEstaba: false,
    });
    expect(await filas(combo)).toEqual([
      { sucursal_id: e.sucursal, seccion_de_vidriera_id: bebidas, sale: true, version: 1 },
    ]);
    const prendida = (await auditorias("PROMOCION_SALE_EN_LA_CARTA", combo))[0];
    expect(prendida?.["antes"]).toEqual({ sale: false, seccionId: null, sucursalId: e.sucursal });
    expect(prendida?.["despues"]).toEqual({
      sale: true,
      seccionId: bebidas,
      sucursalId: e.sucursal,
    });
    expect(valorDe(await c.casos.cambiarSaleEnLaCarta(e.gerente, pedido(combo, false)))).toEqual({
      yaEstaba: false,
    });
    expect((await filas(combo))[0]).toMatchObject({
      sale: false,
      seccion_de_vidriera_id: bebidas,
      version: 2,
    });
    expect(await auditorias("PROMOCION_FUERA_DE_LA_CARTA", combo)).toHaveLength(1);
  });

  it("cambiar de sección con la promoción prendida la mueve y lo audita", async () => {
    const combo = await crearCombo();
    valorDe(await c.casos.cambiarSaleEnLaCarta(e.gerente, pedido(combo, true)));
    expect(
      valorDe(await c.casos.cambiarSaleEnLaCarta(e.gerente, pedido(combo, true, platos))),
    ).toEqual({ yaEstaba: false });
    expect((await filas(combo))[0]).toMatchObject({ seccion_de_vidriera_id: platos, sale: true });
    const auditadas = await auditorias("PROMOCION_SALE_EN_LA_CARTA", combo);
    expect(auditadas).toHaveLength(2);
    expect(auditadas[1]?.["antes"]).toMatchObject({ sale: true, seccionId: bebidas });
    expect(auditadas[1]?.["despues"]).toMatchObject({ sale: true, seccionId: platos });
  });

  it("prender la misma promoción dos veces es yaEstaba la segunda, sin escribir ni auditar", async () => {
    const combo = await crearCombo();
    expect(valorDe(await c.casos.cambiarSaleEnLaCarta(e.gerente, pedido(combo, true)))).toEqual({
      yaEstaba: false,
    });
    expect(valorDe(await c.casos.cambiarSaleEnLaCarta(e.gerente, pedido(combo, true)))).toEqual({
      yaEstaba: true,
    });
    expect(await filas(combo)).toHaveLength(1);
    expect((await filas(combo))[0]).toMatchObject({ version: 1 });
    expect(await auditorias("PROMOCION_SALE_EN_LA_CARTA", combo)).toHaveLength(1);
    // Apagar dos veces: la segunda tampoco escribe ni audita.
    valorDe(await c.casos.cambiarSaleEnLaCarta(e.gerente, pedido(combo, false)));
    expect(valorDe(await c.casos.cambiarSaleEnLaCarta(e.gerente, pedido(combo, false)))).toEqual({
      yaEstaba: true,
    });
    expect(await auditorias("PROMOCION_FUERA_DE_LA_CARTA", combo)).toHaveLength(1);
  });

  it("CONCURRENCIA: dos personas la prenden a la vez: una sola fila, un solo cambio y una sola auditoría", async () => {
    const combo = await crearCombo();
    c.armarBarrera(2);
    try {
      const [a, b] = await Promise.all([
        c.casos.cambiarSaleEnLaCarta(e.administrador, pedido(combo, true)),
        c.casos.cambiarSaleEnLaCarta(e.gerente, pedido(combo, true)),
      ]);
      expect(a.ok && b.ok, JSON.stringify([a, b])).toBe(true);
      expect([a, b].filter((r) => r.ok && !r.valor.yaEstaba)).toHaveLength(1);
    } finally {
      c.soltarBarrera();
    }
    expect(await filas(combo)).toHaveLength(1);
    expect(await auditorias("PROMOCION_SALE_EN_LA_CARTA", combo)).toHaveLength(1);
  });

  it("CONCURRENCIA: prender y apagar a la vez dejan un estado entero (nunca dos filas ni una auditoría sin su cambio)", async () => {
    const combo = await crearCombo();
    valorDe(await c.casos.cambiarSaleEnLaCarta(e.gerente, pedido(combo, true)));
    c.armarBarrera(2);
    try {
      const [a, b] = await Promise.all([
        c.casos.cambiarSaleEnLaCarta(e.administrador, pedido(combo, false)),
        c.casos.cambiarSaleEnLaCarta(e.gerente, pedido(combo, true, platos)),
      ]);
      expect(a.ok && b.ok, JSON.stringify([a, b])).toBe(true);
    } finally {
      c.soltarBarrera();
    }
    const quedo = await filas(combo);
    expect(quedo).toHaveLength(1);
    const cambios =
      (await auditorias("PROMOCION_SALE_EN_LA_CARTA", combo)).length +
      (await auditorias("PROMOCION_FUERA_DE_LA_CARTA", combo)).length;
    // La fila subió de versión una vez por cada cambio real; cada cambio real dejó una auditoría.
    expect(cambios).toBe(Number((quedo[0] as { version: number }).version));
  });

  it("permisos: el operador no puede (SIN_PERMISO) y no se escribe nada", async () => {
    const combo = await crearCombo();
    expect(await c.casos.cambiarSaleEnLaCarta(e.operador, pedido(combo, true))).toEqual({
      ok: false,
      error: "SIN_PERMISO",
    });
    expect(await filas(combo)).toEqual([]);
  });

  it("sin la perilla `conjuntos`: prender da FUNCION_NO_INCLUIDA; apagar lo ya prendido sigue andando", async () => {
    const combo = await crearCombo();
    valorDe(await c.casos.cambiarSaleEnLaCarta(e.gerente, pedido(combo, true)));
    c.perillaDeConjuntos(false);
    try {
      expect(
        await c.casos.cambiarSaleEnLaCarta(e.gerente, pedido(combo, true, platos)),
      ).toMatchObject({
        ok: false,
        error: { codigo: "FUNCION_NO_INCLUIDA", perilla: "conjuntos" },
      });
      expect(valorDe(await c.casos.cambiarSaleEnLaCarta(e.gerente, pedido(combo, false)))).toEqual({
        yaEstaba: false,
      });
    } finally {
      c.perillaDeConjuntos(true);
    }
  });

  it("solo una promoción: un producto común, una sección inexistente y un id mal escrito se rechazan sin escribir", async () => {
    const combo = await crearCombo();
    expect(await c.casos.cambiarSaleEnLaCarta(e.gerente, pedido(hamburguesa, true))).toEqual({
      ok: false,
      error: "PRODUCTO_NO_ENCONTRADO",
    });
    expect(await c.casos.cambiarSaleEnLaCarta(e.gerente, pedido(combo, true, nuevoId()))).toEqual({
      ok: false,
      error: "SECCION_NO_ENCONTRADA",
    });
    expect(await c.casos.cambiarSaleEnLaCarta(e.gerente, pedido("no-es-un-id", true))).toEqual({
      ok: false,
      error: "IDENTIFICADOR_INVALIDO",
    });
    expect(await filas(combo)).toEqual([]);
    expect(await filas(hamburguesa)).toEqual([]);
  });

  it("el local tiene que estar dentro del alcance de quien pide", async () => {
    const combo = await crearCombo();
    expect(
      await c.casos.cambiarSaleEnLaCarta(e.administradorDeUnaSucursal, {
        ...pedido(combo, true),
        sucursalId: e.otraSucursal,
      }),
    ).toEqual({ ok: false, error: "SUCURSAL_FUERA_DE_ALCANCE" });
    expect(await filas(combo)).toEqual([]);
  });

  it("la lectura de la pantalla dice lo que quedó en el local, y nada de otro local", async () => {
    const combo = await crearCombo();
    valorDe(await c.casos.cambiarSaleEnLaCarta(e.gerente, pedido(combo, true)));
    const delLocal = valorDe(
      await c.consultas.saleEnLaCartaDeLasPromociones(e.gerente, { sucursalId: e.sucursal }),
    );
    expect(delLocal.find((x) => x.productoId === combo)).toEqual({
      productoId: combo,
      sale: true,
      seccionId: bebidas,
    });
    const deOtro = valorDe(
      await c.consultas.saleEnLaCartaDeLasPromociones(e.gerente, { sucursalId: e.otraSucursal }),
    );
    expect(deOtro.find((x) => x.productoId === combo)).toBeUndefined();
  });
});
