import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  montarCatalogo,
  precioDeBase,
  productoDeBase,
  valorDe,
  type EscenarioDeCatalogo,
} from "./catalogo-apoyo";
import { nombreUnico } from "./unicos";

/**
 * «No ofrecer hoy» (0174; dueño, 12/12/2026: «hoy no ofrecemos esto, tengamos o no stock») contra una base real, por el caso de uso de verdad (guard, transacción, auditoría): saca un producto (o los miembros de una
 * familia) de la carta pública y del QR de UN local, sin tocar su sección, su lugar, su ★ ni su familia, y SIN mirar el stock. Críticos: la repetición, dos pedidos a la vez (también contra «Ocultar» sobre la misma fila),
 * el aislamiento entre empresas, el permiso y el alcance, la familia en una sola transacción, y que cada marca escriba SOLO su columna.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });

describe.skipIf(base === null)("«No ofrecer hoy»: caso de uso", () => {
  let c: Awaited<ReturnType<typeof montarCatalogo>>;
  beforeAll(async () => {
    if (base !== null) c = await montarCatalogo(base);
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  /** Una empresa con una sección y tres productos con precio, y una familia agrupada con dos de ellos (más uno suelto). */
  const ensayo = async () => {
    const e = await c.escenario();
    const seccion = randomUUID();
    await c.dueno.query(
      "insert into seccion_de_vidriera (id, empresa_id, nombre, nombre_clave, orden) values ($1, $2, $3, lower($3), 0)",
      [seccion, e.empresa, nombreUnico("Bebidas")],
    );
    const producto = async (nombre: string) => {
      const id = await productoDeBase(c.dueno, e.empresa, { nombre: nombreUnico(nombre) });
      await c.dueno.query("update producto set seccion_de_vidriera_id = $2 where id = $1", [
        id,
        seccion,
      ]);
      await precioDeBase(c.dueno, {
        empresa: e.empresa,
        producto: id,
        precio: "1000",
        desde: "2026-10-01T00:00:00Z",
      });
      return id;
    };
    const cola = await producto("Cola");
    const lima = await producto("Lima");
    const agua = await producto("Agua");
    const familia = valorDe(
      await c.casos.crearFamilia(e.gerente, { id: randomUUID(), nombre: nombreUnico("Gaseosas") }),
    ).familiaId;
    valorDe(
      await c.casos.agregarProductoAFamilia(e.gerente, {
        familiaId: familia,
        productoId: cola,
        versionEsperada: 1,
      }),
    );
    valorDe(
      await c.casos.agregarProductoAFamilia(e.gerente, {
        familiaId: familia,
        productoId: lima,
        versionEsperada: 2,
      }),
    );
    return { e, seccion, familia, p: { cola, lima, agua } };
  };
  const local = (e: EscenarioDeCatalogo) => ({ tipo: "SUCURSAL", sucursalId: e.sucursal }) as const;
  const noOfrecer = (
    ctx: EscenarioDeCatalogo["gerente"],
    id: string,
    alcance: Parameters<typeof c.casos.noOfrecerHoy>[1]["alcance"],
    fuera = true,
    tipo: "PRODUCTO" | "FAMILIA" = "PRODUCTO",
  ) => c.casos.noOfrecerHoy(ctx, { renglon: { tipo, id }, alcance, fuera });
  const filas = async (e: EscenarioDeCatalogo, producto?: string) =>
    (
      await c.dueno.query<{
        producto_id: string;
        sucursal_id: string | null;
        oculto: boolean;
        fuera_de_vidriera: boolean;
      }>(
        `select producto_id, sucursal_id, oculto, fuera_de_vidriera from disponibilidad_de_producto
          where empresa_id = $1 and ($2::uuid is null or producto_id = $2) order by producto_id`,
        [e.empresa, producto ?? null],
      )
    ).rows;
  const auditorias = async (e: EscenarioDeCatalogo, accion: string) =>
    (await c.auditoria(e.empresa, accion)).length;

  it("idempotencia: no ofrecer dos veces deja una fila y una auditoría; la segunda es yaEstaba sin escribir ni auditar; volver a ofrecer también", async () => {
    const { e, p } = await ensayo();
    expect(valorDe(await noOfrecer(e.gerente, p.agua, local(e)))).toEqual({
      yaEstaba: false,
      cambiados: 1,
    });
    expect(valorDe(await noOfrecer(e.gerente, p.agua, local(e)))).toEqual({
      yaEstaba: true,
      cambiados: 0,
    });
    expect(await filas(e, p.agua)).toEqual([
      { producto_id: p.agua, sucursal_id: e.sucursal, oculto: false, fuera_de_vidriera: true },
    ]);
    expect(await auditorias(e, "PRODUCTO_FUERA_DE_LA_CARTA")).toBe(1);
    expect(valorDe(await noOfrecer(e.gerente, p.agua, local(e), false))).toEqual({
      yaEstaba: false,
      cambiados: 1,
    });
    expect(valorDe(await noOfrecer(e.gerente, p.agua, local(e), false))).toEqual({
      yaEstaba: true,
      cambiados: 0,
    });
    expect(await filas(e, p.agua)).toHaveLength(1);
    expect(await filas(e, p.agua)).toMatchObject([{ fuera_de_vidriera: false, oculto: false }]);
    expect(await auditorias(e, "PRODUCTO_VUELTO_A_LA_CARTA")).toBe(1);
    // Volver a ofrecer un producto que nunca se tocó: ya estaba, y no deja fila.
    expect(valorDe(await noOfrecer(e.gerente, p.cola, local(e), false))).toEqual({
      yaEstaba: true,
      cambiados: 0,
    });
    expect(await filas(e, p.cola)).toEqual([]);
  });

  it("la auditoría guarda quién, el producto, el local y el antes y el después", async () => {
    const { e, p } = await ensayo();
    valorDe(await noOfrecer(e.gerente, p.agua, local(e)));
    const [a] = await c.auditoria(e.empresa, "PRODUCTO_FUERA_DE_LA_CARTA");
    expect(a).toMatchObject({
      entidad: "producto",
      entidad_id: p.agua,
      antes: { fueraDeCarta: false, sucursalId: e.sucursal },
      despues: { fueraDeCarta: true, sucursalId: e.sucursal },
    });
    expect(a?.actor_persona_id).toBe(e.gerente.personaId);
  });

  it("no mira el stock: con existencia (también negativa) o un conteo abierto con cargas igual se saca de la carta, y volver a ofrecer también", async () => {
    const { e, p } = await ensayo();
    c.stock.limpiar();
    c.stock.fijarExistencia(p.agua, e.sucursal, 7);
    expect(valorDe(await noOfrecer(e.gerente, p.agua, local(e)))).toMatchObject({
      cambiados: 1,
    });
    c.stock.fijarExistencia(p.cola, e.sucursal, -2);
    c.stock.abrirConteoConCargas(p.lima, e.sucursal);
    expect(valorDe(await noOfrecer(e.gerente, p.cola, local(e)))).toMatchObject({ cambiados: 1 });
    expect(valorDe(await noOfrecer(e.gerente, p.lima, local(e)))).toMatchObject({ cambiados: 1 });
    expect(await auditorias(e, "PRODUCTO_FUERA_DE_LA_CARTA")).toBe(3);
    expect(valorDe(await noOfrecer(e.gerente, p.agua, local(e), false))).toMatchObject({
      cambiados: 1,
    });
    c.stock.limpiar();
  });

  it("independiente de «Ocultar»: cada marca escribe SOLO su columna; una no pisa la otra y cada una tiene su auditoría", async () => {
    const { e, p } = await ensayo();
    valorDe(await noOfrecer(e.gerente, p.agua, local(e)));
    valorDe(
      await c.casos.ocultarProducto(e.gerente, {
        productoId: p.agua,
        alcance: local(e),
        oculto: true,
      }),
    );
    expect(await filas(e, p.agua)).toMatchObject([{ oculto: true, fuera_de_vidriera: true }]);
    // Volver a ofrecer no muestra lo oculto; volver a mostrar no vuelve a ofrecer.
    valorDe(await noOfrecer(e.gerente, p.agua, local(e), false));
    expect(await filas(e, p.agua)).toMatchObject([{ oculto: true, fuera_de_vidriera: false }]);
    valorDe(await noOfrecer(e.gerente, p.agua, local(e)));
    valorDe(
      await c.casos.ocultarProducto(e.gerente, {
        productoId: p.agua,
        alcance: local(e),
        oculto: false,
      }),
    );
    expect(await filas(e, p.agua)).toMatchObject([{ oculto: false, fuera_de_vidriera: true }]);
    expect(await auditorias(e, "PRODUCTO_OCULTADO")).toBe(1);
    expect(await auditorias(e, "PRODUCTO_MOSTRADO")).toBe(1);
  });

  it("no toca la sección, el lugar, la ★ ni la familia del producto", async () => {
    const { e, seccion, familia, p } = await ensayo();
    await c.dueno.query(
      "insert into lugar_en_vidriera_de_producto (empresa_id, producto_id, orden, destacado, actualizado_en) values ($1, $2, 3, true, now())",
      [e.empresa, p.agua],
    );
    valorDe(await noOfrecer(e.gerente, p.agua, local(e)));
    valorDe(await noOfrecer(e.gerente, familia, local(e), true, "FAMILIA"));
    expect(
      (
        await c.dueno.query<{ seccion_de_vidriera_id: string }>(
          "select seccion_de_vidriera_id from producto where id = any($1::uuid[]) order by id",
          [[p.agua, p.cola, p.lima]],
        )
      ).rows.every((f) => f.seccion_de_vidriera_id === seccion),
    ).toBe(true);
    expect(
      (
        await c.dueno.query(
          "select orden, destacado from lugar_en_vidriera_de_producto where producto_id = $1",
          [p.agua],
        )
      ).rows,
    ).toEqual([{ orden: 3, destacado: true }]);
    expect(
      (
        await c.dueno.query<{ n: number }>(
          "select count(*)::int as n from miembro_de_familia where familia_id = $1 and quitado_en is null",
          [familia],
        )
      ).rows[0]?.n,
    ).toBe(2);
  });

  it("una familia aplica a TODOS sus miembros en una transacción, con una auditoría por producto; los que ya estaban no se cuentan ni se auditan", async () => {
    const { e, familia, p } = await ensayo();
    valorDe(await noOfrecer(e.gerente, p.cola, local(e)));
    const r = valorDe(await noOfrecer(e.gerente, familia, local(e), true, "FAMILIA"));
    expect(r).toEqual({ yaEstaba: false, cambiados: 1 });
    expect((await filas(e)).map((f) => [f.producto_id, f.fuera_de_vidriera]).sort()).toEqual(
      [p.cola, p.lima].map((id) => [id, true]).sort(),
    );
    expect(await auditorias(e, "PRODUCTO_FUERA_DE_LA_CARTA")).toBe(2);
    expect(valorDe(await noOfrecer(e.gerente, familia, local(e), true, "FAMILIA"))).toEqual({
      yaEstaba: true,
      cambiados: 0,
    });
    expect(await auditorias(e, "PRODUCTO_FUERA_DE_LA_CARTA")).toBe(2);
    expect(valorDe(await noOfrecer(e.gerente, familia, local(e), false, "FAMILIA"))).toEqual({
      yaEstaba: false,
      cambiados: 2,
    });
    expect((await filas(e)).every((f) => !f.fuera_de_vidriera)).toBe(true);
    // Una familia que no existe en la empresa (o es de otra): el producto suelto de la sección no se toca.
    expect(await noOfrecer(e.gerente, randomUUID(), local(e), true, "FAMILIA")).toEqual({
      ok: false,
      error: "FAMILIA_NO_ENCONTRADA",
    });
    expect(await filas(e, p.agua)).toEqual([]);
  });

  it("el alcance EMPRESA se rechaza (ALCANCE_NO_SOPORTADO) y no deja fila ni auditoría; la base lo soportaría, el caso de uso no lo pide", async () => {
    const { e, p } = await ensayo();
    expect(await noOfrecer(e.gerente, p.agua, { tipo: "EMPRESA" })).toEqual({
      ok: false,
      error: "ALCANCE_NO_SOPORTADO",
    });
    expect(await noOfrecer(e.administrador, p.agua, { tipo: "EMPRESA" }, false)).toEqual({
      ok: false,
      error: "ALCANCE_NO_SOPORTADO",
    });
    expect(await filas(e)).toEqual([]);
    expect(await auditorias(e, "PRODUCTO_FUERA_DE_LA_CARTA")).toBe(0);
  });

  it("permiso y alcance: el operador saca de la carta en SU local, no en otro; el administrador de una sola sucursal tampoco en la ajena", async () => {
    const { e, p } = await ensayo();
    expect(valorDe(await noOfrecer(e.operador, p.agua, local(e)))).toMatchObject({ cambiados: 1 });
    expect(
      await noOfrecer(e.operador, p.cola, { tipo: "SUCURSAL", sucursalId: e.otraSucursal }),
    ).toEqual({ ok: false, error: "SUCURSAL_FUERA_DE_ALCANCE" });
    expect(
      await noOfrecer(e.administradorDeUnaSucursal, p.cola, {
        tipo: "SUCURSAL",
        sucursalId: e.otraSucursal,
      }),
    ).toEqual({ ok: false, error: "SUCURSAL_FUERA_DE_ALCANCE" });
    // El gerente sí, en cualquiera de los dos locales.
    expect(
      valorDe(await noOfrecer(e.gerente, p.cola, { tipo: "SUCURSAL", sucursalId: e.otraSucursal })),
    ).toMatchObject({ cambiados: 1 });
    expect((await filas(e)).map((f) => f.sucursal_id).sort()).toEqual(
      [e.sucursal, e.otraSucursal].sort(),
    );
  });

  it("entradas inválidas: id mal formado, sucursal inexistente o de otra empresa; nada se escribe", async () => {
    const { e, p } = await ensayo();
    const otra = await c.escenario();
    expect(await noOfrecer(e.gerente, "no-es-un-id", local(e))).toEqual({
      ok: false,
      error: "IDENTIFICADOR_INVALIDO",
    });
    expect(
      await noOfrecer(e.gerente, p.agua, { tipo: "SUCURSAL", sucursalId: "no-es-un-id" }),
    ).toEqual({ ok: false, error: "IDENTIFICADOR_INVALIDO" });
    expect(
      await noOfrecer(e.gerente, p.agua, { tipo: "SUCURSAL", sucursalId: randomUUID() }),
    ).toMatchObject({ ok: false });
    expect(
      await noOfrecer(e.gerente, p.agua, { tipo: "SUCURSAL", sucursalId: otra.sucursal }),
    ).toMatchObject({ ok: false });
    expect(await noOfrecer(e.gerente, randomUUID(), local(e))).toEqual({
      ok: false,
      error: "PRODUCTO_NO_ENCONTRADO",
    });
    expect(await filas(e)).toEqual([]);
    expect(await filas(otra)).toEqual([]);
  });

  it("aislamiento: otra empresa no toca ni el producto ni la familia (el genérico) y no ve lo que esta empresa sacó de su carta", async () => {
    const { e, familia, p } = await ensayo();
    const otra = await c.escenario();
    expect(await noOfrecer(otra.gerente, p.agua, local(otra))).toEqual({
      ok: false,
      error: "PRODUCTO_NO_ENCONTRADO",
    });
    expect(await noOfrecer(otra.gerente, familia, local(otra), true, "FAMILIA")).toEqual({
      ok: false,
      error: "FAMILIA_NO_ENCONTRADA",
    });
    valorDe(await noOfrecer(e.gerente, p.agua, local(e)));
    expect(
      valorDe(
        await c.consultas.productosFueraDeLaCarta(otra.gerente, { sucursalId: otra.sucursal }),
      ),
    ).toEqual([]);
    expect(await filas(otra)).toEqual([]);
  });

  it("concurrencia: el mismo pedido cuatro veces a la vez (doble toque, dos pestañas) escribe una sola vez: una fila, una auditoría", async () => {
    const { e, p } = await ensayo();
    const r = await Promise.all([1, 2, 3, 4].map(() => noOfrecer(e.gerente, p.agua, local(e))));
    const salidas = r.map((x) => valorDe(x));
    expect(salidas.filter((s) => !s.yaEstaba)).toHaveLength(1);
    expect(salidas.filter((s) => s.yaEstaba)).toHaveLength(3);
    expect(await filas(e, p.agua)).toHaveLength(1);
    expect(await auditorias(e, "PRODUCTO_FUERA_DE_LA_CARTA")).toBe(1);
  });

  it("concurrencia: «no ofrecer» y «Ocultar» a la vez sobre la MISMA fila dejan las dos marcas, sin pisarse y sin dos filas", async () => {
    const { e, p } = await ensayo();
    const [a, b] = await Promise.all([
      noOfrecer(e.gerente, p.agua, local(e)),
      c.casos.ocultarProducto(e.gerente, { productoId: p.agua, alcance: local(e), oculto: true }),
    ]);
    valorDe(a);
    valorDe(b);
    expect(await filas(e, p.agua)).toEqual([
      { producto_id: p.agua, sucursal_id: e.sucursal, oculto: true, fuera_de_vidriera: true },
    ]);
    expect(await auditorias(e, "PRODUCTO_FUERA_DE_LA_CARTA")).toBe(1);
    expect(await auditorias(e, "PRODUCTO_OCULTADO")).toBe(1);
  });

  it("concurrencia: sacar y volver a ofrecer a la vez se ponen en fila: una sola fila y el estado es el de uno de los dos, nunca a medias", async () => {
    const { e, p } = await ensayo();
    valorDe(await noOfrecer(e.gerente, p.agua, local(e)));
    const r = await Promise.all([
      noOfrecer(e.gerente, p.agua, local(e), false),
      noOfrecer(e.gerente, p.agua, local(e), true),
    ]);
    r.forEach((x) => valorDe(x));
    const f = await filas(e, p.agua);
    expect(f).toHaveLength(1);
    expect(typeof f[0]?.fuera_de_vidriera).toBe("boolean");
    expect(f[0]?.oculto).toBe(false);
  });

  it("concurrencia: una familia y uno de sus miembros a la vez no se traban entre sí (mismo orden de bloqueo) y cada producto queda con una fila y una auditoría", async () => {
    const { e, familia, p } = await ensayo();
    const r = await Promise.all([
      noOfrecer(e.gerente, familia, local(e), true, "FAMILIA"),
      noOfrecer(e.gerente, p.lima, local(e)),
      noOfrecer(e.gerente, p.cola, local(e)),
    ]);
    r.forEach((x) => valorDe(x));
    expect((await filas(e)).map((f) => [f.producto_id, f.fuera_de_vidriera]).sort()).toEqual(
      [p.cola, p.lima].map((id) => [id, true]).sort(),
    );
    expect(await auditorias(e, "PRODUCTO_FUERA_DE_LA_CARTA")).toBe(2);
  });

  it("productosFueraDeLaCarta: solo los de ese local (no los de otro ni la fila de la empresa), con el alcance del operador; sin sucursal propia, el error de alcance", async () => {
    const { e, p } = await ensayo();
    valorDe(await noOfrecer(e.gerente, p.agua, local(e)));
    valorDe(await noOfrecer(e.gerente, p.cola, { tipo: "SUCURSAL", sucursalId: e.otraSucursal }));
    // Un «Ocultar» de la empresa no es «fuera de la carta».
    valorDe(
      await c.casos.ocultarProducto(e.gerente, {
        productoId: p.lima,
        alcance: { tipo: "EMPRESA" },
        oculto: true,
      }),
    );
    expect(
      valorDe(await c.consultas.productosFueraDeLaCarta(e.operador, { sucursalId: e.sucursal })),
    ).toEqual([{ productoId: p.agua }]);
    expect(
      valorDe(await c.consultas.productosFueraDeLaCarta(e.gerente, { sucursalId: e.otraSucursal })),
    ).toEqual([{ productoId: p.cola }]);
    expect(
      await c.consultas.productosFueraDeLaCarta(e.operador, { sucursalId: e.otraSucursal }),
    ).toEqual({ ok: false, error: "SUCURSAL_FUERA_DE_ALCANCE" });
    expect(await c.consultas.productosFueraDeLaCarta(e.gerente, { sucursalId: "x" })).toEqual({
      ok: false,
      error: "SUCURSAL_NO_ENCONTRADA",
    });
  });
});
