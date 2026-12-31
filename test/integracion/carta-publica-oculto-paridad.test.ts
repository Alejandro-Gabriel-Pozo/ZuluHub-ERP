import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { deLaMarca } from "../utilidades/alcance-del-host";
import type { VidrieraPublicada } from "../../src/puertos/vidriera-publica";
import type { BaseDePruebas } from "./global";
import { montarCatalogo, productoDeBase } from "./catalogo-apoyo";
import { comoPublico } from "./carta-publica-apoyo";
import {
  MARCA_DEL_HOST,
  adaptadorReal,
  montarEnsayo,
  precioDeBase,
  type Catalogo,
  type Ensayo,
} from "./carta-publica-lectura-apoyo";

/**
 * CAT-PUB-1 (AUD-AISL-2): lo «oculto» de la carta lo decide UNA regla (`fueraDeLaCartaPor`, dominio del catálogo; incluye `ocultoPor` y la marca «fuera de la carta» de 0174) y la política del rol público de `producto` (0149) la
 * copia en SQL. Esta prueba pone las dos frente a la misma tabla de casos: lo que devuelve la POLÍTICA (consulta directa con el rol público real y el código de
 * la carta) tiene que ser igual a lo que muestra el LECTOR. Si alguien cambia una sin la otra, falla.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });

type Caso = Readonly<{
  nombre: string;
  /** Filas de `disponibilidad_de_producto` del flan: sucursal (`null` = toda la empresa) u «otra»; y si ocultan. */
  filas: ReadonlyArray<Readonly<{ en: "EMPRESA" | "S1" | "S2"; oculto: boolean; fuera?: boolean }>>;
  /** Lo que tiene que pasar en la carta de la sucursal 1 y en la de la sucursal 2 (la regla `ocultoPor`). */
  veEnS1: boolean;
  veEnS2: boolean;
}>;

const CASOS: readonly Caso[] = [
  { nombre: "sin filas: visible en las dos", filas: [], veEnS1: true, veEnS2: true },
  {
    nombre: "oculto en la empresa: oculto en las dos",
    filas: [{ en: "EMPRESA", oculto: true }],
    veEnS1: false,
    veEnS2: false,
  },
  {
    nombre: "oculto solo en la sucursal 1: visible en la 2",
    filas: [{ en: "S1", oculto: true }],
    veEnS1: false,
    veEnS2: true,
  },
  // 0174: «hoy no ofrecemos esto» (`fuera_de_vidriera`) saca el producto de la carta con la MISMA regla de alcance que «Ocultar» (`fueraDeLaCartaPor` y la política).
  {
    nombre: "fuera de la carta en la empresa: fuera en las dos",
    filas: [{ en: "EMPRESA", oculto: false, fuera: true }],
    veEnS1: false,
    veEnS2: false,
  },
  {
    nombre: "fuera de la carta solo en la sucursal 1: se ve en la 2",
    filas: [{ en: "S1", oculto: false, fuera: true }],
    veEnS1: false,
    veEnS2: true,
  },
  {
    nombre: "fuera de la carta en la sucursal 1 y vuelto a ofrecer: se ve",
    filas: [{ en: "S1", oculto: false, fuera: false }],
    veEnS1: true,
    veEnS2: true,
  },
  {
    nombre:
      "fuera de la carta en la empresa y «vuelto a ofrecer» en la sucursal 1: sigue fuera (un local no ofrece lo que la empresa saca)",
    filas: [
      { en: "EMPRESA", oculto: false, fuera: true },
      { en: "S1", oculto: false, fuera: false },
    ],
    veEnS1: false,
    veEnS2: false,
  },
  {
    nombre: "oculto en la sucursal 2 y fuera de la carta en la 1: cada una saca de SU carta",
    filas: [
      { en: "S2", oculto: true },
      { en: "S1", oculto: false, fuera: true },
    ],
    veEnS1: false,
    veEnS2: false,
  },
  {
    nombre: "oculto en la sucursal 1 y vuelto a mostrar: visible",
    filas: [{ en: "S1", oculto: false }],
    veEnS1: true,
    veEnS2: true,
  },
  {
    nombre:
      "oculto en la empresa y «mostrado» en la sucursal 1: sigue oculto (un local no muestra lo que la empresa oculta)",
    filas: [
      { en: "EMPRESA", oculto: true },
      { en: "S1", oculto: false },
    ],
    veEnS1: false,
    veEnS2: false,
  },
  {
    nombre: "empresa mostrada y sucursal 2 oculta: oculto solo en la 2",
    filas: [
      { en: "EMPRESA", oculto: false },
      { en: "S2", oculto: true },
    ],
    veEnS1: true,
    veEnS2: false,
  },
];

describe.skipIf(base === null)("CAT-PUB-1: la política pública de `producto` = el lector", () => {
  let c: Catalogo;
  let en: Ensayo;
  let lector: ReturnType<typeof adaptadorReal>["vidriera"];
  let publicas: ReturnType<typeof adaptadorReal>["publicas"];
  beforeAll(async () => {
    c = await montarCatalogo(base as BaseDePruebas);
    en = await montarEnsayo(c);
    ({ vidriera: lector, publicas } = adaptadorReal(c));
  });
  afterAll(async () => {
    await publicas.cerrar();
    await c.cerrar();
  });

  const sucursalDe = (donde: "EMPRESA" | "S1" | "S2"): string | null =>
    donde === "EMPRESA" ? null : donde === "S1" ? en.e.sucursal : en.e.otraSucursal;

  /** La tabla de disponibilidad no admite borrados (se anula con otra fila): cada caso usa su propio producto, vendible, con sección y con precio. */
  const productoNuevo = async (nombre: string): Promise<string> => {
    const id = await productoDeBase(c.dueno, en.e.empresa, { nombre });
    await c.dueno.query("update producto set seccion_de_vidriera_id = $2 where id = $1", [
      id,
      en.secciones.postres,
    ]);
    await precioDeBase(c.dueno, {
      empresa: en.e.empresa,
      producto: id,
      precio: "100",
      desde: "2026-10-01T00:00:00Z",
    });
    return id;
  };
  const lectorVe = async (codigo: string, nombre: string): Promise<boolean> => {
    const v = (await lector.porCodigo(deLaMarca(MARCA_DEL_HOST), codigo)) as VidrieraPublicada;
    return v.secciones.some((s) => s.productos.some((p) => p.nombre === nombre));
  };
  const politicaVe = async (codigo: string, producto: string): Promise<boolean> => {
    const filas = await comoPublico<{ id: string }>(
      c.propia.base.publico,
      codigo,
      "select id from producto where id = $1",
      [producto],
    );
    return filas.length === 1;
  };

  it.each(CASOS)("$nombre", async (caso) => {
    const nombre = `Postre del caso ${CASOS.indexOf(caso) + 1}`;
    const producto = await productoNuevo(nombre);
    for (const f of caso.filas) {
      await c.dueno.query(
        "insert into disponibilidad_de_producto (empresa_id, producto_id, sucursal_id, oculto, fuera_de_vidriera, actualizado_en) values ($1, $2, $3, $4, $5, now())",
        [en.e.empresa, producto, sucursalDe(f.en), f.oculto, f.fuera ?? false],
      );
    }
    for (const [donde, codigo, esperado] of [
      ["sucursal 1", en.carta1.codigo, caso.veEnS1],
      ["sucursal 2", en.carta2.codigo, caso.veEnS2],
    ] as const) {
      expect(await lectorVe(codigo, nombre), `lector, ${donde}`).toBe(esperado);
      expect(await politicaVe(codigo, producto), `política, ${donde}`).toBe(esperado);
    }
  });

  it("aislamiento: con la carta de una empresa, la política no deja ver el producto de otra, ni oculto ni a la vista", async () => {
    const otra = await montarEnsayo(c);
    for (const codigo of [en.carta1.codigo, en.carta2.codigo]) {
      const filas = await comoPublico<{ id: string }>(
        c.propia.base.publico,
        codigo,
        "select id from producto where id = $1",
        [otra.p.flan],
      );
      expect(filas).toHaveLength(0);
    }
  });
});
