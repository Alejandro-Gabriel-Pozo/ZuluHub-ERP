import { describe, expect, it } from "vitest";
import type { ContextoOperativo } from "../contexto/contexto";
import { err, ok } from "../primitivas/resultado/resultado";
import {
  guardarLaFichaDeProducto,
  verLaFichaDeProducto,
  type DependenciasDeFichaDeProductoWeb,
} from "./ficha-de-producto-web";

/**
 * La ficha de datos de un producto (A1, T2a) con el módulo simulado: qué lee y qué pide la composición, y qué sale hacia la pantalla en cada resultado. Contra la base real,
 * `test/integracion/ficha-de-producto-web.test.ts`.
 */
const ID = "0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b";
const SECCION = "5c1d2e3f-4a5b-4c6d-8e7f-0a1b2c3d4e5f";
const SECCION_GUARDADA = { id: SECCION, nombre: "Minutas", activa: true, orden: 1, version: 1 };
const contexto = { empresaId: "e1" } as unknown as ContextoOperativo;

const PRODUCTO = {
  id: ID,
  empresaId: "e1",
  nombre: "Milanesa",
  nombreDeCocina: "MILA",
  descripcionEnCarta: "Con papas",
  codigo: "MIL-1",
  codigoDeBarras: null,
  tipo: "BIEN",
  claseDeUso: "VENDIBLE",
  unidadBaseId: "UNIDAD",
  unidadDeVentaId: "UNIDAD",
  pasoMinimo: "1",
  porcionesOfrecidas: [] as readonly number[],
  alicuota: "21",
  faltaCompletar: false,
  seVende: true,
  seccionDeCartaId: SECCION,
  activo: true,
  versionDeOpciones: 1,
  version: 4,
  foto: null,
  fotoVisible: true,
};

/** El `tx` de mentira que recibe el trabajo de la transacción falsa: las tres escrituras tienen que recibir el MISMO objeto. */
const TX_DE_MENTIRA = Object.freeze({ txDeMentira: true });

type Montaje = {
  llamadas: { que: string; entrada: unknown }[];
  registrados: string[];
  /** Los `tx` que vio cada escritura (`editarProductoEnTx`/`editarSeccionDeCartaDeProductoEnTx`/`editarFotoDeProductoEnTx`): tienen que ser el mismo objeto. */
  txsDeEscritura: unknown[];
  transacciones: number;
  ver: () => unknown;
  secciones: () => unknown;
  editar: () => unknown;
  editarSeccion: () => unknown;
  editarFoto: () => unknown;
};
const montar = (cambios: Partial<Montaje> = {}) => {
  const m: Montaje = {
    llamadas: [],
    registrados: [],
    txsDeEscritura: [],
    transacciones: 0,
    ver: () =>
      ok({
        producto: PRODUCTO,
        seccion: SECCION_GUARDADA,
        grupos: [],
        preciosVigentes: [],
        historial: [],
      }),
    secciones: () => ok([{ id: SECCION, nombre: "Minutas", orden: 1, activa: true, version: 1 }]),
    editar: () => ok({ version: 5 }),
    // Separación de la carta: segunda y tercera escritura, con la MISMA transacción que la primera, y cada una con la versión que dejó la anterior.
    editarSeccion: () => ok({ yaEstaba: false, version: 6 }),
    editarFoto: () => ok({ version: 7 }),
    ...cambios,
  };
  const d = {
    // Transacción falsa: una sola, que corre el trabajo con el MISMO `tx` (la prueba de que «Guardar» es una sola transacción). Perezosa
    // (función), igual que la real: armar las dependencias no abre ninguna conexión.
    transacciones: () => ({
      ejecutar: (_opciones: unknown, trabajo: (tx: unknown) => unknown) => {
        m.transacciones += 1;
        return Promise.resolve(trabajo(TX_DE_MENTIRA));
      },
    }),
    reglas: () => ({}),
    editarProductoEnTx: (tx: unknown, _c: unknown, entrada: unknown) => {
      m.llamadas.push({ que: "editar", entrada });
      m.txsDeEscritura.push(tx);
      return Promise.resolve(m.editar());
    },
    editarSeccionDeCartaDeProductoEnTx: (tx: unknown, _c: unknown, entrada: unknown) => {
      m.llamadas.push({ que: "editarSeccion", entrada });
      m.txsDeEscritura.push(tx);
      return Promise.resolve(m.editarSeccion());
    },
    editarFotoDeProductoEnTx: (tx: unknown, _c: unknown, entrada: unknown) => {
      m.llamadas.push({ que: "editarFoto", entrada });
      m.txsDeEscritura.push(tx);
      return Promise.resolve(m.editarFoto());
    },
    consultas: () => ({
      verProducto: (_c: unknown, entrada: unknown) => {
        m.llamadas.push({ que: "ver", entrada });
        return Promise.resolve(m.ver());
      },
      listarSeccionesDeCarta: () => {
        m.llamadas.push({ que: "secciones", entrada: null });
        return Promise.resolve(m.secciones());
      },
    }),
    respuesta: { registrar: (detalle: string) => m.registrados.push(detalle) },
  } as unknown as DependenciasDeFichaDeProductoWeb;
  return { m, d };
};

const PEDIDO = { productoId: ID, versionEsperada: 4, nombre: "Milanesa napolitana" };

describe("verLaFichaDeProducto", () => {
  it("trae los datos del producto y las secciones, y solo lo que la pantalla necesita", async () => {
    const { d } = montar();
    const r = await verLaFichaDeProducto(d, contexto, ID);
    expect(r).toEqual({
      ok: true,
      dato: {
        id: ID,
        version: 4,
        nombre: "Milanesa",
        claseDeUso: "VENDIBLE",
        unidadBaseId: "UNIDAD",
        activo: true,
        seVende: true,
        admiteAlicuota: true,
        seCompra: false,
        admiteControlDeStock: false,
        admiteFracciones: true,
        porcionesOfrecidas: [],
        porcionesPermitidas: [2, 4, 8],
        admiteStockPropio: true,
        claseAlCambiar: "REVENTA",
        esServicio: false,
        nombreDeCocina: "MILA",
        codigo: "MIL-1",
        codigoDeBarras: null,
        alicuota: "21",
        seccion: { id: SECCION, nombre: "Minutas", activa: true },
        alicuotas: ["21", "10.5", "27", "5", "2.5", "0"],
        secciones: [{ id: SECCION, nombre: "Minutas" }],
        foto: null,
        fotoVisible: true,
      },
    });
  });

  it("la sección guardada sale con su nombre y su estado, también desactivada, sin sumarla a las que se ofrecen", async () => {
    const { d } = montar({
      ver: () =>
        ok({
          producto: PRODUCTO,
          seccion: { ...SECCION_GUARDADA, nombre: "Temporada", activa: false },
          grupos: [],
          preciosVigentes: [],
          historial: [],
        }),
    });
    const r = await verLaFichaDeProducto(d, contexto, ID);
    expect(r.ok && r.dato.seccion).toEqual({ id: SECCION, nombre: "Temporada", activa: false });
    expect(r.ok && r.dato.secciones).toEqual([{ id: SECCION, nombre: "Minutas" }]);
  });

  it("un producto sin sección sale con seccion en null", async () => {
    const { d } = montar({
      ver: () =>
        ok({
          producto: { ...PRODUCTO, seccionDeCartaId: null },
          seccion: null,
          grupos: [],
          preciosVigentes: [],
          historial: [],
        }),
    });
    const r = await verLaFichaDeProducto(d, contexto, ID);
    expect(r.ok && r.dato.seccion).toBeNull();
  });

  it("una clase que no se vende sale con seVende en falso", async () => {
    const { d } = montar({
      ver: () =>
        ok({
          producto: { ...PRODUCTO, claseDeUso: "INSUMO", alicuota: null },
          seccion: null,
          grupos: [],
          preciosVigentes: [],
          historial: [],
        }),
    });
    const r = await verLaFichaDeProducto(d, contexto, ID);
    expect(r.ok && r.dato.seVende).toBe(false);
    expect(r.ok && r.dato.admiteAlicuota).toBe(true);
  });

  it("admiteFracciones: solo un producto activo que se vende y es «por unidad»; porcionesOfrecidas sale como está guardada", async () => {
    const caso = async (cambios: Record<string, unknown>) => {
      const { d } = montar({
        ver: () =>
          ok({
            producto: { ...PRODUCTO, ...cambios },
            seccion: null,
            grupos: [],
            preciosVigentes: [],
            historial: [],
          }),
      });
      const r = await verLaFichaDeProducto(d, contexto, ID);
      if (!r.ok) throw new Error("la ficha tenía que salir");
      return r.dato;
    };
    expect((await caso({})).admiteFracciones).toBe(true);
    expect((await caso({ claseDeUso: "REVENTA" })).admiteFracciones).toBe(true);
    expect((await caso({ activo: false })).admiteFracciones).toBe(false);
    expect((await caso({ claseDeUso: "INSUMO", alicuota: null })).admiteFracciones).toBe(false);
    // Por peso (unidad de venta distinta de la base, o base de masa): no se ofrecen fracciones.
    expect(
      (await caso({ unidadBaseId: "GRAMO", unidadDeVentaId: "KILOGRAMO", pasoMinimo: "0.001" }))
        .admiteFracciones,
    ).toBe(false);
    expect((await caso({ unidadBaseId: "GRAMO", unidadDeVentaId: "GRAMO" })).admiteFracciones).toBe(
      false,
    );
    expect(
      (await caso({ porcionesOfrecidas: [2, 8], pasoMinimo: "0.1250" })).porcionesOfrecidas,
    ).toEqual([2, 8]);
  });

  it("admiteControlDeStock: solo la clase que se controla y el producto activo (materia prima, insumo y reventa); el elaborado, el vendible y el desactivado, no", async () => {
    const caso = async (cambios: Record<string, unknown>) => {
      const { d } = montar({
        ver: () =>
          ok({
            producto: { ...PRODUCTO, alicuota: null, ...cambios },
            seccion: null,
            grupos: [],
            preciosVigentes: [],
            historial: [],
          }),
      });
      const r = await verLaFichaDeProducto(d, contexto, ID);
      return r.ok && r.dato.admiteControlDeStock;
    };
    for (const claseDeUso of ["MATERIA_PRIMA", "INSUMO", "REVENTA"]) {
      expect(await caso({ claseDeUso })).toBe(true);
      expect(await caso({ claseDeUso, activo: false })).toBe(false);
    }
    for (const claseDeUso of ["ELABORADO", "VENDIBLE"]) {
      expect(await caso({ claseDeUso })).toBe(false);
    }
  });

  it("admiteStockPropio: solo el elaborado y el vendible activos (la pantalla además exige la perilla `produccion`); las demás clases y el desactivado, no", async () => {
    const caso = async (cambios: Record<string, unknown>) => {
      const { d } = montar({
        ver: () =>
          ok({
            producto: { ...PRODUCTO, alicuota: null, ...cambios },
            seccion: null,
            grupos: [],
            preciosVigentes: [],
            historial: [],
          }),
      });
      const r = await verLaFichaDeProducto(d, contexto, ID);
      return r.ok && r.dato.admiteStockPropio;
    };
    for (const claseDeUso of ["ELABORADO", "VENDIBLE"]) {
      expect(await caso({ claseDeUso })).toBe(true);
      expect(await caso({ claseDeUso, activo: false })).toBe(false);
    }
    for (const claseDeUso of ["MATERIA_PRIMA", "INSUMO", "REVENTA"]) {
      expect(await caso({ claseDeUso })).toBe(false);
    }
  });

  it("un servicio (0426) no ofrece stock propio ni cambiar de clase", async () => {
    const { d } = montar({
      ver: () =>
        ok({
          producto: { ...PRODUCTO, tipo: "SERVICIO" },
          seccion: null,
          grupos: [],
          preciosVigentes: [],
          historial: [],
        }),
    });
    const r = await verLaFichaDeProducto(d, contexto, ID);
    expect(r).toMatchObject({ ok: true, dato: { admiteStockPropio: false, claseAlCambiar: null } });
  });

  it("claseAlCambiar: vendible y reventa activos se ofrecen la otra; las demás clases y el desactivado, ninguna (una sola regla: claseAlQueSeCambia)", async () => {
    const caso = async (cambios: Record<string, unknown>) => {
      const { d } = montar({
        ver: () =>
          ok({
            producto: { ...PRODUCTO, alicuota: null, ...cambios },
            seccion: null,
            grupos: [],
            preciosVigentes: [],
            historial: [],
          }),
      });
      const r = await verLaFichaDeProducto(d, contexto, ID);
      return r.ok ? r.dato.claseAlCambiar : "ERROR";
    };
    expect(await caso({ claseDeUso: "VENDIBLE" })).toBe("REVENTA");
    expect(await caso({ claseDeUso: "REVENTA" })).toBe("VENDIBLE");
    expect(await caso({ claseDeUso: "VENDIBLE", activo: false })).toBeNull();
    for (const claseDeUso of ["MATERIA_PRIMA", "INSUMO", "ELABORADO"]) {
      expect(await caso({ claseDeUso })).toBeNull();
    }
  });

  it("la ficha dice que se compra solo para materia prima, insumo y reventa, también si el producto está desactivado (una sola regla: esClaseComprable)", async () => {
    const caso = async (cambios: Record<string, unknown>) => {
      const { d } = montar({
        ver: () =>
          ok({
            producto: { ...PRODUCTO, alicuota: null, ...cambios },
            seccion: null,
            grupos: [],
            preciosVigentes: [],
            historial: [],
          }),
      });
      const r = await verLaFichaDeProducto(d, contexto, ID);
      return r.ok && r.dato.seCompra;
    };
    for (const claseDeUso of ["MATERIA_PRIMA", "INSUMO", "REVENTA"]) {
      expect(await caso({ claseDeUso })).toBe(true);
      expect(await caso({ claseDeUso, activo: false })).toBe(true);
    }
    for (const claseDeUso of ["ELABORADO", "VENDIBLE"]) {
      expect(await caso({ claseDeUso })).toBe(false);
    }
  });

  it("un id que no tiene forma de uuid no se consulta: el genérico", async () => {
    const { m, d } = montar();
    const r = await verLaFichaDeProducto(d, contexto, "no-es-un-id");
    expect(r).toEqual({
      ok: false,
      error: {
        codigo: "CATALOGO_ACCION_NO_PERMITIDA",
        clave: "catalogo.error.accion_no_permitida",
        presentacion: "AVISO",
      },
    });
    expect(m.llamadas).toEqual([]);
  });

  it("un producto que no existe (o es de otra empresa) es el genérico, sin decir cuál", async () => {
    const { d } = montar({ ver: () => ok(null) });
    const r = await verLaFichaDeProducto(d, contexto, ID);
    expect(!r.ok && r.error.codigo).toBe("CATALOGO_ACCION_NO_PERMITIDA");
  });

  it("el motivo del guard sale tal cual, sin dato alguno, y no se piden las secciones", async () => {
    const { m, d } = montar({ ver: () => err("MODULO_EN_DESARROLLO") });
    const r = await verLaFichaDeProducto(d, contexto, ID);
    expect(!r.ok && r.error.codigo).toBe("MODULO_EN_DESARROLLO");
    expect(m.llamadas.map((l) => l.que)).toEqual(["ver"]);
  });

  it("si las secciones se rechazan, sale ese motivo", async () => {
    const { d } = montar({ secciones: () => err("SIN_PERMISO") });
    const r = await verLaFichaDeProducto(d, contexto, ID);
    expect(!r.ok && r.error.codigo).toBe("SIN_PERMISO");
  });

  it("una excepción sale sin detalle y con referencia; el detalle va al registro", async () => {
    const { m, d } = montar({
      ver: () => {
        throw new Error("password authentication failed");
      },
    });
    const r = await verLaFichaDeProducto(d, contexto, ID);
    expect(!r.ok && r.error.codigo).toBe("ERROR_INTERNO");
    expect(JSON.stringify(r)).not.toContain("password");
    expect(!r.ok && r.error.referencia).toMatch(/^PD-/);
    expect(m.registrados.join(" ")).toContain("password authentication failed");
  });
});

describe("guardarLaFichaDeProducto", () => {
  it("lee el producto, pide a editarProducto el pedido completo y, con esa versión, la sección a editarSeccionDeCartaDeProducto y, con la versión que esa deja, la foto a editarFotoDeProducto (carta); las tres, en LA MISMA transacción", async () => {
    const { m, d } = montar();
    const r = await guardarLaFichaDeProducto(d, contexto, { ...PEDIDO, alicuota: "10.5" });
    expect(r).toEqual({ ok: true, dato: { productoId: ID, version: 7 } });
    expect(m.llamadas).toEqual([
      { que: "ver", entrada: { productoId: ID } },
      {
        que: "editar",
        entrada: {
          productoId: ID,
          versionEsperada: 4,
          nombre: "Milanesa napolitana",
          nombreDeCocina: "MILA",
          descripcionEnCarta: "Con papas",
          codigo: "MIL-1",
          codigoDeBarras: null,
          alicuota: "10.5",
        },
      },
      {
        que: "editarSeccion",
        // Con la versión que dejó `editar` (5), no la que vio la pantalla (4): es la SEGUNDA escritura de la misma acción «Guardar».
        entrada: { productoId: ID, versionEsperada: 5, seccionDeCartaId: SECCION },
      },
      {
        que: "editarFoto",
        // Con la versión que dejó `editarSeccion` (6): es la TERCERA escritura de la misma acción «Guardar».
        entrada: { productoId: ID, versionEsperada: 6, fotoVisible: undefined },
      },
    ]);
    // Una sola transacción abierta, y las tres escrituras corren con el MISMO `tx` (corregido tras la revisión de #924).
    expect(m.transacciones).toBe(1);
    expect(m.txsDeEscritura).toEqual([TX_DE_MENTIRA, TX_DE_MENTIRA, TX_DE_MENTIRA]);
  });

  it("si editar sale bien pero editarSeccionDeCartaDeProducto falla, el error que sale es el genérico, con la MISMA transacción que la primera (no llega a pedir la foto)", async () => {
    const { m, d } = montar({ editarSeccion: () => err("SECCION_NO_ENCONTRADA") });
    const r = await guardarLaFichaDeProducto(d, contexto, PEDIDO);
    expect(!r.ok && r.error.codigo).toBe("CATALOGO_ACCION_NO_PERMITIDA");
    expect(m.llamadas.map((l) => l.que)).toEqual(["ver", "editar", "editarSeccion"]);
    expect(m.transacciones).toBe(1);
    expect(m.txsDeEscritura).toEqual([TX_DE_MENTIRA, TX_DE_MENTIRA]);
  });

  it.each(["CUENTA_DE_IMAGEN_RETIRADA", "FOTO_DE_PRODUCTO_INVALIDA"])(
    "si editar y editarSeccion salen bien pero editarFotoDeProducto falla con %s, el error que sale es el genérico, con la MISMA transacción (atomicidad: #924/corrección, nada queda guardado; ver `test/integracion/ficha-de-producto-web.test.ts`)",
    async (errorDeLaFoto) => {
      const { m, d } = montar({ editarFoto: () => err(errorDeLaFoto) });
      const r = await guardarLaFichaDeProducto(d, contexto, PEDIDO);
      expect(!r.ok && r.error.codigo).toBe("CATALOGO_ACCION_NO_PERMITIDA");
      expect(m.llamadas.map((l) => l.que)).toEqual([
        "ver",
        "editar",
        "editarSeccion",
        "editarFoto",
      ]);
      expect(m.transacciones).toBe(1);
      expect(m.txsDeEscritura).toEqual([TX_DE_MENTIRA, TX_DE_MENTIRA, TX_DE_MENTIRA]);
    },
  );

  it("si la versión choca recién al guardar la foto, dice que los datos cambiaron", async () => {
    const { d } = montar({ editarFoto: () => err("VERSION_DESACTUALIZADA") });
    const r = await guardarLaFichaDeProducto(d, contexto, PEDIDO);
    expect(!r.ok && r.error.codigo).toBe("FISCAL_VERSION_DESACTUALIZADA");
  });

  it("limitado a sus sucursales: dice que el producto es de toda la empresa y quién lo resuelve", async () => {
    const { d } = montar({ editar: () => err("SUCURSAL_FUERA_DE_ALCANCE") });
    const r = await guardarLaFichaDeProducto(d, contexto, PEDIDO);
    expect(!r.ok && [r.error.codigo, r.error.clave]).toEqual([
      "CATALOGO_NECESITA_TODAS_LAS_SUCURSALES",
      "catalogo.error.necesita_todas_las_sucursales",
    ]);
  });

  it("un pedido sin la forma pedida es el genérico y no toca el módulo", async () => {
    const { m, d } = montar();
    for (const crudo of [
      null,
      {},
      { ...PEDIDO, productoId: "x" },
      { ...PEDIDO, versionEsperada: -1 },
    ]) {
      const r = await guardarLaFichaDeProducto(d, contexto, crudo);
      expect(!r.ok && r.error.codigo).toBe("CATALOGO_ACCION_NO_PERMITIDA");
    }
    expect(m.llamadas).toEqual([]);
  });

  it.each(["", "   ", "\t"])(
    "el nombre vacío (%j) es «Falta el nombre», asociado al campo, sin consultar",
    async (nombre) => {
      const { m, d } = montar();
      const r = await guardarLaFichaDeProducto(d, contexto, { ...PEDIDO, nombre });
      expect(r).toEqual({
        ok: false,
        error: {
          codigo: "CATALOGO_FALTA_EL_NOMBRE",
          clave: "catalogo.error.falta_el_nombre",
          presentacion: "AVISO",
          campo: "nombre",
        },
      });
      expect(m.llamadas).toEqual([]);
    },
  );

  it("un producto que no existe es el genérico y no se escribe", async () => {
    const { m, d } = montar({ ver: () => ok(null) });
    const r = await guardarLaFichaDeProducto(d, contexto, PEDIDO);
    expect(!r.ok && r.error.codigo).toBe("CATALOGO_ACCION_NO_PERMITIDA");
    expect(m.llamadas.map((l) => l.que)).toEqual(["ver"]);
  });

  it("el motivo del guard al leer sale tal cual y no se escribe", async () => {
    const { m, d } = montar({ ver: () => err("SIN_PERMISO") });
    const r = await guardarLaFichaDeProducto(d, contexto, PEDIDO);
    expect(!r.ok && r.error.codigo).toBe("SIN_PERMISO");
    expect(m.llamadas.map((l) => l.que)).toEqual(["ver"]);
  });

  it.each([
    ["PRODUCTO_DUPLICADO", "CATALOGO_NOMBRE_REPETIDO", "nombre"],
    ["CODIGO_DUPLICADO", "CATALOGO_CODIGO_REPETIDO", "codigo"],
    ["CODIGO_DE_BARRAS_INVALIDO", "CATALOGO_CODIGO_DE_BARRAS_INVALIDO", "codigoDeBarras"],
    ["ALICUOTA_REQUERIDA", "CATALOGO_ELEGI_LA_ALICUOTA", "alicuota"],
  ])("el error %s sale como %s, asociado al campo %s", async (error, codigo, campo) => {
    const { d } = montar({ editar: () => err(error) });
    const r = await guardarLaFichaDeProducto(d, contexto, PEDIDO);
    expect(!r.ok && [r.error.codigo, r.error.campo, r.error.presentacion]).toEqual([
      codigo,
      campo,
      "AVISO",
    ]);
  });

  it("dos pestañas: la segunda, con la versión vieja, lee que los datos cambiaron", async () => {
    const { d } = montar({ editar: () => err("VERSION_DESACTUALIZADA") });
    const r = await guardarLaFichaDeProducto(d, contexto, PEDIDO);
    expect(r).toEqual({
      ok: false,
      error: {
        codigo: "FISCAL_VERSION_DESACTUALIZADA",
        clave: "error.fiscal_version_desactualizada",
        presentacion: "AVISO",
      },
    });
  });

  it("el motivo del guard al escribir (módulo en desarrollo, sin permiso) sale tal cual", async () => {
    const { d } = montar({ editar: () => err("MODULO_EN_DESARROLLO") });
    const r = await guardarLaFichaDeProducto(d, contexto, PEDIDO);
    expect(!r.ok && r.error.codigo).toBe("MODULO_EN_DESARROLLO");
  });

  it("un defecto de la base sale como inesperado, con referencia y sin detalle", async () => {
    const { m, d } = montar({ editar: () => err("ERROR_DE_LA_BASE_NO_TRADUCIDO") });
    const r = await guardarLaFichaDeProducto(d, contexto, PEDIDO);
    expect(!r.ok && r.error.codigo).toBe("ERROR_INTERNO");
    expect(m.registrados).toHaveLength(1);
  });

  it("una excepción al escribir sale sin detalle y con referencia", async () => {
    const { m, d } = montar({
      editar: () => {
        throw new Error("connection terminated");
      },
    });
    const r = await guardarLaFichaDeProducto(d, contexto, PEDIDO);
    expect(!r.ok && r.error.codigo).toBe("ERROR_INTERNO");
    expect(JSON.stringify(r)).not.toContain("connection terminated");
    expect(m.registrados.join(" ")).toContain("connection terminated");
  });

  it("una clase que no se vende no manda lo que no admite, aunque el pedido lo traiga", async () => {
    const { m, d } = montar({
      ver: () =>
        ok({
          producto: {
            ...PRODUCTO,
            claseDeUso: "ELABORADO",
            nombreDeCocina: null,
            descripcionEnCarta: null,
            alicuota: null,
            seccionDeCartaId: null,
          },
          seccion: null,
          grupos: [],
          preciosVigentes: [],
          historial: [],
        }),
    });
    await guardarLaFichaDeProducto(d, contexto, { ...PEDIDO, alicuota: "21", nombreDeCocina: "X" });
    const editar = m.llamadas.find((l) => l.que === "editar")?.entrada as Record<string, unknown>;
    expect([editar["nombreDeCocina"], editar["alicuota"]]).toEqual([null, null]);
    const editarSeccion = m.llamadas.find((l) => l.que === "editarSeccion")?.entrada as Record<
      string,
      unknown
    >;
    expect(editarSeccion["seccionDeCartaId"]).toBeNull();
  });
});
