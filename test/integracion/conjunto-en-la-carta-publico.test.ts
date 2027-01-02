import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { deLaMarca } from "../utilidades/alcance-del-host";
import type { VidrieraPublicada } from "../../src/puertos/vidriera-publica";
import type { EntradaDeLugar } from "../../src/modulos/catalogo/casos-de-uso/conjuntos";
import { montarCatalogo, nuevoId, precioDeBase, productoDeBase, valorDe } from "./catalogo-apoyo";
import { comoPublico, disponibilidadDeBase } from "./carta-publica-apoyo";
import {
  MARCA_DEL_HOST,
  adaptadorReal,
  montarEnsayo,
  type Catalogo,
  type Ensayo,
} from "./carta-publica-lectura-apoyo";

/**
 * Las promociones en la carta pública (E8-T10, PR-E3; migración 0212) con el rol `pedernal_publico` VERDADERO. Lo que se fija, por orden de riesgo:
 *  1. Qué columnas de `producto` ve el rol público: EXACTAMENTE las de 0044, 0179 y 0427. La política nueva no suma ninguna (ni costo ni nada interno).
 *  2. Qué ve de un combo: solo el prendido en ESA carta (su local), activo; no el de otro local, ni el de otra empresa, ni el apagado, ni el pausado.
 *  3. Qué NO lee: el contenido de un combo no publicado en esa carta, columnas del contenido fuera de lo otorgado, lo vendido, ni escribe nada.
 *  4. La regla (d) leída por la carta de verdad: la promoción sale mientras todo lo que lleva está a la vista; se va sola si se oculta un plato y vuelve con él.
 *  5. La ruta caliente: leer la carta con una promoción cuesta lo mismo que con cinco (consultas por lote, no una por promoción ni por plato).
 * Previene: que un combo o su contenido llegue a una carta ajena, que la base muestre un dato interno, y una carta lenta por una consulta por promoción.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000, hookTimeout: 300_000 });

/** Las columnas de `producto` que el rol público lee hoy (0044, 0179 y 0427): ni una más. */
const COLUMNAS_PUBLICAS_DE_PRODUCTO = [
  "activo",
  "clase_de_uso",
  "descripcion_en_vidriera",
  "empresa_id",
  "foto_cuenta",
  "foto_extension",
  "foto_id_publico",
  "foto_proveedor",
  "foto_version",
  "foto_visible",
  "id",
  "nombre",
  "nombre_clave",
  "seccion_de_vidriera_id",
  "tipo",
];

describe.skipIf(base === null)("promociones en la carta pública (0212) con el rol real", () => {
  let c: Catalogo;
  let en: Ensayo;
  let otra: Ensayo;
  let vidriera: ReturnType<typeof adaptadorReal>["vidriera"];
  let publicas: ReturnType<typeof adaptadorReal>["publicas"];
  let sucursal1 = "";

  const columnasDe = async (tabla: string): Promise<string[]> =>
    (
      await c.dueno.query<{ column_name: string }>(
        `select column_name from information_schema.column_privileges
          where grantee = 'pedernal_publico' and table_schema = 'public' and table_name = $1 and privilege_type = 'SELECT'
          order by column_name`,
        [tabla],
      )
    ).rows.map((r) => r.column_name);
  const lugares = (fijo: string, bebida: string): EntradaDeLugar[] => [
    { tipo: "FIJO", cantidad: 1, productoId: fijo },
    {
      tipo: "ELECCION_EN_SECCION",
      cantidad: 1,
      seccionDeCartaId: en.secciones.postres,
      platos: [{ productoId: bebida }],
    },
  ];
  const crearCombo = async (
    nombre: string,
    componentes: EntradaDeLugar[],
    precio = "7000",
  ): Promise<string> => {
    const id = nuevoId();
    valorDe(
      await c.casos.crearConjunto(en.e.administrador, {
        id,
        precioId: nuevoId(),
        versionId: nuevoId(),
        nombre,
        precio,
        componentes,
      }),
    );
    return id;
  };
  const prender = async (combo: string, sucursal: string, seccion: string, sale = true) =>
    valorDe(
      await c.casos.cambiarSaleEnLaCarta(en.e.gerente, {
        productoId: combo,
        sucursalId: sucursal,
        sale,
        seccionId: seccion,
      }),
    );
  const ve = async (codigo: string, tabla: string, columna: string, id: string) =>
    (
      await comoPublico<{ x: string }>(
        c.propia.base.publico,
        codigo,
        `select ${columna} as x from ${tabla} where ${columna} = $1`,
        [id],
      )
    ).length > 0;
  const leer = async (codigo: string): Promise<VidrieraPublicada> =>
    (await vidriera.porCodigo(deLaMarca(MARCA_DEL_HOST), codigo)) as VidrieraPublicada;
  const nombresDeLaSeccion = (v: VidrieraPublicada, seccion: string) =>
    v.secciones.find((s) => s.nombre === seccion)?.productos.map((p) => p.nombre) ?? [];

  beforeAll(async () => {
    if (base === null) return;
    c = await montarCatalogo(base, { conjuntos: true, conexiones: 6 });
    en = await montarEnsayo(c);
    otra = await montarEnsayo(c);
    ({ vidriera, publicas } = adaptadorReal(c));
    const s = async (carta: string) =>
      (
        await c.dueno.query<{ sucursal_id: string }>(
          "select sucursal_id from vidriera_publica where id = $1",
          [carta],
        )
      ).rows[0]?.sucursal_id as string;
    sucursal1 = await s(en.carta1.id);
  });
  afterAll(async () => {
    await publicas.cerrar();
    await c.cerrar();
  });

  it("COLUMNAS: el rol público lee de `producto` exactamente las de siempre (la política nueva no suma ninguna), y del contenido solo ids y cantidades", async () => {
    expect(await columnasDe("producto")).toEqual(COLUMNAS_PUBLICAS_DE_PRODUCTO);
    expect(await columnasDe("conjunto_en_la_vidriera")).toEqual([
      "empresa_id",
      "producto_id",
      "sale",
      "seccion_de_vidriera_id",
      "sucursal_id",
    ]);
    expect(await columnasDe("version_de_conjunto")).toEqual([
      "empresa_id",
      "id",
      "numero",
      "producto_id",
    ]);
    expect(await columnasDe("componente_de_conjunto")).toEqual([
      "candidatos",
      "empresa_id",
      "posicion",
      "producto_id",
      "seccion_de_vidriera_id",
      "tipo",
      "version_id",
    ]);
    expect(await columnasDe("candidato_de_componente")).toEqual([
      "empresa_id",
      "posicion",
      "producto_id",
      "version_id",
    ]);
    // Nada de lo vendido ni del resto del contenido.
    for (const tabla of [
      "linea_cuenta_conjunto",
      "linea_cuenta_componente",
      "componente_de_linea_opcion",
      "opcion_predefinida_de_candidato",
      "medida_de_candidato",
    ]) {
      expect(await columnasDe(tabla), tabla).toEqual([]);
    }
  });

  it("lo prohibido sale como permiso denegado: una columna del contenido fuera de lo otorgado, lo vendido y cualquier escritura", async () => {
    const cliente = new pg.Client({ connectionString: c.propia.base.publico });
    await cliente.connect();
    try {
      for (const consulta of [
        "select creada_por from version_de_conjunto",
        "select cantidad from componente_de_conjunto",
        "select orden from candidato_de_componente",
        "select actualizado_por from conjunto_en_la_vidriera",
        "select * from linea_cuenta_componente",
        "insert into conjunto_en_la_vidriera (empresa_id, sucursal_id, producto_id, seccion_de_vidriera_id, sale, actualizado_por, actualizado_en) values (gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), true, gen_random_uuid(), now())",
        "update conjunto_en_la_vidriera set sale = true",
        "delete from conjunto_en_la_vidriera",
      ]) {
        await expect(cliente.query(consulta), consulta).rejects.toMatchObject({ code: "42501" });
      }
    } finally {
      await cliente.end();
    }
  });

  it("VISIBILIDAD: el combo prendido se ve SOLO en la carta de su local; no en la del otro local, ni en la de otra empresa, ni apagado, ni pausado, ni sin prender", async () => {
    const combo = await crearCombo("Combo visible", lugares(en.p.empanada, en.p.flan));
    // Sin prender: nadie lo ve.
    expect(await ve(en.carta1.codigo, "producto", "id", combo)).toBe(false);
    await prender(combo, sucursal1, en.secciones.platos);
    expect(await ve(en.carta1.codigo, "producto", "id", combo)).toBe(true);
    expect(await ve(en.carta2.codigo, "producto", "id", combo)).toBe(false);
    expect(await ve(otra.carta1.codigo, "producto", "id", combo)).toBe(false);
    expect(await ve(en.carta1.codigo, "conjunto_en_la_vidriera", "producto_id", combo)).toBe(true);
    expect(await ve(en.carta2.codigo, "conjunto_en_la_vidriera", "producto_id", combo)).toBe(false);
    // Apagado: deja de verse.
    await prender(combo, sucursal1, en.secciones.platos, false);
    expect(await ve(en.carta1.codigo, "producto", "id", combo)).toBe(false);
    // Prendido y pausado: tampoco.
    await prender(combo, sucursal1, en.secciones.platos);
    valorDe(await c.casos.pausarConjunto(en.e.administrador, { productoId: combo }));
    expect(await ve(en.carta1.codigo, "producto", "id", combo)).toBe(false);
    valorDe(await c.casos.reactivarConjunto(en.e.administrador, { productoId: combo }));
    expect(await ve(en.carta1.codigo, "producto", "id", combo)).toBe(true);
  });

  it("CONTENIDO: el de un combo publicado en ESTA carta se lee; el de uno no publicado, apagado o de otra carta, no", async () => {
    const publicado = await crearCombo("Combo con contenido", lugares(en.p.empanada, en.p.flan));
    const sinPublicar = await crearCombo("Combo sin publicar", lugares(en.p.empanada, en.p.flan));
    await prender(publicado, sucursal1, en.secciones.platos);
    const deLaVersion = async (combo: string) =>
      (
        await c.dueno.query<{ id: string }>(
          "select id from version_de_conjunto where producto_id = $1",
          [combo],
        )
      ).rows.map((r) => r.id);
    const [versionPublicada] = await deLaVersion(publicado);
    const [versionSinPublicar] = await deLaVersion(sinPublicar);
    for (const [tabla, columna] of [
      ["version_de_conjunto", "id"],
      ["componente_de_conjunto", "version_id"],
      ["candidato_de_componente", "version_id"],
    ] as const) {
      expect(await ve(en.carta1.codigo, tabla, columna, versionPublicada as string), tabla).toBe(
        true,
      );
      expect(await ve(en.carta1.codigo, tabla, columna, versionSinPublicar as string), tabla).toBe(
        false,
      );
      expect(await ve(en.carta2.codigo, tabla, columna, versionPublicada as string), tabla).toBe(
        false,
      );
      expect(await ve(otra.carta1.codigo, tabla, columna, versionPublicada as string), tabla).toBe(
        false,
      );
    }
    // Sin código de carta no se lee nada.
    expect(
      await comoPublico(c.propia.base.publico, null, "select id from version_de_conjunto"),
    ).toEqual([]);
  });

  it("una promoción sobre la sección entera no sale si en la sección solo queda un servicio a la vista", async () => {
    const seccion = nuevoId();
    await c.dueno.query(
      "insert into seccion_de_vidriera (id, empresa_id, nombre, nombre_clave, orden) values ($1, $2, 'Barra', 'barra', 9)",
      [seccion, en.e.empresa],
    );
    const ponerEnLaBarra = async (datos: Parameters<typeof productoDeBase>[2]) => {
      const id = await productoDeBase(c.dueno, en.e.empresa, datos);
      await c.dueno.query("update producto set seccion_de_vidriera_id = $2 where id = $1", [
        id,
        seccion,
      ]);
      await precioDeBase(c.dueno, {
        empresa: en.e.empresa,
        producto: id,
        precio: "1000",
        desde: "2026-01-01T00:00:00Z",
      });
      return id;
    };
    const cafe = await ponerEnLaBarra({ nombre: "Café de la barra" });
    const combo = await crearCombo("Promo de la barra", [
      { tipo: "ELECCION_EN_SECCION", cantidad: 1, seccionDeCartaId: seccion, platos: [] },
    ]);
    await prender(combo, sucursal1, en.secciones.platos);
    const estaEnLaCarta = async () =>
      nombresDeLaSeccion(await leer(en.carta1.codigo), "Platos").includes("Promo de la barra");
    await ponerEnLaBarra({ nombre: "Corte", tipo: "SERVICIO" });
    expect(await estaEnLaCarta()).toBe(true);
    await disponibilidadDeBase(c.dueno, en.e.empresa, cafe, sucursal1, true);
    expect(await estaEnLaCarta()).toBe(false);
  });

  it("LA CARTA: la promoción sale en su sección con su nombre y su precio, sin foto ni opciones", async () => {
    const combo = await crearCombo("Promo de la casa", lugares(en.p.empanada, en.p.flan), "7500");
    await prender(combo, sucursal1, en.secciones.platos);
    const platos = (await leer(en.carta1.codigo)).secciones.find((x) => x.nombre === "Platos");
    const promo = platos?.productos.find((p) => p.nombre === "Promo de la casa");
    expect(promo).toBeDefined();
    // El precio es el del combo, tal cual (texto decimal exacto), sin medidas ni opciones.
    expect(promo?.precioBase).toBe("7500.000000");
    expect(promo?.tamanos).toEqual([]);
    expect(promo?.obligatorios).toEqual([]);
    expect(promo?.adicionales).toEqual([]);
    expect(promo?.foto).toBeNull();
    // La carta del otro local no la muestra.
    expect(nombresDeLaSeccion(await leer(en.carta2.codigo), "Platos")).not.toContain(
      "Promo de la casa",
    );
  });

  it("REGLA (d): un plato fijo oculto saca la promoción; al volver a mostrarlo, vuelve; un lugar a elegir se ofrece mientras quede UN plato a la vista", async () => {
    const combo = await crearCombo("Promo con regla", lugares(en.p.empanada, en.p.flan));
    await prender(combo, sucursal1, en.secciones.platos);
    const estaEnLaCarta = async () =>
      nombresDeLaSeccion(await leer(en.carta1.codigo), "Platos").includes("Promo con regla");
    expect(await estaEnLaCarta()).toBe(true);
    // El plato fijo se oculta en este local: la promoción se va sola.
    await c.dueno.query(
      "insert into disponibilidad_de_producto (empresa_id, producto_id, sucursal_id, oculto, actualizado_en) values ($1, $2, $3, true, now())",
      [en.e.empresa, en.p.empanada, sucursal1],
    );
    expect(await estaEnLaCarta()).toBe(false);
    await c.dueno.query(
      "update disponibilidad_de_producto set oculto = false where producto_id = $1 and sucursal_id = $2",
      [en.p.empanada, sucursal1],
    );
    expect(await estaEnLaCarta()).toBe(true);
    // El único plato del lugar a elegir se oculta: tampoco se ofrece.
    await disponibilidadDeBase(c.dueno, en.e.empresa, en.p.flan, sucursal1, true);
    expect(await estaEnLaCarta()).toBe(false);
    // «Hoy no ofrecemos esto» también lo saca.
    await c.dueno.query(
      "update disponibilidad_de_producto set oculto = false where producto_id = $1 and sucursal_id = $2",
      [en.p.flan, sucursal1],
    );
    expect(await estaEnLaCarta()).toBe(true);
    await c.dueno.query(
      "update disponibilidad_de_producto set fuera_de_vidriera = true where producto_id = $1 and sucursal_id = $2",
      [en.p.flan, sucursal1],
    );
    expect(await estaEnLaCarta()).toBe(false);
  });

  it("RUTA CALIENTE: leer la carta con cinco promociones prendidas cuesta las mismas consultas que con una (por lote, no una por promoción ni por plato)", async () => {
    const consultasDe = async (): Promise<number> => {
      const espia = vi.spyOn(pg.Client.prototype, "query");
      try {
        await leer(otra.carta1.codigo);
        return espia.mock.calls.length;
      } finally {
        espia.mockRestore();
      }
    };
    const sucursalDeOtra = (
      await c.dueno.query<{ sucursal_id: string }>(
        "select sucursal_id from vidriera_publica where id = $1",
        [otra.carta1.id],
      )
    ).rows[0]?.sucursal_id as string;
    const nuevaPromo = async (n: number) => {
      const id = nuevoId();
      valorDe(
        await c.casos.crearConjunto(otra.e.administrador, {
          id,
          precioId: nuevoId(),
          versionId: nuevoId(),
          nombre: `Promo de lote ${n}`,
          precio: "6000",
          componentes: [
            { tipo: "FIJO", cantidad: 1, productoId: otra.p.empanada },
            {
              tipo: "ELECCION_EN_SECCION",
              cantidad: 1,
              seccionDeCartaId: otra.secciones.postres,
              platos: [{ productoId: otra.p.flan }],
            },
          ],
        }),
      );
      valorDe(
        await c.casos.cambiarSaleEnLaCarta(otra.e.gerente, {
          productoId: id,
          sucursalId: sucursalDeOtra,
          sale: true,
          seccionId: otra.secciones.platos,
        }),
      );
    };
    await nuevaPromo(1);
    const conUna = await consultasDe();
    for (const n of [2, 3, 4, 5]) await nuevaPromo(n);
    const nombres = nombresDeLaSeccion(await leer(otra.carta1.codigo), "Platos");
    expect(nombres.filter((x) => x.startsWith("Promo de lote"))).toHaveLength(5);
    expect(await consultasDe()).toBe(conUna);
  });
});
