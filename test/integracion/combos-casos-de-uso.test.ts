import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { claveDeNombre } from "../../src/primitivas/texto/nombre-de-producto";
import type { EntradaDeLugar } from "../../src/modulos/catalogo/casos-de-uso/conjuntos";
import {
  grupoDeBase,
  montarCatalogo,
  nombreAlAzarDeProducto,
  nuevoId,
  opcionDeBase,
  precioDeBase,
  productoDeBase,
  valorDe,
  type EscenarioDeCatalogo,
} from "./catalogo-apoyo";

/**
 * Los casos de uso de los combos (E8, 0181) con la base real: crear, guardar el contenido, pausar y reactivar, el precio del combo, los permisos (sin acciones
 * nuevas, DEC-CAT-057), la perilla `conjuntos`, el aislamiento entre empresas, la repetición (clic doble) y la concurrencia (dos administradores guardan a la vez).
 * Previene: un combo duplicado por un reintento, dos versiones nuevas desde la misma versión vista, un combo cargado sin el extra del plan, un operador que carga
 * combos, un combo con un plato de otra sección o de otra empresa, y que el combo aparezca o se edite por los caminos del producto común.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const AHORA = "2026-01-01T00:00:00Z";

describe.skipIf(base === null)("combos: casos de uso del catálogo", () => {
  let c: Awaited<ReturnType<typeof montarCatalogo>>;
  let e: EscenarioDeCatalogo;
  const p = {
    bebidas: "",
    platos: "",
    hamburguesa: "",
    gaseosa: "",
    jugo: "",
    cafe: "",
    pechuga: "",
    insumo: "",
  };
  const o = { naranja: "", chico: "", mediano: "", fritas: "", huevo: "" };

  const seccion = async (empresa: string, nombre: string): Promise<string> => {
    const id = nuevoId();
    await c.dueno.query(
      "insert into seccion_de_vidriera (id, empresa_id, nombre, nombre_clave, orden) values ($1, $2, $3, $4, 0)",
      [id, empresa, nombre, nombre.toLowerCase()],
    );
    return id;
  };
  const vendible = async (empresa: string, nombre: string, seccionId: string | null) => {
    const id = await productoDeBase(c.dueno, empresa, { nombre: nombreAlAzarDeProducto(nombre) });
    if (seccionId !== null) {
      await c.dueno.query("update producto set seccion_de_vidriera_id = $2 where id = $1", [
        id,
        seccionId,
      ]);
    }
    await precioDeBase(c.dueno, { empresa, producto: id, precio: "1000", desde: AHORA });
    return id;
  };

  beforeAll(async () => {
    if (base === null) return;
    c = await montarCatalogo(base, { conjuntos: true, conexiones: 6 });
    e = await c.escenario();
    p.bebidas = await seccion(e.empresa, "Bebidas");
    p.platos = await seccion(e.empresa, "Platos");
    p.hamburguesa = await vendible(e.empresa, "Hamburguesa", null);
    p.gaseosa = await vendible(e.empresa, "Gaseosa", p.bebidas);
    p.jugo = await vendible(e.empresa, "Jugo", p.bebidas);
    p.cafe = await productoDeBase(c.dueno, e.empresa, { nombre: nombreAlAzarDeProducto("Cafe") });
    await c.dueno.query("update producto set seccion_de_vidriera_id = $2 where id = $1", [
      p.cafe,
      p.bebidas,
    ]);
    p.pechuga = await vendible(e.empresa, "Pechuga", p.platos);
    p.insumo = await productoDeBase(c.dueno, e.empresa, {
      nombre: nombreAlAzarDeProducto("Harina"),
      clase: "INSUMO",
    });
    const sabor = await grupoDeBase(c.dueno, e.empresa, p.jugo, {
      clase: "INCLUIDA",
      esObligatorio: true,
    });
    o.naranja = (
      await opcionDeBase(c.dueno, e.empresa, p.jugo, sabor, { nombre: "Naranja" })
    ).opcion;
    const medida = await grupoDeBase(c.dueno, e.empresa, p.cafe, {
      clase: "VARIANTE",
      esTamano: true,
    });
    o.mediano = (
      await opcionDeBase(c.dueno, e.empresa, p.cafe, medida, { nombre: "Mediano" })
    ).opcion;
    o.chico = (
      await opcionDeBase(c.dueno, e.empresa, p.cafe, medida, { nombre: "Chico", orden: 2 })
    ).opcion;
    const guarnicion = await grupoDeBase(c.dueno, e.empresa, p.pechuga, {
      clase: "INCLUIDA",
      esObligatorio: true,
    });
    o.fritas = (
      await opcionDeBase(c.dueno, e.empresa, p.pechuga, guarnicion, { nombre: "Fritas" })
    ).opcion;
    const extras = await grupoDeBase(c.dueno, e.empresa, p.pechuga, { clase: "ADICIONAL" });
    o.huevo = (
      await opcionDeBase(c.dueno, e.empresa, p.pechuga, extras, { nombre: "Huevo", recargo: "500" })
    ).opcion;
  });
  afterAll(async () => {
    await c?.cerrar();
  });

  /** Hamburguesa fija + 2 bebidas a elegir de la lista (gaseosa, o jugo de naranja). */
  const contenido = (): EntradaDeLugar[] => [
    { tipo: "FIJO", cantidad: 1, productoId: p.hamburguesa },
    {
      tipo: "ELECCION_EN_SECCION",
      cantidad: 2,
      seccionDeCartaId: p.bebidas,
      platos: [{ productoId: p.gaseosa }, { productoId: p.jugo, opcionIds: [o.naranja] }],
    },
  ];
  const pedidoDeCrear = (cambios: Partial<Parameters<typeof c.casos.crearConjunto>[1]> = {}) => ({
    id: nuevoId(),
    precioId: nuevoId(),
    versionId: nuevoId(),
    nombre: nombreAlAzarDeProducto("Combo"),
    precio: "5000",
    componentes: contenido(),
    ...cambios,
  });
  const crearCombo = async () => {
    const pedido = pedidoDeCrear();
    valorDe(await c.casos.crearConjunto(e.administrador, pedido));
    return pedido.id;
  };
  const versiones = (combo: string) =>
    c.contar("select count(*) as n from version_de_conjunto where producto_id = $1", [combo]);

  it("crear un combo deja el producto CONJUNTO, su precio de la empresa, la versión 1 con su contenido y la auditoría", async () => {
    const pedido = pedidoDeCrear();
    expect(await c.casos.crearConjunto(e.administrador, pedido)).toEqual({
      ok: true,
      valor: { productoId: pedido.id, version: 1, yaExistia: false },
    });
    const [producto] = await c.filas(
      "select clase_de_uso, alicuota_iva, se_vende, activo, unidad_base_id from producto where id = $1",
      [pedido.id],
    );
    expect(producto).toEqual({
      clase_de_uso: "CONJUNTO",
      alicuota_iva: null,
      se_vende: false,
      activo: true,
      unidad_base_id: "UNIDAD",
    });
    expect(
      await c.contar(
        "select count(*) as n from precio_de_venta where producto_id = $1 and precio = 5000",
        [pedido.id],
      ),
    ).toBe(1);
    expect(
      await c.contar("select count(*) as n from componente_de_conjunto where version_id = $1", [
        pedido.versionId,
      ]),
    ).toBe(2);
    expect(
      await c.contar("select count(*) as n from candidato_de_componente where version_id = $1", [
        pedido.versionId,
      ]),
    ).toBe(2);
    expect(
      await c.contar(
        "select count(*) as n from opcion_predefinida_de_candidato where version_id = $1",
        [pedido.versionId],
      ),
    ).toBe(1);
    const auditoria = await c.auditoria(e.empresa, "CONJUNTO_CREADO");
    const fila = auditoria.find((a) => a["entidad_id"] === pedido.id);
    expect(fila?.["entidad"]).toBe("producto");
    expect(fila?.["despues"]).toMatchObject({ precio: "5000.000000", version: 1 });
  });

  it("crear dos veces el mismo combo (mismo id y contenido) deja un producto, un precio y una versión y devuelve yaExistia; con otro contenido, ID_REUTILIZADO", async () => {
    const pedido = pedidoDeCrear();
    valorDe(await c.casos.crearConjunto(e.administrador, pedido));
    expect(await c.casos.crearConjunto(e.administrador, pedido)).toEqual({
      ok: true,
      valor: { productoId: pedido.id, version: 1, yaExistia: true },
    });
    expect(await versiones(pedido.id)).toBe(1);
    expect(
      await c.contar("select count(*) as n from precio_de_venta where producto_id = $1", [
        pedido.id,
      ]),
    ).toBe(1);
    for (const otro of [
      { precio: "5100" },
      { nombre: nombreAlAzarDeProducto("Otro") },
      { componentes: contenido().slice(0, 1) },
    ]) {
      expect(
        await c.casos.crearConjunto(e.administrador, { ...pedido, ...otro }),
        JSON.stringify(otro),
      ).toEqual({
        ok: false,
        error: "ID_REUTILIZADO",
      });
    }
    // El id de un producto común no se reusa para un combo.
    expect(await c.casos.crearConjunto(e.administrador, pedidoDeCrear({ id: p.gaseosa }))).toEqual({
      ok: false,
      error: "ID_REUTILIZADO",
    });
  });

  it("crear el mismo combo a la vez en dos pestañas (mismo id): un producto, una versión y las dos respuestas ok", async () => {
    for (let ronda = 0; ronda < 5; ronda++) {
      const pedido = pedidoDeCrear();
      c.armarBarrera(2);
      try {
        const [a, b] = await Promise.all([
          c.casos.crearConjunto(e.administrador, pedido),
          c.casos.crearConjunto(e.gerente, pedido),
        ]);
        expect(a.ok && b.ok, JSON.stringify([a, b])).toBe(true);
        expect([a, b].filter((r) => r.ok && !r.valor.yaExistia)).toHaveLength(1);
      } finally {
        c.soltarBarrera();
      }
      expect(await c.contar("select count(*) as n from producto where id = $1", [pedido.id])).toBe(
        1,
      );
      expect(await versiones(pedido.id)).toBe(1);
    }
  });

  it("un nombre ya usado por cualquier producto de la empresa es PRODUCTO_DUPLICADO", async () => {
    const nombre = String(
      (await c.filas("select nombre from producto where id = $1", [p.gaseosa]))[0]?.["nombre"],
    );
    expect(await c.casos.crearConjunto(e.administrador, pedidoDeCrear({ nombre }))).toEqual({
      ok: false,
      error: "PRODUCTO_DUPLICADO",
    });
  });

  it("guardar el contenido crea la versión siguiente y audita antes y después; lo anterior queda como estaba", async () => {
    const combo = await crearCombo();
    const nuevo: EntradaDeLugar[] = [
      { tipo: "FIJO", cantidad: 1, productoId: p.hamburguesa },
      {
        tipo: "ELECCION_EN_SECCION",
        cantidad: 1,
        seccionDeCartaId: p.bebidas,
        platos: [{ productoId: p.cafe, varianteOpcionId: o.mediano }],
      },
    ];
    expect(
      await c.casos.guardarConjunto(e.gerente, {
        productoId: combo,
        versionId: nuevoId(),
        versionEsperada: 1,
        componentes: nuevo,
      }),
    ).toEqual({
      ok: true,
      valor: { version: 2, yaExistia: false },
    });
    expect(await versiones(combo)).toBe(2);
    const guardado = await c.auditoria(e.empresa, "CONJUNTO_GUARDADO");
    const fila = guardado.find((a) => a["entidad_id"] === combo);
    expect(fila?.["antes"]).toMatchObject({ version: 1 });
    expect(fila?.["despues"]).toMatchObject({ version: 2 });
  });

  /** DEC-CAT-067: el nombre y el precio viajan con el contenido; todo o nada. `precioId` es el de la fila nueva por intento. */
  const precioDe = async (combo: string) =>
    await c.filas<{ id: string; precio: string }>(
      "select id, precio::text as precio from precio_de_venta where producto_id = $1 order by vigente_desde",
      [combo],
    );
  const datosDe = async (combo: string, cambios: Record<string, unknown> = {}) => {
    const [fila] = await c.filas<{ nombre: string }>("select nombre from producto where id = $1", [
      combo,
    ]);
    const precios = await precioDe(combo);
    return {
      nombre: fila?.nombre ?? "",
      nombreEsperado: fila?.nombre ?? "",
      precio: "5000",
      precioId: nuevoId(),
      precioIdEsperado: precios[precios.length - 1]?.id ?? null,
      ...cambios,
    };
  };
  const contenidoNuevo = (): EntradaDeLugar[] => [
    { tipo: "FIJO", cantidad: 1, productoId: p.hamburguesa },
  ];

  it("DEC-CAT-067: guardar contenido, nombre y precio a la vez los deja juntos, con el precio anterior como historial y una auditoría por cosa", async () => {
    const combo = await crearCombo();
    const nombre = nombreAlAzarDeProducto("Combo renombrado");
    const datos = await datosDe(combo, { nombre, precio: "6500.50" });
    expect(
      await c.casos.guardarConjunto(e.gerente, {
        productoId: combo,
        versionId: nuevoId(),
        versionEsperada: 1,
        componentes: contenidoNuevo(),
        datos,
      }),
    ).toEqual({ ok: true, valor: { version: 2, yaExistia: false } });
    expect(await versiones(combo)).toBe(2);
    expect(
      (await c.filas("select nombre, nombre_clave from producto where id = $1", [combo]))[0],
    ).toEqual({ nombre, nombre_clave: claveDeNombre(nombre) });
    expect((await precioDe(combo)).map((f) => f.precio)).toEqual(["5000.000000", "6500.500000"]);
    for (const accion of ["CONJUNTO_GUARDADO", "CONJUNTO_RENOMBRADO", "CONJUNTO_PRECIO_CAMBIADO"]) {
      expect(
        (await c.auditoria(e.empresa, accion)).filter((a) => a["entidad_id"] === combo),
        accion,
      ).toHaveLength(1);
    }
    const precio = (await c.auditoria(e.empresa, "CONJUNTO_PRECIO_CAMBIADO")).find(
      (a) => a["entidad_id"] === combo,
    );
    expect(precio?.["antes"]).toMatchObject({ precio: "5000.000000" });
    expect(precio?.["despues"]).toMatchObject({ precio: "6500.500000", precioId: datos.precioId });
  });

  it("DEC-CAT-067: cambiar solo el precio no crea versión de contenido ni toca el nombre; cambiar solo el nombre no toca el precio", async () => {
    const combo = await crearCombo();
    expect(
      await c.casos.guardarConjunto(e.gerente, {
        productoId: combo,
        versionId: nuevoId(),
        versionEsperada: 1,
        componentes: contenido(),
        datos: await datosDe(combo, { precio: "7000" }),
      }),
    ).toEqual({ ok: true, valor: { version: 1, yaExistia: false } });
    expect(await versiones(combo)).toBe(1);
    expect((await precioDe(combo)).map((f) => f.precio)).toEqual(["5000.000000", "7000.000000"]);
    const nombre = nombreAlAzarDeProducto("Solo nombre");
    expect(
      await c.casos.guardarConjunto(e.gerente, {
        productoId: combo,
        versionId: nuevoId(),
        versionEsperada: 1,
        componentes: contenido(),
        datos: await datosDe(combo, { nombre, precio: "7000" }),
      }),
    ).toEqual({ ok: true, valor: { version: 1, yaExistia: false } });
    expect((await precioDe(combo)).length).toBe(2);
    expect(
      (await c.auditoria(e.empresa, "CONJUNTO_RENOMBRADO")).filter(
        (a) => a["entidad_id"] === combo,
      ),
    ).toHaveLength(1);
  });

  it("DEC-CAT-067: repetir el mismo envío no duplica la fila de precio ni audita de nuevo, aunque lo esperado sea viejo (clic doble)", async () => {
    const combo = await crearCombo();
    const pedido = {
      productoId: combo,
      versionId: nuevoId(),
      versionEsperada: 1,
      componentes: contenidoNuevo(),
      datos: await datosDe(combo, { nombre: nombreAlAzarDeProducto("Doble"), precio: "8000" }),
    };
    expect(await c.casos.guardarConjunto(e.gerente, pedido)).toEqual({
      ok: true,
      valor: { version: 2, yaExistia: false },
    });
    expect(await c.casos.guardarConjunto(e.gerente, pedido)).toEqual({
      ok: true,
      valor: { version: 2, yaExistia: true },
    });
    expect(await versiones(combo)).toBe(2);
    expect((await precioDe(combo)).length).toBe(2);
    for (const accion of ["CONJUNTO_RENOMBRADO", "CONJUNTO_PRECIO_CAMBIADO"]) {
      expect(
        (await c.auditoria(e.empresa, accion)).filter((a) => a["entidad_id"] === combo),
        accion,
      ).toHaveLength(1);
    }
  });

  it("DEC-CAT-067: un precio igual al vigente (con otro precioId) no escribe nada: ni fila de precio ni auditoría", async () => {
    const combo = await crearCombo();
    expect(
      await c.casos.guardarConjunto(e.gerente, {
        productoId: combo,
        versionId: nuevoId(),
        versionEsperada: 1,
        componentes: contenido(),
        datos: await datosDe(combo, { precio: "5000.00" }),
      }),
    ).toEqual({ ok: true, valor: { version: 1, yaExistia: true } });
    expect((await precioDe(combo)).length).toBe(1);
    expect(
      (await c.auditoria(e.empresa, "CONJUNTO_PRECIO_CAMBIADO")).filter(
        (a) => a["entidad_id"] === combo,
      ),
    ).toHaveLength(0);
  });

  it("DEC-CAT-067: un nombre o un precio que otra persona ya cambió es CONJUNTO_DESACTUALIZADO y no se escribe NADA (ni el contenido)", async () => {
    const combo = await crearCombo();
    const visto = await datosDe(combo);
    valorDe(
      await c.casos.guardarConjunto(e.administrador, {
        productoId: combo,
        versionId: nuevoId(),
        versionEsperada: 1,
        componentes: contenido(),
        datos: { ...visto, precio: "5500", precioId: nuevoId() },
      }),
    );
    // Otra pestaña, con lo que vio antes: pide cambiar contenido, nombre y precio.
    expect(
      await c.casos.guardarConjunto(e.gerente, {
        productoId: combo,
        versionId: nuevoId(),
        versionEsperada: 1,
        componentes: contenidoNuevo(),
        datos: {
          ...visto,
          nombre: nombreAlAzarDeProducto("Tarde"),
          precio: "9999",
          precioId: nuevoId(),
        },
      }),
    ).toEqual({ ok: false, error: "CONJUNTO_DESACTUALIZADO" });
    expect(await versiones(combo)).toBe(1);
    expect((await precioDe(combo)).map((f) => f.precio)).toEqual(["5000.000000", "5500.000000"]);
    expect(
      (await c.filas("select nombre from producto where id = $1", [combo]))[0]?.["nombre"],
    ).toBe(visto.nombre);
  });

  it("DEC-CAT-067: un error de la base (nombre ya usado) o un precioId ajeno deshace todo: ni versión, ni precio, ni auditoría", async () => {
    const combo = await crearCombo();
    const otro = await crearCombo();
    const [ocupado] = await c.filas<{ nombre: string }>(
      "select nombre from producto where id = $1",
      [otro],
    );
    const antes = await c.auditoria(e.empresa);
    expect(
      await c.casos.guardarConjunto(e.gerente, {
        productoId: combo,
        versionId: nuevoId(),
        versionEsperada: 1,
        componentes: contenidoNuevo(),
        datos: await datosDe(combo, { nombre: ocupado?.nombre, precio: "9100" }),
      }),
    ).toEqual({ ok: false, error: "PRODUCTO_DUPLICADO" });
    const ajeno = (await precioDe(otro))[0]?.id;
    expect(
      await c.casos.guardarConjunto(e.gerente, {
        productoId: combo,
        versionId: nuevoId(),
        versionEsperada: 1,
        componentes: contenidoNuevo(),
        datos: await datosDe(combo, { precio: "9100", precioId: ajeno }),
      }),
    ).toEqual({ ok: false, error: "ID_REUTILIZADO" });
    expect(await versiones(combo)).toBe(1);
    expect((await precioDe(combo)).length).toBe(1);
    expect(await c.auditoria(e.empresa)).toHaveLength(antes.length);
  });

  it("DEC-CAT-067: quien no puede editar no cambia ni el nombre ni el precio, y otra empresa no ve el combo", async () => {
    const combo = await crearCombo();
    expect(
      await c.casos.guardarConjunto(e.operador, {
        productoId: combo,
        versionId: nuevoId(),
        versionEsperada: 1,
        componentes: contenido(),
        datos: await datosDe(combo, { nombre: nombreAlAzarDeProducto("Intruso"), precio: "1" }),
      }),
    ).toEqual({ ok: false, error: "SIN_PERMISO" });
    const otra = await c.escenario();
    expect(
      await c.casos.guardarConjunto(otra.gerente, {
        productoId: combo,
        versionId: nuevoId(),
        versionEsperada: 1,
        componentes: contenido(),
        datos: await datosDe(combo, { nombre: nombreAlAzarDeProducto("Ajeno"), precio: "1" }),
      }),
    ).toMatchObject({ ok: false });
    expect((await precioDe(combo)).length).toBe(1);
  });

  it("DEC-CAT-067: dos personas cambian el precio a la vez desde lo mismo que vieron: una gana y la otra recibe CONJUNTO_DESACTUALIZADO; queda una sola fila nueva", async () => {
    for (let ronda = 0; ronda < 3; ronda++) {
      const combo = await crearCombo();
      const visto = await datosDe(combo);
      c.armarBarrera(2);
      let resultados;
      try {
        resultados = await Promise.all([
          c.casos.guardarConjunto(e.gerente, {
            productoId: combo,
            versionId: nuevoId(),
            versionEsperada: 1,
            componentes: contenido(),
            datos: { ...visto, precio: "6100", precioId: nuevoId() },
          }),
          c.casos.guardarConjunto(e.administrador, {
            productoId: combo,
            versionId: nuevoId(),
            versionEsperada: 1,
            componentes: contenido(),
            datos: { ...visto, precio: "6200", precioId: nuevoId() },
          }),
        ]);
      } finally {
        c.soltarBarrera();
      }
      const ok = resultados.filter((r) => r.ok);
      // Una gana; la otra pierde por el control de versión (o, si la base la aborta por serialización, ve el cambio de la primera al reintentar): nunca dos precios nuevos.
      expect(ok, JSON.stringify(resultados)).toHaveLength(1);
      expect((await precioDe(combo)).length).toBe(2);
      expect(
        (await c.auditoria(e.empresa, "CONJUNTO_PRECIO_CAMBIADO")).filter(
          (a) => a["entidad_id"] === combo,
        ),
      ).toHaveLength(1);
    }
  });

  it("0189: un plato que ofrece Chico o Mediano se guarda con sus medidas en orden, se audita y repetirlo es yaExistia; una medida ajena o una sola no se guardan", async () => {
    const combo = await crearCombo();
    const conMedidas = (medidas: string[]): EntradaDeLugar[] => [
      {
        tipo: "ELECCION_EN_SECCION",
        cantidad: 1,
        seccionDeCartaId: p.bebidas,
        platos: [{ productoId: p.cafe, medidas }],
      },
    ];
    const pedido = {
      productoId: combo,
      versionId: nuevoId(),
      versionEsperada: 1,
      componentes: conMedidas([o.mediano, o.chico]),
    };
    expect(await c.casos.guardarConjunto(e.gerente, pedido)).toEqual({
      ok: true,
      valor: { version: 2, yaExistia: false },
    });
    expect(
      await c.filas<{ variante_opcion_id: string; orden: number }>(
        `select m.variante_opcion_id, m.orden from medida_de_candidato m join version_de_conjunto v on v.id = m.version_id
          where v.producto_id = $1 order by m.orden`,
        [combo],
      ),
    ).toEqual([
      { variante_opcion_id: o.mediano, orden: 1 },
      { variante_opcion_id: o.chico, orden: 2 },
    ]);
    const fila = (await c.auditoria(e.empresa, "CONJUNTO_GUARDADO")).find(
      (a) => a["entidad_id"] === combo,
    );
    expect(fila?.["despues"]).toMatchObject({
      version: 2,
      componentes: [{ platos: [{ productoId: p.cafe, medidas: [o.mediano, o.chico] }] }],
    });
    expect(await c.casos.guardarConjunto(e.gerente, { ...pedido, versionId: nuevoId() })).toEqual({
      ok: true,
      valor: { version: 2, yaExistia: true },
    });
    for (const medidas of [[o.chico], [o.chico, o.naranja]]) {
      expect(
        (
          await c.casos.guardarConjunto(e.gerente, {
            ...pedido,
            versionId: nuevoId(),
            versionEsperada: 2,
            componentes: conMedidas(medidas),
          })
        ).ok,
        medidas.join(","),
      ).toBe(false);
    }
    expect(await versiones(combo)).toBe(2);
  });

  it("0189: dos altas a la vez de la misma versión con medidas: una sola versión, sus medidas una sola vez y una sola auditoría", async () => {
    for (let ronda = 0; ronda < 5; ronda++) {
      const combo = await crearCombo();
      const componentes: EntradaDeLugar[] = [
        {
          tipo: "ELECCION_EN_SECCION",
          cantidad: 1,
          seccionDeCartaId: p.bebidas,
          platos: [{ productoId: p.cafe, medidas: [o.mediano, o.chico] }],
        },
      ];
      // Mismo contenido en dos pestañas (cada una con su id de versión): una crea, la otra ve «yaExistia» o pierde la carrera sin escribir.
      c.armarBarrera(2);
      let resultados;
      try {
        resultados = await Promise.all([
          c.casos.guardarConjunto(e.gerente, {
            productoId: combo,
            versionId: nuevoId(),
            versionEsperada: 1,
            componentes,
          }),
          c.casos.guardarConjunto(e.administrador, {
            productoId: combo,
            versionId: nuevoId(),
            versionEsperada: 1,
            componentes,
          }),
        ]);
      } finally {
        c.soltarBarrera();
      }
      for (const r of resultados) {
        if (r.ok) continue;
        const agotada =
          typeof r.error === "object" &&
          r.error !== null &&
          "tipo" in r.error &&
          r.error.tipo === "ConcurrenciaAgotada";
        expect(r.error === "CONJUNTO_DESACTUALIZADO" || agotada, JSON.stringify(r.error)).toBe(
          true,
        );
      }
      expect(resultados.filter((r) => r.ok && !r.valor.yaExistia)).toHaveLength(1);
      expect(await versiones(combo)).toBe(2);
      expect(
        await c.contar(
          `select count(*) as n from medida_de_candidato m join version_de_conjunto v on v.id = m.version_id
            where v.producto_id = $1`,
          [combo],
        ),
      ).toBe(2);
      expect(
        (await c.auditoria(e.empresa, "CONJUNTO_GUARDADO")).filter(
          (a) => a["entidad_id"] === combo,
        ),
      ).toHaveLength(1);
    }
  });

  /** 0190: una bebida a elegir entre la gaseosa (Bebidas), la pechuga (Platos) y la hamburguesa (sin sección). */
  const listaMixta = (platos = [p.gaseosa, p.pechuga, p.hamburguesa]): EntradaDeLugar[] => [
    {
      tipo: "ELECCION_EN_LISTA",
      cantidad: 1,
      platos: platos.map((productoId) => ({ productoId })),
    },
  ];

  it("0190: un lugar con platos de varias secciones se guarda sin sección, se audita y repetirlo es yaExistia", async () => {
    const combo = await crearCombo();
    const pedido = {
      productoId: combo,
      versionId: nuevoId(),
      versionEsperada: 1,
      componentes: listaMixta(),
    };
    expect(await c.casos.guardarConjunto(e.gerente, pedido)).toEqual({
      ok: true,
      valor: { version: 2, yaExistia: false },
    });
    expect(
      await c.filas<{ tipo: string; seccion_de_vidriera_id: string | null; candidatos: number }>(
        `select c.tipo, c.seccion_de_vidriera_id, c.candidatos from componente_de_conjunto c join version_de_conjunto v on v.id = c.version_id
          where v.producto_id = $1 and v.numero = 2`,
        [combo],
      ),
    ).toEqual([{ tipo: "ELECCION_EN_LISTA", seccion_de_vidriera_id: null, candidatos: 3 }]);
    const fila = (await c.auditoria(e.empresa, "CONJUNTO_GUARDADO")).find(
      (a) => a["entidad_id"] === combo,
    );
    expect(fila?.["despues"]).toMatchObject({
      version: 2,
      componentes: [{ tipo: "ELECCION_EN_LISTA", platos: [{ productoId: p.gaseosa }, {}, {}] }],
    });
    expect(JSON.stringify(fila?.["despues"])).not.toContain("seccionDeCartaId");
    expect(await c.casos.guardarConjunto(e.gerente, { ...pedido, versionId: nuevoId() })).toEqual({
      ok: true,
      valor: { version: 2, yaExistia: true },
    });
    expect(await versiones(combo)).toBe(2);
  });

  it("0190: la lista mixta se valida contra los productos de la empresa y no escribe nada si falla", async () => {
    const otra = await c.escenario();
    const deOtra = await productoDeBase(c.dueno, otra.empresa, {
      nombre: nombreAlAzarDeProducto("Ajeno"),
    });
    const combo = await crearCombo();
    const casos: [EntradaDeLugar[], unknown][] = [
      [listaMixta([]), { codigo: "LISTA_CON_POCOS_PLATOS", posicion: 1 }],
      [listaMixta([p.gaseosa]), { codigo: "LISTA_CON_POCOS_PLATOS", posicion: 1 }],
      [
        listaMixta([p.gaseosa, p.gaseosa]),
        { codigo: "PLATO_REPETIDO", posicion: 1, productoId: p.gaseosa },
      ],
      [
        listaMixta([p.gaseosa, deOtra]),
        { codigo: "CANDIDATO_INVALIDO", posicion: 1, productoId: deOtra, causa: "NO_EXISTE" },
      ],
      [
        listaMixta([p.gaseosa, combo]),
        { codigo: "CANDIDATO_INVALIDO", posicion: 1, productoId: combo, causa: "ES_CONJUNTO" },
      ],
      [
        listaMixta([p.gaseosa, p.insumo]),
        { codigo: "CANDIDATO_INVALIDO", posicion: 1, productoId: p.insumo, causa: "NO_SE_VENDE" },
      ],
      [
        listaMixta([p.gaseosa, p.cafe]),
        {
          codigo: "CANDIDATO_INVALIDO",
          posicion: 1,
          productoId: p.cafe,
          causa: "MEDIDA_NO_FIJADA",
        },
      ],
    ];
    for (const [componentes, error] of casos) {
      expect(
        await c.casos.guardarConjunto(e.gerente, {
          productoId: combo,
          versionId: nuevoId(),
          versionEsperada: 1,
          componentes,
        }),
        JSON.stringify(error),
      ).toEqual({ ok: false, error });
    }
    expect(await versiones(combo)).toBe(1);
    // Con la medida fijada, o con medidas a elegir, el café entra a la lista mixta.
    expect(
      await c.casos.guardarConjunto(e.gerente, {
        productoId: combo,
        versionId: nuevoId(),
        versionEsperada: 1,
        componentes: [
          {
            tipo: "ELECCION_EN_LISTA",
            cantidad: 1,
            platos: [
              { productoId: p.pechuga },
              { productoId: p.cafe, medidas: [o.chico, o.mediano] },
            ],
          },
        ],
      }),
    ).toEqual({ ok: true, valor: { version: 2, yaExistia: false } });
  });

  it("0190: dos altas a la vez de la misma versión con lista mixta: una sola versión, sus platos una sola vez y una sola auditoría", async () => {
    for (let ronda = 0; ronda < 5; ronda++) {
      const combo = await crearCombo();
      const componentes = listaMixta();
      c.armarBarrera(2);
      let resultados;
      try {
        resultados = await Promise.all([
          c.casos.guardarConjunto(e.gerente, {
            productoId: combo,
            versionId: nuevoId(),
            versionEsperada: 1,
            componentes,
          }),
          c.casos.guardarConjunto(e.administrador, {
            productoId: combo,
            versionId: nuevoId(),
            versionEsperada: 1,
            componentes,
          }),
        ]);
      } finally {
        c.soltarBarrera();
      }
      for (const r of resultados) {
        if (r.ok) continue;
        const agotada =
          typeof r.error === "object" &&
          r.error !== null &&
          "tipo" in r.error &&
          r.error.tipo === "ConcurrenciaAgotada";
        expect(r.error === "CONJUNTO_DESACTUALIZADO" || agotada, JSON.stringify(r.error)).toBe(
          true,
        );
      }
      expect(resultados.filter((r) => r.ok && !r.valor.yaExistia)).toHaveLength(1);
      expect(await versiones(combo)).toBe(2);
      expect(
        await c.contar(
          `select count(*) as n from candidato_de_componente k join version_de_conjunto v on v.id = k.version_id
            where v.producto_id = $1 and v.numero = 2`,
          [combo],
        ),
      ).toBe(3);
      expect(
        (await c.auditoria(e.empresa, "CONJUNTO_GUARDADO")).filter(
          (a) => a["entidad_id"] === combo,
        ),
      ).toHaveLength(1);
    }
  });

  it("guardar dos veces el mismo contenido no crea otra versión ni audita: yaExistia, aunque la versión esperada sea vieja", async () => {
    const combo = await crearCombo();
    const cuantas = async () =>
      c.contar(
        "select count(*) as n from auditoria_empresa where entidad_id = $1 and accion = 'CONJUNTO_GUARDADO'",
        [combo],
      );
    const pedido = {
      productoId: combo,
      versionId: nuevoId(),
      versionEsperada: 1,
      componentes: contenido().slice(0, 1),
    };
    valorDe(await c.casos.guardarConjunto(e.gerente, pedido));
    expect(await c.casos.guardarConjunto(e.gerente, { ...pedido, versionId: nuevoId() })).toEqual({
      ok: true,
      valor: { version: 2, yaExistia: true },
    });
    expect(await versiones(combo)).toBe(2);
    expect(await cuantas()).toBe(1);
  });

  it("dos guardados a la vez del mismo combo con la misma versión esperada: uno gana y el otro CONJUNTO_DESACTUALIZADO; una sola versión nueva", async () => {
    for (let ronda = 0; ronda < 5; ronda++) {
      const combo = await crearCombo();
      const a: EntradaDeLugar[] = [{ tipo: "FIJO", cantidad: 1, productoId: p.hamburguesa }];
      const b: EntradaDeLugar[] = [{ tipo: "FIJO", cantidad: 2, productoId: p.hamburguesa }];
      c.armarBarrera(2);
      try {
        const resultados = await Promise.all([
          c.casos.guardarConjunto(e.gerente, {
            productoId: combo,
            versionId: nuevoId(),
            versionEsperada: 1,
            componentes: a,
          }),
          c.casos.guardarConjunto(e.administrador, {
            productoId: combo,
            versionId: nuevoId(),
            versionEsperada: 1,
            componentes: b,
          }),
        ]);
        expect(resultados.filter((r) => r.ok)).toHaveLength(1);
        for (const r of resultados) {
          if (r.ok) continue;
          // El que pierde ve la versión nueva (`CONJUNTO_DESACTUALIZADO`) o, si la repetición del adaptador se agota bajo SERIALIZABLE, no escribe nada.
          const agotada =
            typeof r.error === "object" &&
            r.error !== null &&
            "tipo" in r.error &&
            r.error.tipo === "ConcurrenciaAgotada";
          expect(r.error === "CONJUNTO_DESACTUALIZADO" || agotada, JSON.stringify(r.error)).toBe(
            true,
          );
        }
      } finally {
        c.soltarBarrera();
      }
      expect(await versiones(combo)).toBe(2);
    }
  });

  it("pausar y reactivar dos veces es yaEstaba la segunda, sin escribir ni auditar", async () => {
    const combo = await crearCombo();
    expect(await c.casos.pausarConjunto(e.gerente, { productoId: combo })).toEqual({
      ok: true,
      valor: { yaEstaba: false },
    });
    expect(await c.casos.pausarConjunto(e.gerente, { productoId: combo })).toEqual({
      ok: true,
      valor: { yaEstaba: true },
    });
    expect(
      await c.contar(
        "select count(*) as n from auditoria_empresa where entidad_id = $1 and accion = 'CONJUNTO_PAUSADO'",
        [combo],
      ),
    ).toBe(1);
    expect((await c.filas("select activo from producto where id = $1", [combo]))[0]).toEqual({
      activo: false,
    });
    expect(await c.casos.reactivarConjunto(e.gerente, { productoId: combo })).toEqual({
      ok: true,
      valor: { yaEstaba: false },
    });
    expect(await c.casos.reactivarConjunto(e.gerente, { productoId: combo })).toEqual({
      ok: true,
      valor: { yaEstaba: true },
    });
    expect(
      await c.contar(
        "select count(*) as n from auditoria_empresa where entidad_id = $1 and accion = 'CONJUNTO_REACTIVADO'",
        [combo],
      ),
    ).toBe(1);
  });

  it("el contenido se valida contra los productos de la empresa: cada causa de E8 §3.3 y §11.3, y nada se escribe", async () => {
    const otra = await c.escenario();
    const deOtra = await productoDeBase(c.dueno, otra.empresa, {
      nombre: nombreAlAzarDeProducto("Ajeno"),
    });
    const combo = await crearCombo();
    const casos: [EntradaDeLugar[], unknown][] = [
      [[], { codigo: "CONJUNTO_SIN_COMPONENTES" }],
      [
        [{ tipo: "FIJO", cantidad: 10, productoId: p.hamburguesa }],
        { codigo: "CANTIDAD_INVALIDA", posicion: 1 },
      ],
      [
        [{ tipo: "FIJO", cantidad: 1, productoId: deOtra }],
        { codigo: "COMPONENTE_INVALIDO", posicion: 1, causa: "NO_EXISTE" },
      ],
      [
        [{ tipo: "FIJO", cantidad: 1, productoId: combo }],
        { codigo: "COMPONENTE_INVALIDO", posicion: 1, causa: "ES_CONJUNTO" },
      ],
      [
        [{ tipo: "FIJO", cantidad: 1, productoId: p.insumo }],
        { codigo: "COMPONENTE_INVALIDO", posicion: 1, causa: "NO_SE_VENDE" },
      ],
      [
        [{ tipo: "FIJO", cantidad: 1, productoId: p.cafe }],
        { codigo: "COMPONENTE_INVALIDO", posicion: 1, causa: "TIENE_VARIANTE" },
      ],
      [
        [{ tipo: "ELECCION_EN_SECCION", cantidad: 1, seccionDeCartaId: nuevoId() }],
        { codigo: "COMPONENTE_INVALIDO", posicion: 1, causa: "SECCION_NO_EXISTE" },
      ],
      [
        [
          {
            tipo: "ELECCION_EN_SECCION",
            cantidad: 1,
            seccionDeCartaId: p.bebidas,
            platos: [{ productoId: p.pechuga }],
          },
        ],
        {
          codigo: "CANDIDATO_INVALIDO",
          posicion: 1,
          productoId: p.pechuga,
          causa: "NO_ES_DE_LA_SECCION",
        },
      ],
      [
        [
          {
            tipo: "ELECCION_EN_SECCION",
            cantidad: 1,
            seccionDeCartaId: p.bebidas,
            platos: [{ productoId: p.cafe }],
          },
        ],
        {
          codigo: "CANDIDATO_INVALIDO",
          posicion: 1,
          productoId: p.cafe,
          causa: "MEDIDA_NO_FIJADA",
        },
      ],
      [
        [
          {
            tipo: "ELECCION_EN_SECCION",
            cantidad: 1,
            seccionDeCartaId: p.platos,
            platos: [{ productoId: p.pechuga, opcionIds: [o.huevo] }],
          },
        ],
        {
          codigo: "OPCION_PREDEFINIDA_INVALIDA",
          posicion: 1,
          productoId: p.pechuga,
          causa: "ES_ADICIONAL",
        },
      ],
      [
        [
          {
            tipo: "ELECCION_EN_SECCION",
            cantidad: 1,
            seccionDeCartaId: p.platos,
            platos: [{ productoId: p.pechuga, opcionIds: [o.naranja] }],
          },
        ],
        {
          codigo: "OPCION_PREDEFINIDA_INVALIDA",
          posicion: 1,
          productoId: p.pechuga,
          causa: "NO_ES_DEL_PRODUCTO",
        },
      ],
      [[{ tipo: "FIJO", cantidad: 1, productoId: "no-es-un-uuid" }], "IDENTIFICADOR_INVALIDO"],
    ];
    for (const [componentes, error] of casos) {
      expect(
        await c.casos.crearConjunto(e.administrador, pedidoDeCrear({ componentes })),
        JSON.stringify(componentes),
      ).toEqual({ ok: false, error });
      expect(
        await c.casos.guardarConjunto(e.gerente, {
          productoId: combo,
          versionId: nuevoId(),
          versionEsperada: 1,
          componentes,
        }),
      ).toEqual({ ok: false, error });
    }
    expect(await versiones(combo)).toBe(1);
    // Un plato de lista con su medida y su opción incluida, y uno pausado (se activa a mano: menú ejecutivo), sí se guardan.
    await c.dueno.query("update producto set activo = false where id = $1", [p.jugo]);
    expect(
      await c.casos.guardarConjunto(e.gerente, {
        productoId: combo,
        versionId: nuevoId(),
        versionEsperada: 1,
        componentes: [
          {
            tipo: "ELECCION_EN_SECCION",
            cantidad: 1,
            seccionDeCartaId: p.bebidas,
            platos: [{ productoId: p.cafe, varianteOpcionId: o.mediano }, { productoId: p.jugo }],
          },
          {
            tipo: "ELECCION_EN_SECCION",
            cantidad: 1,
            seccionDeCartaId: p.platos,
            platos: [{ productoId: p.pechuga, opcionIds: [o.fritas] }],
          },
        ],
      }),
    ).toEqual({ ok: true, valor: { version: 2, yaExistia: false } });
    await c.dueno.query("update producto set activo = true where id = $1", [p.jugo]);
  });

  it("permisos sin acciones nuevas (DEC-CAT-057): el operador no carga, guarda, pausa ni reactiva combos", async () => {
    const combo = await crearCombo();
    expect(await c.casos.crearConjunto(e.operador, pedidoDeCrear())).toEqual({
      ok: false,
      error: "SIN_PERMISO",
    });
    expect(
      await c.casos.guardarConjunto(e.operador, {
        productoId: combo,
        versionId: nuevoId(),
        versionEsperada: 1,
        componentes: contenido(),
      }),
    ).toEqual({ ok: false, error: "SIN_PERMISO" });
    expect(await c.casos.pausarConjunto(e.operador, { productoId: combo })).toEqual({
      ok: false,
      error: "SIN_PERMISO",
    });
    expect(await c.casos.reactivarConjunto(e.operador, { productoId: combo })).toEqual({
      ok: false,
      error: "SIN_PERMISO",
    });
  });

  it("sin la perilla `conjuntos`: crear y cambiar el contenido dan FUNCION_NO_INCLUIDA; pausar y reactivar lo ya cargado siguen andando", async () => {
    const combo = await crearCombo();
    c.perillaDeConjuntos(false);
    try {
      const sinExtra = {
        ok: false,
        error: { codigo: "FUNCION_NO_INCLUIDA", perilla: "conjuntos" },
      };
      expect(await c.casos.crearConjunto(e.administrador, pedidoDeCrear())).toEqual(sinExtra);
      expect(
        await c.casos.guardarConjunto(e.gerente, {
          productoId: combo,
          versionId: nuevoId(),
          versionEsperada: 1,
          componentes: contenido().slice(0, 1),
        }),
      ).toEqual(sinExtra);
      expect(await c.casos.pausarConjunto(e.gerente, { productoId: combo })).toEqual({
        ok: true,
        valor: { yaEstaba: false },
      });
      expect(await c.casos.reactivarConjunto(e.gerente, { productoId: combo })).toEqual({
        ok: true,
        valor: { yaEstaba: false },
      });
    } finally {
      c.perillaDeConjuntos(true);
    }
  });

  it("aislamiento: otra empresa no guarda, pausa ni ve el combo de ésta (mismo error que si no existiera)", async () => {
    const combo = await crearCombo();
    const otra = await c.escenario();
    expect(
      await c.casos.guardarConjunto(otra.gerente, {
        productoId: combo,
        versionId: nuevoId(),
        versionEsperada: 1,
        componentes: contenido(),
      }),
    ).toEqual({ ok: false, error: "PRODUCTO_NO_ENCONTRADO" });
    expect(await c.casos.pausarConjunto(otra.gerente, { productoId: combo })).toEqual({
      ok: false,
      error: "PRODUCTO_NO_ENCONTRADO",
    });
    expect(await versiones(combo)).toBe(1);
  });

  it("los caminos del producto común no ven un combo: ni ficha, ni lista, ni editar ni desactivar; su precio sí se cambia (empresa y sucursal)", async () => {
    const combo = await crearCombo();
    expect(valorDe(await c.consultas.verProducto(e.gerente, { productoId: combo }))).toBeNull();
    expect(
      valorDe(await c.consultas.listarProductos(e.gerente, {})).productos.some(
        (x) => x.id === combo,
      ),
    ).toBe(false);
    expect(await c.casos.desactivarProducto(e.gerente, { productoId: combo })).toEqual({
      ok: false,
      error: "PRODUCTO_NO_ENCONTRADO",
    });
    const vigente = String(
      (await c.filas("select id from precio_de_venta where producto_id = $1", [combo]))[0]?.["id"],
    );
    const deEmpresa = nuevoId();
    expect(
      await c.casos.cambiarPrecio(e.gerente, {
        precioId: deEmpresa,
        productoId: combo,
        opcionId: null,
        sucursalId: null,
        precioIdEsperado: vigente,
        precio: "5500",
      }),
    ).toMatchObject({ ok: true, valor: { precioId: deEmpresa, yaExistia: false } });
    expect(
      await c.casos.cambiarPrecio(e.gerente, {
        precioId: nuevoId(),
        productoId: combo,
        opcionId: null,
        sucursalId: e.sucursal,
        precioIdEsperado: null,
        precio: "4800",
      }),
    ).toMatchObject({ ok: true, valor: { yaExistia: false } });
    expect(
      await c.contar("select count(*) as n from precio_de_venta where producto_id = $1", [combo]),
    ).toBe(3);
  });
});
