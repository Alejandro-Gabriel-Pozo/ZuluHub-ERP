import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { leerCarta, type CartaLeida } from "../../scripts/carta-de-cliente";
import {
  cargarCarta,
  type CasosDeLaCarga,
  type InformeDeLaCarga,
} from "../../scripts/cargar-carta-de-cliente";
import { montarCatalogo, nuevoId, valorDe, type EscenarioDeCatalogo } from "./catalogo-apoyo";

/**
 * Carga de la carta de un cliente contra una base real, con el rol de la aplicación y el contexto firmado: idempotencia (la misma carta dos veces), `ver` que no escribe, dos cargas a la vez,
 * corte a mitad (nada queda visible a medias), aislamiento entre empresas, sin permiso, rechazos, «difiere» (lo cambiado después no se pisa) y dinero exacto en ARS.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const cartaCruda = () => ({
  version: 1,
  moneda: "ARS",
  secciones: [
    { clave: "platos", nombre: "Platos" },
    { clave: "bebidas", nombre: "Bebidas" },
  ],
  productos: [
    {
      clave: "milanesa-de-carne",
      nombre: "Milanesa de carne",
      claseDeUso: "VENDIBLE",
      alicuota: "21",
      seccion: "platos",
      descripcion: "Con guarnición a elección",
      precio: "12500.50",
      grupos: [
        {
          clave: "guarnicion",
          nombre: "Guarnición",
          esObligatorio: true,
          admiteVarias: false,
          opciones: [
            { clave: "papas", nombre: "Papas fritas" },
            { clave: "pure", nombre: "Puré" },
          ],
        },
      ],
    },
    {
      clave: "milanesa-de-pollo",
      nombre: "Milanesa de pollo",
      claseDeUso: "VENDIBLE",
      alicuota: "21",
      seccion: "platos",
      precio: "11000",
    },
    {
      clave: "cafe",
      nombre: "Café",
      claseDeUso: "VENDIBLE",
      alicuota: "21",
      seccion: "bebidas",
      precio: "4000.00",
      grupos: [
        {
          clave: "tamano",
          nombre: "Tamaño",
          clase: "VARIANTE",
          esObligatorio: true,
          admiteVarias: false,
          opciones: [
            { clave: "chico", nombre: "Chico", recargo: "0.00" },
            { clave: "mediano", nombre: "Mediano", recargo: "100.00" },
            { clave: "grande", nombre: "Grande", recargo: "300.00" },
          ],
        },
      ],
    },
    {
      clave: "agua",
      nombre: "Agua mineral",
      claseDeUso: "REVENTA",
      alicuota: "21",
      seccion: "bebidas",
      precio: "2500",
    },
  ],
  familias: [
    {
      clave: "milanesas",
      nombre: "Milanesas",
      agruparEnCarta: true,
      productos: ["milanesa-de-carne", "milanesa-de-pollo"],
    },
    {
      clave: "bebidas-propuesta",
      nombre: "Bebidas propuestas",
      propuesta: true,
      productos: ["cafe", "agua"],
    },
  ],
});

const leida = (): CartaLeida => {
  const r = leerCarta(cartaCruda());
  if (!r.ok) throw new Error(r.problemas.join(" | "));
  return r.carta;
};

describe.skipIf(base === null)("carga de la carta contra una base real", () => {
  let c: Awaited<ReturnType<typeof montarCatalogo>>;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCatalogo(base);
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const cargar = (
    e: EscenarioDeCatalogo,
    modo: "ver" | "aplicar",
    extra: {
      casos?: CasosDeLaCarga;
      contexto?: EscenarioDeCatalogo["gerente"];
      carta?: CartaLeida;
    } = {},
  ): Promise<InformeDeLaCarga> =>
    cargarCarta({
      modo,
      carta: extra.carta ?? leida(),
      contexto: extra.contexto ?? e.gerente,
      casos: extra.casos ?? c.casos,
      consultas: c.consultas,
    });
  const filasDeEmpresa = (tabla: string, empresa: string) =>
    c.contar(`select count(*) as n from ${tabla} where empresa_id = $1`, [empresa]);
  const huella = async (empresa: string) => ({
    productos: await filasDeEmpresa("producto", empresa),
    secciones: await filasDeEmpresa("seccion_de_vidriera", empresa),
    precios: await filasDeEmpresa("precio_de_venta", empresa),
    grupos: await filasDeEmpresa("grupo_de_elecciones", empresa),
    auditoria: await filasDeEmpresa("auditoria_empresa", empresa),
  });
  const acciones = (i: InformeDeLaCarga, accion: string) =>
    i.renglones.filter((r) => r.accion === accion);

  it("`ver` lista lo que crearía y NO escribe nada", async () => {
    const e = await c.escenario();
    const antes = await huella(e.empresa);
    const informe = await cargar(e, "ver");
    expect(informe.ok).toBe(true);
    expect(informe.modo).toBe("ver");
    expect(informe.cuenta.CREAR).toBeGreaterThan(0);
    expect(informe.cuenta.SIN_CAMBIOS).toBe(0);
    expect(acciones(informe, "NO_CARGADA").map((r) => r.clave)).toEqual(["bebidas-propuesta"]);
    expect(await huella(e.empresa)).toEqual(antes);
  });

  it("aplicar carga todo; repetirlo da «sin cambios» y no escribe ni audita nada (idempotencia)", async () => {
    const e = await c.escenario();
    const primera = await cargar(e, "aplicar");
    expect(primera.ok).toBe(true);
    expect(primera.cuenta.FALLA).toBe(0);
    expect(await filasDeEmpresa("producto", e.empresa)).toBe(4);
    expect(await filasDeEmpresa("seccion_de_vidriera", e.empresa)).toBe(2);
    const despues = await huella(e.empresa);

    const segunda = await cargar(e, "aplicar");
    expect(segunda.ok).toBe(true);
    expect(segunda.cuenta.CREAR).toBe(0);
    expect(acciones(segunda, "SIN_CAMBIOS").length).toBeGreaterThan(0);
    expect(await huella(e.empresa)).toEqual(despues);
    expect(segunda.ids).toEqual(primera.ids);
    // Tres corridas más, mismo resultado.
    for (let i = 0; i < 3; i += 1) expect((await cargar(e, "aplicar")).cuenta.CREAR).toBe(0);
    expect(await huella(e.empresa)).toEqual(despues);
  });

  it("deja cada cosa donde va: secciones, familia confirmada, precios en ARS exactos y por tamaño; la propuesta no", async () => {
    const e = await c.escenario();
    const informe = await cargar(e, "aplicar");
    const ids = informe.ids;
    const precio = async (clave: string) =>
      (
        await c.filas<{ precio: string }>(
          "select precio::text as precio from precio_de_venta where empresa_id = $1 and id = $2",
          [e.empresa, ids[clave]],
        )
      )[0]?.precio;
    expect(await precio("precio:milanesa-de-carne")).toBe("12500.500000");
    expect(await precio("precio:milanesa-de-pollo")).toBe("11000.000000");
    expect(await precio("precio:cafe/tamano/chico")).toBe("4000.000000");
    expect(await precio("precio:cafe/tamano/mediano")).toBe("4100.000000");
    expect(await precio("precio:cafe/tamano/grande")).toBe("4300.000000");
    // El producto con variante no tiene precio propio.
    expect(await precio("precio:cafe")).toBeUndefined();
    const secciones = await c.filas<{ nombre: string; n: string }>(
      `select s.nombre, count(p.id)::text as n from seccion_de_vidriera s
         left join producto p on p.seccion_de_vidriera_id = s.id and p.empresa_id = s.empresa_id
        where s.empresa_id = $1 group by s.nombre order by s.nombre`,
      [e.empresa],
    );
    expect(secciones).toEqual([
      { nombre: "Bebidas", n: "2" },
      { nombre: "Platos", n: "2" },
    ]);
    const familias = await c.filas<{ nombre: string; agrupar_en_vidriera: boolean }>(
      "select nombre, agrupar_en_vidriera from familia_de_producto where empresa_id = $1",
      [e.empresa],
    );
    expect(familias).toEqual([{ nombre: "Milanesas", agrupar_en_vidriera: true }]);
    // El id del producto es el estable: el de la carta de esta empresa.
    const productos = await c.filas<{ id: string }>(
      "select id from producto where empresa_id = $1",
      [e.empresa],
    );
    expect(productos.map((p) => p.id).sort()).toEqual(
      ["milanesa-de-carne", "milanesa-de-pollo", "cafe", "agua"]
        .map((k) => ids[`producto:${k}`])
        .sort(),
    );
    // Auditoría: cada caso de uso dejó su registro a nombre de la persona del contexto.
    const auditorias = await c.filas<{ n: string }>(
      "select count(*)::text as n from auditoria_empresa where empresa_id = $1 and actor_persona_id = $2",
      [e.empresa, e.personaDelGerente],
    );
    expect(Number(auditorias[0]?.n)).toBeGreaterThan(10);
  });

  it("dos cargas a la vez: las dos terminan bien y no queda nada duplicado (concurrencia)", async () => {
    const e = await c.escenario();
    const [uno, dos] = await Promise.all([cargar(e, "aplicar"), cargar(e, "aplicar")]);
    // Una puede perder una carrera de versiones: se repite y la segunda pasada cierra todo.
    for (const r of [uno, dos]) expect(r.cuenta.RECHAZO).toBe(0);
    const tercera = await cargar(e, "aplicar");
    expect(tercera.ok).toBe(true);
    expect(tercera.cuenta.CREAR).toBe(0);
    expect(await filasDeEmpresa("producto", e.empresa)).toBe(4);
    expect(await filasDeEmpresa("seccion_de_vidriera", e.empresa)).toBe(2);
    expect(
      await c.contar(
        "select count(*) as n from precio_de_venta where empresa_id = $1 and sucursal_id is null",
        [e.empresa],
      ),
      // milanesa ×2, café ×3 tamaños y agua ×1.
    ).toBe(6);
    expect(
      await c.contar("select count(*) as n from familia_de_producto where empresa_id = $1", [
        e.empresa,
      ]),
    ).toBe(1);
    expect(
      await c.contar("select count(*) as n from grupo_de_elecciones where empresa_id = $1", [
        e.empresa,
      ]),
    ).toBe(2);
  });

  it("si la corrida se corta a mitad, ningún producto queda visible a medias (sin sección = fuera de la carta) y repetirla sigue donde quedó", async () => {
    const e = await c.escenario();
    let llamadas = 0;
    const cortada: CasosDeLaCarga = {
      ...c.casos,
      cambiarPrecio: (contexto, entrada) => {
        llamadas += 1;
        if (llamadas === 3) throw new Error("se cortó la luz");
        return c.casos.cambiarPrecio(contexto, entrada);
      },
    };
    await expect(cargar(e, "aplicar", { casos: cortada })).rejects.toThrow("se cortó la luz");
    const sinSeccion = await c.contar(
      "select count(*) as n from producto where empresa_id = $1 and seccion_de_vidriera_id is null",
      [e.empresa],
    );
    expect(await filasDeEmpresa("producto", e.empresa)).toBe(4);
    expect(sinSeccion).toBe(4);
    const retomada = await cargar(e, "aplicar");
    expect(retomada.ok).toBe(true);
    expect(acciones(retomada, "SIN_CAMBIOS").some((r) => r.tipo === "producto")).toBe(true);
    expect(
      await c.contar(
        "select count(*) as n from producto where empresa_id = $1 and seccion_de_vidriera_id is null",
        [e.empresa],
      ),
    ).toBe(0);
    expect((await cargar(e, "aplicar")).cuenta.CREAR).toBe(0);
  });

  it("un error de un caso de uso detiene la corrida con su nombre, sin tragarlo", async () => {
    const e = await c.escenario();
    const rota: CasosDeLaCarga = {
      ...c.casos,
      crearProducto: () =>
        Promise.resolve({ ok: false as const, error: "NOMBRE_DE_PRODUCTO_INVALIDO" }),
    };
    const informe = await cargar(e, "aplicar", { casos: rota });
    expect(informe.ok).toBe(false);
    expect(acciones(informe, "FALLA")).toHaveLength(1);
    expect(acciones(informe, "FALLA")[0]?.detalle).toBe("NOMBRE_DE_PRODUCTO_INVALIDO");
    expect(await filasDeEmpresa("producto", e.empresa)).toBe(0);
  });

  it("aislamiento: la misma carta en dos empresas da ids distintos y cada una ve solo lo suyo", async () => {
    const a = await c.escenario();
    const b = await c.escenario();
    const [ia, ib] = [await cargar(a, "aplicar"), await cargar(b, "aplicar")];
    expect(ia.ok && ib.ok).toBe(true);
    const idsA = new Set(Object.values(ia.ids));
    expect(Object.values(ib.ids).some((id) => idsA.has(id))).toBe(false);
    expect(await filasDeEmpresa("producto", a.empresa)).toBe(4);
    expect(await filasDeEmpresa("producto", b.empresa)).toBe(4);
    const cruzados = await c.contar(
      "select count(*) as n from producto where empresa_id = $1 and id = any($2)",
      [b.empresa, Object.values(ia.ids)],
    );
    expect(cruzados).toBe(0);
    // Con el contexto de A no se ve ni se pisa la carta de B.
    const vistaDeA = valorDe(await c.consultas.listarProductos(a.gerente));
    expect(vistaDeA.productos).toHaveLength(4);
  });

  it("sin permiso (un operador) no se escribe nada y el informe lo dice", async () => {
    const e = await c.escenario();
    const antes = await huella(e.empresa);
    const informe = await cargar(e, "aplicar", { contexto: e.operador });
    expect(informe.ok).toBe(false);
    expect(acciones(informe, "FALLA")).toHaveLength(1);
    expect(await huella(e.empresa)).toEqual(antes);
  });

  it("un rechazo (el nombre ya existe con otro id) frena TODO: no se escribe nada", async () => {
    const e = await c.escenario();
    valorDe(
      await c.casos.crearProducto(e.gerente, {
        id: nuevoId(),
        claseDeUso: "VENDIBLE",
        nombre: "Agua mineral",
        unidadBaseId: "UNIDAD",
        alicuota: "21",
      }),
    );
    const antes = await huella(e.empresa);
    const informe = await cargar(e, "aplicar");
    expect(informe.ok).toBe(false);
    expect(acciones(informe, "RECHAZO").map((r) => r.clave)).toEqual(["agua"]);
    expect(await huella(e.empresa)).toEqual(antes);
  });

  it("lo que alguien cambió después NO se pisa: un precio nuevo o una sección movida figuran como «difiere»", async () => {
    const e = await c.escenario();
    const primera = await cargar(e, "aplicar");
    const productoId = primera.ids["producto:agua"] as string;
    valorDe(
      await c.casos.cambiarPrecio(e.gerente, {
        precioId: nuevoId(),
        productoId,
        opcionId: null,
        sucursalId: null,
        precioIdEsperado: primera.ids["precio:agua"] as string,
        precio: "3000",
      }),
    );
    const segunda = await cargar(e, "aplicar");
    expect(segunda.ok).toBe(true);
    expect(acciones(segunda, "DIFIERE").map((r) => r.clave)).toEqual(["precio:agua"]);
    expect(segunda.cuenta.CREAR).toBe(0);
    const vigente = await c.filas<{ precio: string }>(
      "select precio::text as precio from precio_de_venta where empresa_id = $1 and producto_id = $2 order by vigente_desde desc limit 1",
      [e.empresa, productoId],
    );
    expect(vigente[0]?.precio).toBe("3000.000000");
  });

  it("la carta REAL del hotel (hdn-carta.json) se carga completa, entra una sola vez y repetirla no cambia nada", async () => {
    const e = await c.escenario();
    const real = leerCarta(
      JSON.parse(
        readFileSync(join(import.meta.dirname, "../../scripts/clientes/hdn-carta.json"), "utf8"),
      ),
    );
    if (!real.ok) throw new Error(real.problemas.join(" | "));
    const ver = await cargar(e, "ver", { carta: real.carta });
    expect(ver.ok).toBe(true);
    const primera = await cargar(e, "aplicar", { carta: real.carta });
    expect(acciones(primera, "FALLA")).toEqual([]);
    expect(primera.ok).toBe(true);
    expect(await filasDeEmpresa("producto", e.empresa)).toBe(135);
    expect(
      await c.contar(
        "select count(*) as n from producto where empresa_id = $1 and clase_de_uso = 'REVENTA'",
        [e.empresa],
      ),
    ).toBe(66);
    expect(
      await c.contar(
        "select count(*) as n from producto where empresa_id = $1 and seccion_de_vidriera_id is null",
        [e.empresa],
      ),
    ).toBe(real.carta.productos.filter((p) => p.seccion === null).length);
    // «Salsa» y «Guarnición» quedan marcadas en la guía (la variante y los demás grupos, no).
    expect(
      await c.contar(
        "select count(*) as n from grupo_de_elecciones where empresa_id = $1 and aparece_en_la_guia",
        [e.empresa],
      ),
    ).toBe(real.carta.productos.reduce((n, p) => n + p.grupos.filter((g) => g.enGuia).length, 0));
    expect(
      await c.contar(
        "select count(*) as n from grupo_de_elecciones where empresa_id = $1 and aparece_en_la_guia and nombre not in ('Salsa', 'Guarnición')",
        [e.empresa],
      ),
    ).toBe(0);
    // Decisión del dueño (02/12/2026): la carta real NO lleva ninguna descripción de opción (la ensalada queda «Ensalada mixta (consultar ingredientes)»): cero fichas.
    expect(
      await c.contar("select count(*) as n from ficha_de_opcion where empresa_id = $1", [
        e.empresa,
      ]),
    ).toBe(0);
    expect(
      real.carta.productos.some((p) =>
        p.grupos.some((g) => g.opciones.some((o) => o.descripcion !== null)),
      ),
    ).toBe(false);
    const despues = await huella(e.empresa);
    const segunda = await cargar(e, "aplicar", { carta: real.carta });
    expect(segunda.ok && segunda.cuenta.CREAR === 0).toBe(true);
    expect(await huella(e.empresa)).toEqual(despues);
  });

  describe("guía y descripciones de las opciones (fichas)", () => {
    const conFichas = (
      descripcion = "Papas fritas.",
      extra: Record<string, unknown> = {},
    ): CartaLeida => {
      const cruda = cartaCruda();
      const guarnicion = (clave: string) => ({
        clave,
        nombre: "Guarnición",
        esObligatorio: true,
        admiteVarias: false,
        enGuia: true,
        opciones: [
          { clave: "papas", nombre: "Papas fritas", descripcion },
          { clave: "pure", nombre: "Puré" },
        ],
        ...extra,
      });
      const productos = cruda.productos.map((p) =>
        p.clave === "milanesa-de-carne"
          ? { ...p, grupos: [guarnicion("guarnicion")] }
          : p.clave === "milanesa-de-pollo"
            ? { ...p, grupos: [guarnicion("guarnicion")] }
            : p,
      );
      const r = leerCarta({ ...cruda, productos });
      if (!r.ok) throw new Error(r.problemas.join(" | "));
      return r.carta;
    };
    const fichas = (empresa: string) =>
      c.filas<{ id: string; descripcion: string }>(
        "select id, descripcion from ficha_de_opcion where empresa_id = $1",
        [empresa],
      );
    const enLaGuia = (empresa: string) =>
      c.contar(
        "select count(*) as n from grupo_de_elecciones where empresa_id = $1 and aparece_en_la_guia",
        [empresa],
      );
    const vinculadas = (empresa: string) =>
      c.contar("select count(*) as n from opcion where empresa_id = $1 and ficha_id is not null", [
        empresa,
      ]);

    it("una ficha por (grupo, opción), vinculada a cada plato que la nombra; repetir no cambia nada; la guía se lee: por marcar → marcada → sin cambios", async () => {
      const e = await c.escenario();
      const carta = conFichas();
      const ver = await cargar(e, "ver", { carta });
      expect(ver.ok).toBe(true);
      expect(acciones(ver, "CREAR").some((r) => r.tipo === "ficha")).toBe(true);
      expect(await fichas(e.empresa)).toHaveLength(0);
      expect(await enLaGuia(e.empresa)).toBe(0);
      expect(
        acciones(ver, "CREAR")
          .filter((r) => r.tipo === "guia")
          .map((r) => r.clave),
      ).toEqual(["Guarnición"]);
      const primera = await cargar(e, "aplicar", { carta });
      expect(primera.ok).toBe(true);
      const guardadas = await fichas(e.empresa);
      expect(guardadas).toEqual([
        {
          id: Object.values(primera.ids).find((id) => id === guardadas[0]?.id),
          descripcion: "Papas fritas.",
        },
      ]);
      expect(await vinculadas(e.empresa)).toBe(2);
      // «Aparece en la guía»: `aplicar` marca por estado explícito (2 platos); después `ver` lo lee y lo informa «sin cambios».
      expect(
        acciones(primera, "CREAR")
          .filter((r) => r.tipo === "guia")
          .map((r) => r.clave),
      ).toEqual(["Guarnición"]);
      expect(await enLaGuia(e.empresa)).toBe(2);
      const despues = await cargar(e, "ver", { carta });
      expect(
        acciones(despues, "SIN_CAMBIOS")
          .filter((r) => r.tipo === "guia")
          .map((r) => r.clave),
      ).toEqual(["Guarnición"]);
      expect(acciones(despues, "CREAR").filter((r) => r.tipo === "guia")).toHaveLength(0);
      const antes = await huella(e.empresa);
      const segunda = await cargar(e, "aplicar", { carta });
      expect(segunda.ok && segunda.cuenta.CREAR === 0).toBe(true);
      expect(await huella(e.empresa)).toEqual(antes);
      expect(await fichas(e.empresa)).toHaveLength(1);
      expect(await vinculadas(e.empresa)).toBe(2);
    });

    it("una ficha editada a mano después NO se pisa: figura como «difiere» y todo sigue igual", async () => {
      const e = await c.escenario();
      const carta = conFichas();
      const primera = await cargar(e, "aplicar", { carta });
      const fichaId = (await fichas(e.empresa))[0]?.id as string;
      valorDe(
        await c.casos.editarFichaDeOpcion(e.gerente, {
          fichaId,
          versionEsperada: 1,
          descripcion: "Texto del dueño.",
        }),
      );
      const segunda = await cargar(e, "aplicar", { carta });
      expect(segunda.ok).toBe(true);
      expect(acciones(segunda, "DIFIERE").map((r) => r.tipo)).toEqual(["ficha"]);
      expect(segunda.cuenta.CREAR).toBe(0);
      expect((await fichas(e.empresa))[0]?.descripcion).toBe("Texto del dueño.");
      expect(primera.ok).toBe(true);
    });

    it("una ficha que ya existía con otro id (del dueño) no se pisa ni se vincula", async () => {
      const e = await c.escenario();
      valorDe(
        await c.casos.crearFichaDeOpcion(e.gerente, {
          id: nuevoId(),
          grupo: "Guarnición",
          nombre: "Papas fritas",
          descripcion: "La del dueño.",
        }),
      );
      const informe = await cargar(e, "aplicar", { carta: conFichas() });
      expect(informe.ok).toBe(true);
      expect(acciones(informe, "DIFIERE").map((r) => r.tipo)).toEqual(["ficha"]);
      expect(await fichas(e.empresa)).toHaveLength(1);
      expect(await vinculadas(e.empresa)).toBe(0);
    });

    it("dos cargas a la vez con fichas no duplican ni dejan vínculos a medias (concurrencia)", async () => {
      const e = await c.escenario();
      const carta = conFichas();
      const [a, b] = await Promise.all([
        cargar(e, "aplicar", { carta }),
        cargar(e, "aplicar", { carta }),
      ]);
      expect(a.cuenta.RECHAZO + b.cuenta.RECHAZO).toBe(0);
      const tercera = await cargar(e, "aplicar", { carta });
      expect(tercera.ok && tercera.cuenta.CREAR === 0).toBe(true);
      expect(await fichas(e.empresa)).toHaveLength(1);
      expect(await vinculadas(e.empresa)).toBe(2);
    });

    it("la ficha de una empresa no se ve en otra (aislamiento) y sin permiso no se escribe nada", async () => {
      const a = await c.escenario();
      const b = await c.escenario();
      await cargar(a, "aplicar", { carta: conFichas() });
      expect(await fichas(b.empresa)).toHaveLength(0);
      const antes = await huella(b.empresa);
      const sinPermiso = await cargar(b, "aplicar", { contexto: b.operador, carta: conFichas() });
      expect(sinPermiso.ok).toBe(false);
      expect(await huella(b.empresa)).toEqual(antes);
      expect(await fichas(b.empresa)).toHaveLength(0);
    });
  });
});
