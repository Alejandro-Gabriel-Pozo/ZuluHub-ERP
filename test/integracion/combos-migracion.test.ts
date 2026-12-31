import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { grupoDeBase, opcionDeBase, precioDeBase, productoDeBase } from "./catalogo-apoyo";
import { crearBaseAparte } from "./entorno";
import { acepta, check, clave, conAppDe, crearMundo, referencia, type Mundo } from "./fiscal-apoyo";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
import {
  CANTIDAD_MAXIMA_DE_COMPONENTE,
  CANTIDAD_MINIMA_DE_COMPONENTE,
  MAXIMO_DE_LUGARES,
  MAXIMO_DE_OPCIONES_PREDEFINIDAS,
  MAXIMO_DE_PLATOS_POR_LISTA,
} from "../../src/modulos/catalogo/dominio/conjuntos";
import {
  ALICUOTAS_DEL_PRODUCTO,
  CODIGOS_DE_ALICUOTA,
} from "../../src/modulos/fiscal/dominio/alicuota";
import type { Intento, SesionDePrueba } from "./sesiones";
import { revertirElRenombre } from "./renombre-de-vidriera-apoyo";

/**
 * Migración 0181 (combos, E8): SQL directo con el rol de la aplicación sobre una base propia; cada caso corre en una transacción que se deshace (`conAppDe`) y fuerza
 * los disparadores diferidos con `SET CONSTRAINTS ALL IMMEDIATE`. Previene: un combo con alícuota, receta, grupos de opciones o que deje de ser combo; un combo dentro
 * de otro; un plato de lista de otra sección, sin su medida o con una opción con recargo; una versión que se completa después de vendida; una línea de combo sin sus
 * sellos, con cantidad 2, con un plato fuera de la lista o con dos alícuotas; una copia del salón que pierde lo elegido; borrar o cambiar lo sellado; ver o usar lo de
 * otra empresa; y una reversión que borra datos.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const AHORA = "2026-12-14T12:00:00Z";
const PRECIO_DEL_COMBO = "1000";
/** El precio de catálogo congelado en las líneas: una copia del salón lo conserva (`copias_cuadran`), así que todas usan el mismo. */
const PRECIO_ID = randomUUID();

type Opcion = Readonly<{ opcion: string; version: string; grupo: string }>;

describe.skipIf(base === null)("migración 0181: combos (SQL directo)", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let dueno: pg.Client;
  let m: Mundo;
  let otra: Mundo;
  /** Lo que arma el dueño (confirmado) en la empresa `m`. */
  const p = {
    bebidas: "",
    platos: "",
    hamburguesa: "",
    gaseosa: "",
    agua: "",
    jugo: "",
    cafe: "",
    pechuga: "",
    insumo: "",
    combo: "",
    otroCombo: "",
    deOtraEmpresa: "",
  };
  let naranja: Opcion;
  let durazno: Opcion;
  let mediano: Opcion;
  let fritas: Opcion;
  let huevo: Opcion;

  const seccion = async (empresa: string, nombre: string): Promise<string> => {
    const id = randomUUID();
    await dueno.query(
      "insert into seccion_de_vidriera (id, empresa_id, nombre, nombre_clave, orden) values ($1, $2, $3, $4, 0)",
      [id, empresa, nombre, nombre.toLowerCase()],
    );
    return id;
  };
  const enSeccion = (producto: string, s: string) =>
    dueno.query("update producto set seccion_de_vidriera_id = $2 where id = $1", [producto, s]);
  const opcionEn = async (
    producto: string,
    clase: "VARIANTE" | "INCLUIDA" | "ADICIONAL",
    nombres: readonly string[],
    recargo = "0",
  ): Promise<Opcion[]> => {
    const grupo = await grupoDeBase(dueno, m.empresa, producto, {
      clase,
      esTamano: clase === "VARIANTE",
      esObligatorio: clase !== "ADICIONAL",
    });
    const salida: Opcion[] = [];
    for (const [orden, nombre] of nombres.entries()) {
      const o = await opcionDeBase(dueno, m.empresa, producto, grupo, { nombre, orden, recargo });
      salida.push({ ...o, grupo });
    }
    return salida;
  };

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    m = await crearMundo(dueno);
    otra = await crearMundo(dueno);
    p.bebidas = await seccion(m.empresa, "Bebidas");
    p.platos = await seccion(m.empresa, "Platos");
    p.hamburguesa = await productoDeBase(dueno, m.empresa, { nombre: "Hamburguesa" });
    p.gaseosa = await productoDeBase(dueno, m.empresa, { nombre: "Gaseosa" });
    p.agua = await productoDeBase(dueno, m.empresa, { nombre: "Agua", alicuota: "10.5" });
    p.jugo = await productoDeBase(dueno, m.empresa, { nombre: "Jugo" });
    p.cafe = await productoDeBase(dueno, m.empresa, { nombre: "Cafe" });
    p.pechuga = await productoDeBase(dueno, m.empresa, { nombre: "Pechuga" });
    p.insumo = await productoDeBase(dueno, m.empresa, { nombre: "Harina", clase: "INSUMO" });
    p.combo = await productoDeBase(dueno, m.empresa, { nombre: "Combo", clase: "CONJUNTO" });
    p.otroCombo = await productoDeBase(dueno, m.empresa, {
      nombre: "Otro combo",
      clase: "CONJUNTO",
    });
    p.deOtraEmpresa = await productoDeBase(dueno, otra.empresa, { nombre: "Gaseosa" });
    for (const x of [p.gaseosa, p.agua, p.jugo, p.cafe]) await enSeccion(x, p.bebidas);
    await enSeccion(p.pechuga, p.platos);
    [naranja, durazno] = (await opcionEn(p.jugo, "INCLUIDA", ["Naranja", "Durazno"])) as [
      Opcion,
      Opcion,
    ];
    [, mediano] = (await opcionEn(p.cafe, "VARIANTE", ["Chico", "Mediano"])) as [Opcion, Opcion];
    [fritas] = (await opcionEn(p.pechuga, "INCLUIDA", ["Fritas", "Pure"])) as [Opcion, Opcion];
    [huevo] = (await opcionEn(p.pechuga, "ADICIONAL", ["Huevo"], "500")) as [Opcion];
    await precioDeBase(dueno, {
      empresa: m.empresa,
      producto: p.combo,
      precio: PRECIO_DEL_COMBO,
      desde: AHORA,
    });
  });
  afterAll(async () => {
    await dueno.end();
    await propia.destruir();
  });

  const b = () => propia.base;
  const diferidos = (s: SesionDePrueba) => s.intentar("set constraints all immediate");
  const rechazadoAlConfirmar = async (s: SesionDePrueba, restriccion: string) =>
    check(await diferidos(s), restriccion);

  // ---- el contenido -------------------------------------------------------------------------------------------------------------
  const version = async (
    s: SesionDePrueba,
    d: Partial<{
      producto: string;
      numero: number;
      componentes: number;
      por: string;
      empresa: string;
    }> = {},
  ): Promise<Intento & { id: string }> => {
    const id = randomUUID();
    // Sin número, el siguiente al último guardado (algunas pruebas confirman versiones).
    const r = await s.intentar(
      `insert into version_de_conjunto (id, empresa_id, producto_id, numero, componentes, creada_por, creada_en)
       values ($1, $2, $3, coalesce($4, (select coalesce(max(v.numero), 0) + 1 from version_de_conjunto v where v.producto_id = $3)), $5, $6, $7)`,
      [
        id,
        d.empresa ?? m.empresa,
        d.producto ?? p.combo,
        d.numero ?? null,
        d.componentes ?? 2,
        d.por ?? m.persona,
        AHORA,
      ],
    );
    return { ...r, id };
  };
  const fijo = (
    s: SesionDePrueba,
    v: string,
    posicion: number,
    d: Partial<{
      producto: string;
      variante: string | null;
      cantidad: number;
      seccion: string | null;
    }> = {},
  ) =>
    s.intentar(
      `insert into componente_de_conjunto (empresa_id, version_id, posicion, tipo, cantidad, producto_id, variante_opcion_id, seccion_de_vidriera_id, candidatos)
       values ($1, $2, $3, 'FIJO', $4, $5, $6, $7, 0)`,
      [
        m.empresa,
        v,
        posicion,
        d.cantidad ?? 1,
        d.producto ?? p.hamburguesa,
        d.variante ?? null,
        d.seccion ?? null,
      ],
    );
  const aElegir = (
    s: SesionDePrueba,
    v: string,
    posicion: number,
    d: Partial<{ seccion: string; cantidad: number; candidatos: number }> = {},
  ) =>
    s.intentar(
      `insert into componente_de_conjunto (empresa_id, version_id, posicion, tipo, cantidad, seccion_de_vidriera_id, candidatos)
       values ($1, $2, $3, 'ELECCION_EN_SECCION', $4, $5, $6)`,
      [m.empresa, v, posicion, d.cantidad ?? 2, d.seccion ?? p.bebidas, d.candidatos ?? 0],
    );
  const candidato = (
    s: SesionDePrueba,
    v: string,
    posicion: number,
    producto: string,
    orden: number,
    d: Partial<{ variante: string | null; opciones: number }> = {},
  ) =>
    s.intentar(
      `insert into candidato_de_componente (empresa_id, version_id, posicion, producto_id, orden, variante_opcion_id, opciones_predefinidas)
       values ($1, $2, $3, $4, $5, $6, $7)`,
      [m.empresa, v, posicion, producto, orden, d.variante ?? null, d.opciones ?? 0],
    );
  const predefinida = (
    s: SesionDePrueba,
    v: string,
    posicion: number,
    producto: string,
    o: Opcion,
  ) =>
    s.intentar(
      `insert into opcion_predefinida_de_candidato (empresa_id, version_id, posicion, producto_id, grupo_id, opcion_id)
       values ($1, $2, $3, $4, $5, $6)`,
      [m.empresa, v, posicion, producto, o.grupo, o.opcion],
    );
  /** El combo de referencia: 1 hamburguesa fija + 2 bebidas a elegir de una lista (gaseosa, o jugo con «Naranja» predefinida). */
  const contenidoValido = async (s: SesionDePrueba): Promise<string> => {
    const v = await version(s);
    acepta(v);
    acepta(await fijo(s, v.id, 1));
    acepta(await aElegir(s, v.id, 2, { cantidad: 2, candidatos: 2 }));
    acepta(await candidato(s, v.id, 2, p.gaseosa, 1));
    acepta(await candidato(s, v.id, 2, p.jugo, 2, { opciones: 1 }));
    acepta(await predefinida(s, v.id, 2, p.jugo, naranja));
    return v.id;
  };

  // ---- la línea -----------------------------------------------------------------------------------------------------------------
  const cuenta = async (s: SesionDePrueba): Promise<string> => {
    const id = randomUUID();
    acepta(
      await s.intentar(
        "insert into cuenta_consumo (id, empresa_id, sucursal_id, abierta_por, abierta_en) values ($1, $2, $3, $4, $5)",
        [id, m.empresa, m.sucursal, m.persona, AHORA],
      ),
    );
    return id;
  };
  const insertarLinea = async (
    s: SesionDePrueba,
    c: string,
    d: Partial<{ producto: string; cantidad: string; alicuota: string; directo: boolean }> = {},
  ): Promise<string> => {
    const id = randomUUID();
    const correr = (t: string, x: unknown[]) =>
      d.directo === true ? s.directo(t, x) : s.intentar(t, x);
    const reserva = await correr(
      "update cuenta_consumo set ultima_posicion = ultima_posicion + 1 where id = $1 and estado = 'ABIERTA' returning ultima_posicion",
      [c],
    );
    acepta(reserva);
    const posicion = reserva.ok ? reserva.rows[0]?.["ultima_posicion"] : 0;
    const cantidad = d.cantidad ?? "1";
    acepta(
      await correr(
        `insert into linea_cuenta (id, empresa_id, cuenta_id, posicion, producto_id, descripcion, precio_id, origen_del_precio, precio_base,
                                   precio_unitario, cantidad, unidad_de_venta, paso_de_cantidad, alicuota, controla_stock, creada_por, creada_en)
         values ($1, $2, $3, $4, $5, 'Combo', $6, 'EMPRESA', $7, $7, $8, 'UNIDAD', '1', $9, false, $10, $11)`,
        [
          id,
          m.empresa,
          c,
          posicion,
          d.producto ?? p.combo,
          PRECIO_ID,
          PRECIO_DEL_COMBO,
          cantidad,
          d.alicuota ?? "21",
          m.persona,
          AHORA,
        ],
      ),
    );
    acepta(
      await correr(
        "update cuenta_consumo set total_provisorio = total_provisorio + $2::numeric * $3::numeric where id = $1",
        [c, PRECIO_DEL_COMBO, cantidad],
      ),
    );
    return id;
  };
  const conjuntoDeLinea = (s: SesionDePrueba, linea: string, v: string, producto = p.combo) =>
    s.intentar(
      "insert into linea_cuenta_conjunto (empresa_id, linea_id, producto_id, version_id) values ($1, $2, $3, $4)",
      [m.empresa, linea, producto, v],
    );
  const unidad = (
    s: SesionDePrueba,
    linea: string,
    v: string,
    posicion: number,
    numero: number,
    producto: string,
    d: Partial<{
      alicuota: string;
      opciones: number;
      variante: Opcion | null;
      precio: string;
    }> = {},
  ) =>
    s.intentar(
      `insert into linea_cuenta_componente (empresa_id, linea_id, version_id, posicion, unidad, producto_id, descripcion, variante_opcion_id,
                                            variante_version_de_opcion_id, variante_nombre, precio_id, precio_de_lista, alicuota, opciones)
       values ($1, $2, $3, $4, $5, $6, 'Producto', $7, $8, $9, $10, $11, $12, $13)`,
      [
        m.empresa,
        linea,
        v,
        posicion,
        numero,
        producto,
        d.variante?.opcion ?? null,
        d.variante?.version ?? null,
        d.variante === undefined || d.variante === null ? null : "Mediano",
        // El mismo precio congelado en toda unidad: una copia del salón con los mismos sellos tiene que ser idéntica (C7).
        PRECIO_ID,
        d.precio ?? "500",
        d.alicuota ?? "21",
        d.opciones ?? 0,
      ],
    );
  const opcionSellada = (
    s: SesionDePrueba,
    linea: string,
    posicion: number,
    numero: number,
    o: Opcion,
    clase = "INCLUIDA",
  ) =>
    s.intentar(
      `insert into componente_de_linea_opcion (empresa_id, linea_id, posicion, unidad, orden, opcion_id, version_de_opcion_id, grupo_id, nombre_de_grupo, nombre, clase)
       values ($1, $2, $3, $4, 1, $5, $6, $7, 'Sabor', 'Naranja', $8)`,
      [m.empresa, linea, posicion, numero, o.opcion, o.version, o.grupo, clase],
    );
  /** Los sellos completos de una línea del combo de referencia: la hamburguesa, una gaseosa y un jugo de naranja. */
  const sellosValidos = async (s: SesionDePrueba, linea: string, v: string) => {
    acepta(await conjuntoDeLinea(s, linea, v));
    acepta(await unidad(s, linea, v, 1, 1, p.hamburguesa));
    acepta(await unidad(s, linea, v, 2, 1, p.gaseosa));
    acepta(await unidad(s, linea, v, 2, 2, p.jugo, { opciones: 1 }));
    acepta(await opcionSellada(s, linea, 2, 2, naranja));
  };

  // ---- producto -----------------------------------------------------------------------------------------------------------------
  it("C1: el combo es un producto CONJUNTO sin alícuota, por unidad, que no se vende por el camino común (se_vende falso) y tiene precio", async () => {
    const r = await dueno.query<{ se_vende: boolean; alicuota_iva: string | null }>(
      "select se_vende, alicuota_iva from producto where id = $1",
      [p.combo],
    );
    expect(r.rows[0]).toEqual({ se_vende: false, alicuota_iva: null });
    const precios = await dueno.query("select 1 from precio_de_venta where producto_id = $1", [
      p.combo,
    ]);
    expect(precios.rowCount).toBe(1);
  });

  it("C1: un combo no lleva alícuota ni sección, se mide en UNIDAD y su clase no cambia; un insumo sigue sin precio", async () => {
    const intento = async (texto: string, parametros: unknown[]) => {
      await dueno.query("savepoint p");
      try {
        await dueno.query(texto, parametros);
        await dueno.query("release savepoint p");
        return null;
      } catch (error) {
        await dueno.query("rollback to savepoint p");
        return (error as { constraint?: string }).constraint ?? "";
      }
    };
    await dueno.query("begin");
    try {
      const alta = (unidadBase: string, dimension: string, alicuota: string | null) =>
        intento(
          `insert into producto (id, empresa_id, nombre, nombre_clave, tipo, clase_de_uso, unidad_base_id, dimension, unidad_de_venta_id, paso_minimo, alicuota_iva)
           values ($1, $2, 'Combo raro', $3, 'BIEN', 'CONJUNTO', $4, $5, $4, 1, $6)`,
          [randomUUID(), m.empresa, `combo raro ${randomUUID()}`, unidadBase, dimension, alicuota],
        );
      expect(await alta("UNIDAD", "CONTEO", "21")).toBe("producto_clase_sin_venta_ck");
      expect(await alta("GRAMO", "MASA", null)).toBe("producto_conjunto_ck");
      expect(
        await intento("update producto set clase_de_uso = 'VENDIBLE' where id = $1", [p.combo]),
      ).toBe("producto_clase_de_uso_inmutable");
      expect(
        await intento("update producto set clase_de_uso = 'CONJUNTO' where id = $1", [p.gaseosa]),
      ).toBe("producto_clase_de_uso_inmutable");
      expect(
        await intento("update producto set seccion_de_vidriera_id = $2 where id = $1", [
          p.combo,
          p.bebidas,
        ]),
      ).toBe("producto_clase_sin_venta_ck");
      expect(
        await intento(
          `insert into precio_de_venta (id, empresa_id, producto_id, precio, unidad_id, paso_minimo, vigente_desde)
           values ($1, $2, $3, 10, 'UNIDAD', 1, now())`,
          [randomUUID(), m.empresa, p.insumo],
        ),
      ).toBe("precio_de_venta_producto_no_vendible");
    } finally {
      await dueno.query("rollback");
    }
  });

  it("C1: lo que filtra por VENDIBLE o REVENTA deja afuera al combo sin tocarlo (un grupo de opciones no entra)", async () => {
    await expect(
      grupoDeBase(dueno, m.empresa, p.combo, { clase: "INCLUIDA" }),
    ).rejects.toMatchObject({
      constraint: "grupo_de_producto_no_vendible",
    });
  });

  it("los topes de la base son los del dominio (`conjuntos.ts`, DEC-CAT-054): una prueba falla si difieren", async () => {
    // Por tabla y nombre: otra tabla de la base puede tener una restricción con el mismo nombre (`componente_cantidad_ck` también es de las recetas).
    const def = async (tabla: string, nombre: string): Promise<string> =>
      (
        await dueno.query<{ d: string }>(
          "select pg_get_constraintdef(oid) as d from pg_constraint where conrelid = $1::regclass and conname = $2",
          [`public.${tabla}`, nombre],
        )
      ).rows[0]?.d ?? "";
    expect(await def("version_de_conjunto", "version_de_conjunto_componentes_ck")).toContain(
      `<= ${MAXIMO_DE_LUGARES})`,
    );
    expect(await def("componente_de_conjunto", "componente_posicion_ck")).toContain(
      `<= ${MAXIMO_DE_LUGARES})`,
    );
    const cantidad = await def("componente_de_conjunto", "componente_cantidad_ck");
    expect(cantidad).toContain(`>= ${CANTIDAD_MINIMA_DE_COMPONENTE})`);
    expect(cantidad).toContain(`<= ${CANTIDAD_MAXIMA_DE_COMPONENTE})`);
    expect(await def("linea_cuenta_componente", "linea_componente_unidad_ck")).toContain(
      `<= ${CANTIDAD_MAXIMA_DE_COMPONENTE})`,
    );
    expect(await def("componente_de_conjunto", "componente_candidatos_ck")).toContain(
      `<= ${MAXIMO_DE_PLATOS_POR_LISTA})`,
    );
    expect(await def("candidato_de_componente", "candidato_orden_ck")).toContain(
      `<= ${MAXIMO_DE_PLATOS_POR_LISTA})`,
    );
    expect(await def("candidato_de_componente", "candidato_opciones_ck")).toContain(
      `<= ${MAXIMO_DE_OPCIONES_PREDEFINIDAS})`,
    );
  });

  // ---- contenido ----------------------------------------------------------------------------------------------------------------
  it("contenido válido: el combo de referencia confirma; la versión sin id lo recibe en UUID v7", async () => {
    await conAppDe(b(), m, async (s) => {
      await contenidoValido(s);
      acepta(await diferidos(s));
    });
    await conAppDe(b(), m, async (s) => {
      const r = await s.intentar(
        `insert into version_de_conjunto (empresa_id, producto_id, numero, componentes, creada_por, creada_en)
         values ($1, $2, 1, 1, $3, $4) returning id`,
        [m.empresa, p.otroCombo, m.persona, AHORA],
      );
      acepta(r);
      expect(String(r.ok && r.rows[0]?.["id"]).charAt(14)).toBe("7");
    });
  });

  it("la versión: solo de un combo, con el número siguiente, a nombre de la persona del contexto", async () => {
    await conAppDe(b(), m, async (s) => {
      check(await version(s, { producto: p.gaseosa }), "conjunto_incoherente");
      check(await version(s, { numero: 99 }), "conjunto_version_fuera_de_orden");
      check(await version(s, { por: otra.persona }), "conjunto_version_persona_del_contexto");
    });
  });

  it("C2: la versión trae EXACTAMENTE los lugares, platos de lista y opciones predefinidas que declara", async () => {
    await conAppDe(b(), m, async (s) => {
      const v = await version(s, { componentes: 3 });
      acepta(v);
      acepta(await fijo(s, v.id, 1));
      acepta(await fijo(s, v.id, 2, { producto: p.gaseosa }));
      await rechazadoAlConfirmar(s, "conjunto_version_incompleta");
    });
    await conAppDe(b(), m, async (s) => {
      const v = await version(s, { componentes: 1 });
      acepta(v);
      acepta(await fijo(s, v.id, 2));
      await rechazadoAlConfirmar(s, "conjunto_version_incompleta");
    });
    await conAppDe(b(), m, async (s) => {
      const v = await version(s, { componentes: 1 });
      acepta(v);
      acepta(await aElegir(s, v.id, 1, { candidatos: 2 }));
      acepta(await candidato(s, v.id, 1, p.gaseosa, 1));
      await rechazadoAlConfirmar(s, "conjunto_version_incompleta");
    });
    await conAppDe(b(), m, async (s) => {
      const v = await version(s, { componentes: 1 });
      acepta(v);
      acepta(await aElegir(s, v.id, 1, { candidatos: 1 }));
      acepta(await candidato(s, v.id, 1, p.jugo, 2, { opciones: 1 }));
      acepta(await predefinida(s, v.id, 1, p.jugo, naranja));
      await rechazadoAlConfirmar(s, "conjunto_version_incompleta");
    });
    await conAppDe(b(), m, async (s) => {
      const v = await version(s, { componentes: 1 });
      acepta(v);
      acepta(await aElegir(s, v.id, 1, { candidatos: 1 }));
      acepta(await candidato(s, v.id, 1, p.jugo, 1, { opciones: 1 }));
      await rechazadoAlConfirmar(s, "conjunto_version_incompleta");
    });
  });

  it("C2: una versión ya confirmada no se completa después (ni un lugar ni un plato de lista)", async () => {
    const v = await conAppDe(b(), m, async (s) => {
      const id = await contenidoValido(s);
      acepta(await s.confirmar());
      return id;
    });
    await conAppDe(b(), m, async (s) => {
      acepta(await fijo(s, v, 3, { producto: p.gaseosa }));
      await rechazadoAlConfirmar(s, "conjunto_version_incompleta");
    });
    await conAppDe(b(), m, async (s) => {
      acepta(await candidato(s, v, 2, p.agua, 3));
      await rechazadoAlConfirmar(s, "conjunto_version_incompleta");
    });
  });

  it("C3: el lugar fijo es un producto que se vende, nunca otro combo; su medida es de su variante; la forma por tipo y la cantidad de 1 a 9", async () => {
    await conAppDe(b(), m, async (s) => {
      const v = await version(s, { producto: p.otroCombo, componentes: 1 });
      acepta(v);
      check(await fijo(s, v.id, 1, { producto: p.combo }), "conjunto_dentro_de_conjunto");
      check(await fijo(s, v.id, 1, { producto: p.insumo }), "componente_incoherente");
      check(
        await fijo(s, v.id, 1, { producto: p.jugo, variante: naranja.opcion }),
        "componente_incoherente",
      );
      check(await fijo(s, v.id, 1, { seccion: p.bebidas }), "componente_forma_ck");
      check(await fijo(s, v.id, 1, { cantidad: 10 }), "componente_cantidad_ck");
      check(await fijo(s, v.id, 1, { cantidad: 0 }), "componente_cantidad_ck");
      referencia(await fijo(s, v.id, 1, { producto: p.deOtraEmpresa }), "componente_producto_fkey");
      referencia(
        await fijo(s, v.id, 1, { producto: p.gaseosa, variante: mediano.opcion }),
        "componente_variante_fkey",
      );
      acepta(await fijo(s, v.id, 1, { producto: p.cafe, variante: mediano.opcion }));
      acepta(await diferidos(s));
    });
  });

  it("C4: el plato de lista es de la sección del lugar, se vende, no es un combo y, si tiene medidas, entra con la medida fijada", async () => {
    await conAppDe(b(), m, async (s) => {
      const v = await version(s, { producto: p.otroCombo, componentes: 1 });
      acepta(v);
      acepta(await aElegir(s, v.id, 1, { candidatos: 1 }));
      check(await candidato(s, v.id, 1, p.pechuga, 1), "candidato_incoherente");
      check(await candidato(s, v.id, 1, p.combo, 1), "conjunto_dentro_de_conjunto");
      check(await candidato(s, v.id, 1, p.cafe, 1), "candidato_medida_no_fijada");
      referencia(await candidato(s, v.id, 1, p.deOtraEmpresa, 1), "candidato_producto_fkey");
      acepta(await candidato(s, v.id, 1, p.cafe, 1, { variante: mediano.opcion }));
      acepta(await diferidos(s));
    });
  });

  it("C4: la opción predefinida es una por grupo, de un grupo INCLUIDA de ese plato (nunca ADICIONAL ni de otro plato)", async () => {
    await conAppDe(b(), m, async (s) => {
      const v = await version(s, { producto: p.otroCombo, componentes: 1 });
      acepta(v);
      acepta(await aElegir(s, v.id, 1, { seccion: p.platos, candidatos: 1 }));
      acepta(await candidato(s, v.id, 1, p.pechuga, 1, { opciones: 1 }));
      check(await predefinida(s, v.id, 1, p.pechuga, huevo), "opcion_predefinida_incoherente");
      check(
        await predefinida(s, v.id, 1, p.pechuga, { ...fritas, grupo: huevo.grupo }),
        "opcion_predefinida_incoherente",
      );
      referencia(
        await predefinida(s, v.id, 1, p.pechuga, naranja),
        "opcion_predefinida_opcion_fkey",
      );
      acepta(await predefinida(s, v.id, 1, p.pechuga, fritas));
      clave(await predefinida(s, v.id, 1, p.pechuga, fritas), "opcion_predefinida_pkey");
      acepta(await diferidos(s));
    });
  });

  // ---- línea --------------------------------------------------------------------------------------------------------------------
  it("C5: la línea del combo con todos sus sellos confirma; una línea común sigue igual que siempre", async () => {
    await conAppDe(b(), m, async (s) => {
      const v = await contenidoValido(s);
      const c = await cuenta(s);
      const linea = await insertarLinea(s, c);
      await sellosValidos(s, linea, v);
      await insertarLinea(s, c, { producto: p.gaseosa });
      acepta(await diferidos(s));
    });
  });

  it("C5: una línea de combo sin sellos, con cantidad 2, con una unidad de menos o con opciones de menos no confirma", async () => {
    await conAppDe(b(), m, async (s) => {
      await contenidoValido(s);
      await insertarLinea(s, await cuenta(s));
      await rechazadoAlConfirmar(s, "linea_de_conjunto_incompleta");
    });
    await conAppDe(b(), m, async (s) => {
      const v = await contenidoValido(s);
      const linea = await insertarLinea(s, await cuenta(s), { cantidad: "2" });
      await sellosValidos(s, linea, v);
      await rechazadoAlConfirmar(s, "linea_de_conjunto_incompleta");
    });
    await conAppDe(b(), m, async (s) => {
      const v = await contenidoValido(s);
      const linea = await insertarLinea(s, await cuenta(s));
      acepta(await conjuntoDeLinea(s, linea, v));
      acepta(await unidad(s, linea, v, 1, 1, p.hamburguesa));
      acepta(await unidad(s, linea, v, 2, 1, p.gaseosa));
      await rechazadoAlConfirmar(s, "linea_de_conjunto_incompleta");
    });
    await conAppDe(b(), m, async (s) => {
      const v = await contenidoValido(s);
      const linea = await insertarLinea(s, await cuenta(s));
      acepta(await conjuntoDeLinea(s, linea, v));
      acepta(await unidad(s, linea, v, 1, 1, p.hamburguesa));
      acepta(await unidad(s, linea, v, 2, 1, p.gaseosa));
      acepta(await unidad(s, linea, v, 2, 2, p.jugo, { opciones: 1 }));
      await rechazadoAlConfirmar(s, "linea_de_conjunto_incompleta");
    });
  });

  it("C5: cada unidad sellada corresponde a la versión vendida (unidad dentro de la cantidad, el fijo es el fijo, el elegido es de la lista)", async () => {
    await conAppDe(b(), m, async (s) => {
      const v = await contenidoValido(s);
      const linea = await insertarLinea(s, await cuenta(s));
      acepta(await conjuntoDeLinea(s, linea, v));
      check(await unidad(s, linea, v, 2, 3, p.gaseosa), "linea_de_conjunto_incoherente");
      check(await unidad(s, linea, v, 1, 1, p.gaseosa), "linea_de_conjunto_incoherente");
      check(await unidad(s, linea, v, 2, 1, p.agua), "linea_de_conjunto_incoherente");
      check(await unidad(s, linea, v, 2, 1, p.insumo), "linea_de_conjunto_incoherente");
      check(
        await unidad(s, linea, v, 2, 1, p.cafe, {
          variante: { ...mediano, version: naranja.version },
        }),
        "linea_de_conjunto_incoherente",
      );
    });
  });

  it("C5: la opción sellada es INCLUIDA y del plato elegido, con su versión", async () => {
    await conAppDe(b(), m, async (s) => {
      const v = await contenidoValido(s);
      const linea = await insertarLinea(s, await cuenta(s));
      acepta(await conjuntoDeLinea(s, linea, v));
      acepta(await unidad(s, linea, v, 2, 1, p.gaseosa, { opciones: 1 }));
      check(await opcionSellada(s, linea, 2, 1, naranja), "linea_de_conjunto_incoherente");
      acepta(await unidad(s, linea, v, 2, 2, p.jugo, { opciones: 1 }));
      check(
        await opcionSellada(s, linea, 2, 2, naranja, "ADICIONAL"),
        "componente_opcion_clase_ck",
      );
      check(
        await opcionSellada(s, linea, 2, 2, { ...naranja, version: durazno.version }),
        "linea_de_conjunto_incoherente",
      );
      acepta(await opcionSellada(s, linea, 2, 2, durazno));
    });
  });

  it("C6 (restricción B, DEC-VEN-110): todas las unidades tienen la alícuota de la línea", async () => {
    await conAppDe(b(), m, async (s) => {
      const v = await contenidoValido(s);
      const linea = await insertarLinea(s, await cuenta(s));
      acepta(await conjuntoDeLinea(s, linea, v));
      acepta(await unidad(s, linea, v, 1, 1, p.hamburguesa));
      acepta(await unidad(s, linea, v, 2, 1, p.gaseosa, { alicuota: "10.5" }));
      acepta(await unidad(s, linea, v, 2, 2, p.jugo, { opciones: 1 }));
      acepta(await opcionSellada(s, linea, 2, 2, naranja));
      await rechazadoAlConfirmar(s, "linea_de_conjunto_incompleta");
    });
  });

  it("la alícuota sellada es la lista del producto (`ALICUOTAS_DEL_PRODUCTO`, una regla, un lugar) y con el mismo formato que la de la línea: con cada una, la línea completa confirma", async () => {
    for (const codigo of [...CODIGOS_DE_ALICUOTA, "21.0", "10.50", "10,5", "20", ""]) {
      await conAppDe(b(), m, async (s) => {
        const v = await contenidoValido(s);
        const linea = await insertarLinea(s, await cuenta(s));
        acepta(await conjuntoDeLinea(s, linea, v));
        const r = await unidad(s, linea, v, 1, 1, p.hamburguesa, { alicuota: codigo });
        if ((ALICUOTAS_DEL_PRODUCTO as readonly string[]).includes(codigo)) acepta(r);
        else check(r, "linea_componente_alicuota_ck");
      });
    }
    for (const alicuota of ALICUOTAS_DEL_PRODUCTO) {
      await conAppDe(b(), m, async (s) => {
        const v = await contenidoValido(s);
        const linea = await insertarLinea(s, await cuenta(s), { alicuota });
        acepta(await conjuntoDeLinea(s, linea, v));
        acepta(await unidad(s, linea, v, 1, 1, p.hamburguesa, { alicuota }));
        acepta(await unidad(s, linea, v, 2, 1, p.gaseosa, { alicuota }));
        acepta(await unidad(s, linea, v, 2, 2, p.jugo, { alicuota, opciones: 1 }));
        acepta(await opcionSellada(s, linea, 2, 2, naranja));
        acepta(await diferidos(s));
      });
    }
  });

  it("solo la línea de un combo lleva sellos de combo, y del mismo combo que la versión", async () => {
    await conAppDe(b(), m, async (s) => {
      const v = await contenidoValido(s);
      const linea = await insertarLinea(s, await cuenta(s), { producto: p.gaseosa });
      acepta(await conjuntoDeLinea(s, linea, v));
      await rechazadoAlConfirmar(s, "linea_de_conjunto_incoherente");
    });
    await conAppDe(b(), m, async (s) => {
      const v = await contenidoValido(s);
      const linea = await insertarLinea(s, await cuenta(s));
      referencia(await conjuntoDeLinea(s, linea, v, p.otroCombo), "linea_conjunto_version_fkey");
    });
  });

  it("C7: la copia del salón lleva los mismos sellos que la origen; con otro elegido o sin sellos no confirma", async () => {
    const trasladar = async (s: SesionDePrueba, elegido: string | null) => {
      const v = await contenidoValido(s);
      const origen = await insertarLinea(s, await cuenta(s));
      await sellosValidos(s, origen, v);
      acepta(
        await s.intentar(
          `update linea_cuenta set estado = 'ANULADA', anulada_por = $2, anulada_en = $3, motivo_de_anulacion = 'TRASLADADA' where id = $1`,
          [origen, m.persona, AHORA],
        ),
      );
      acepta(
        await s.intentar(
          "update cuenta_consumo set total_provisorio = 0 where id = (select cuenta_id from linea_cuenta where id = $1)",
          [origen],
        ),
      );
      const destino = await cuenta(s);
      const nueva = await insertarLinea(s, destino, { directo: true });
      acepta(
        await s.directo(
          "insert into linea_copiada (empresa_id, linea_nueva_id, linea_origen_id, modo) values ($1, $2, $3, 'COMPLETA')",
          [m.empresa, nueva, origen],
        ),
      );
      if (elegido !== null) {
        acepta(await conjuntoDeLinea(s, nueva, v));
        acepta(await unidad(s, nueva, v, 1, 1, p.hamburguesa));
        acepta(await unidad(s, nueva, v, 2, 1, elegido));
        acepta(await unidad(s, nueva, v, 2, 2, p.jugo, { opciones: 1 }));
        acepta(await opcionSellada(s, nueva, 2, 2, naranja));
      }
    };
    await conAppDe(b(), m, async (s) => {
      await trasladar(s, p.gaseosa);
      acepta(await diferidos(s));
    });
    await conAppDe(b(), m, async (s) => {
      await trasladar(s, p.jugo);
      await rechazadoAlConfirmar(s, "linea_de_conjunto_copia_distinta");
    });
    await conAppDe(b(), m, async (s) => {
      await trasladar(s, null);
      await rechazadoAlConfirmar(s, "linea_de_conjunto_incompleta");
    });
  });

  // ---- solo inserción y aislamiento ------------------------------------------------------------------------------------------------
  const TABLAS = [
    "version_de_conjunto",
    "componente_de_conjunto",
    "candidato_de_componente",
    "opcion_predefinida_de_candidato",
    "linea_cuenta_conjunto",
    "linea_cuenta_componente",
    "componente_de_linea_opcion",
  ];

  it("solo inserción: nadie cambia ni borra lo guardado (tampoco el dueño de la base) y nadie trunca", async () => {
    await conAppDe(b(), m, async (s) => {
      const v = await contenidoValido(s);
      const linea = await insertarLinea(s, await cuenta(s));
      await sellosValidos(s, linea, v);
      acepta(await s.confirmar());
    });
    for (const tabla of TABLAS) {
      await expect(
        dueno.query(`update ${tabla} set empresa_id = empresa_id`),
        tabla,
      ).rejects.toThrow();
      await expect(dueno.query(`delete from ${tabla}`), tabla).rejects.toThrow();
      await expect(dueno.query(`truncate ${tabla}`), tabla).rejects.toThrow();
    }
    await conAppDe(b(), m, async (s) => {
      for (const tabla of TABLAS) {
        expect((await s.intentar(`update ${tabla} set empresa_id = empresa_id`)).ok, tabla).toBe(
          false,
        );
        expect((await s.intentar(`delete from ${tabla}`)).ok, tabla).toBe(false);
      }
    });
  });

  it("RLS forzada y una política por comando (SELECT e INSERT) en cada tabla nueva; la aplicación no tiene UPDATE ni DELETE", async () => {
    const r = await dueno.query<{ relname: string; forzada: boolean; comandos: string[] }>(
      `select c.relname, c.relforcerowsecurity as forzada,
              array(select p.polcmd::text from pg_policy p where p.polrelid = c.oid and p.polname not like '%\\_publico\\_de\\_carta' order by 1) as comandos
         from pg_class c where c.relname = any($1) and c.relnamespace = 'public'::regnamespace order by 1`,
      [TABLAS],
    );
    expect(r.rows).toHaveLength(TABLAS.length);
    for (const fila of r.rows) {
      expect(fila.forzada, fila.relname).toBe(true);
      expect(fila.comandos, fila.relname).toEqual(["a", "r"]);
    }
    // Las de la carta pública (0212) son SOLO de lectura y solo para el rol público, en las tres tablas que la regla «sale en la carta» necesita leer.
    const publicas = await dueno.query<{ tabla: string; cmd: string; roles: string }>(
      `select tablename as tabla, cmd, array_to_string(roles, ',') as roles from pg_policies
        where schemaname = 'public' and tablename = any($1) and policyname like '%\\_publico\\_de\\_carta' order by 1`,
      [TABLAS],
    );
    expect(publicas.rows).toEqual(
      ["candidato_de_componente", "componente_de_conjunto", "version_de_conjunto"].map((tabla) => ({
        tabla,
        cmd: "SELECT",
        roles: "pedernal_publico",
      })),
    );
    const privilegios = await dueno.query<{ n: number }>(
      `select count(*)::int as n from information_schema.role_table_grants
        where grantee = 'pedernal_app' and table_name = any($1) and privilege_type in ('UPDATE', 'DELETE', 'TRUNCATE')`,
      [TABLAS],
    );
    expect(privilegios.rows[0]?.n).toBe(0);
  });

  it("aislamiento: otra empresa no ve el contenido ni los sellos y no usa los productos de ésta", async () => {
    const v = await conAppDe(b(), m, async (s) => {
      const id = await contenidoValido(s);
      acepta(await s.confirmar());
      return id;
    });
    await conAppDe(b(), otra, async (s) => {
      for (const tabla of TABLAS) {
        const ve = await s.intentar(
          `select count(*)::int as n from ${tabla} where empresa_id = $1`,
          [m.empresa],
        );
        expect(ve.ok && ve.rows[0], tabla).toEqual({ n: 0 });
      }
      const alta = await s.intentar(
        `insert into componente_de_conjunto (empresa_id, version_id, posicion, tipo, cantidad, producto_id, candidatos)
         values ($1, $2, 3, 'FIJO', 1, $3, 0)`,
        [m.empresa, v, p.hamburguesa],
      );
      expect(alta.ok).toBe(false);
      const propiaVersion = await s.intentar(
        `insert into version_de_conjunto (empresa_id, producto_id, numero, componentes, creada_por, creada_en) values ($1, $2, 1, 1, $3, $4)`,
        [otra.empresa, p.combo, otra.persona, AHORA],
      );
      // El disparador no encuentra el combo en la empresa de la sesión: lo rechaza antes que la clave foránea.
      check(propiaVersion, "conjunto_incoherente");
    });
  });

  // ---- reversión ----------------------------------------------------------------------------------------------------------------
  describe("reversión", () => {
    const REVERSION = "reversiones/0181_revertir_combos.sql";
    const MIGRACION = "0181_combos.sql";
    // 0189 (medidas de un plato del combo) apunta al plato de la lista: se revierte antes y se vuelve a aplicar después.
    const REVERSION_DE_0189 = "reversiones/0189_revertir_medidas_de_un_plato_del_combo.sql";
    const MIGRACION_0189 = "0189_medidas_de_un_plato_del_combo.sql";
    // 0190 (lugares con platos de varias secciones) reemplaza cuerpos de 0189: se revierte antes que 0189 y se vuelve a aplicar después.
    const REVERSION_DE_0190 =
      "reversiones/0190_revertir_lugares_con_platos_de_varias_secciones.sql";
    const MIGRACION_0190 = "0190_lugares_con_platos_de_varias_secciones.sql";
    const FUNCIONES = [
      "conjunto_version_validar_alta",
      "conjunto_componente_validar_alta",
      "conjunto_candidato_validar_alta",
      "conjunto_opcion_predefinida_validar_alta",
      "conjunto_version_cuadra",
      "linea_componente_validar_alta",
      "componente_de_linea_opcion_validar_alta",
      "linea_de_conjunto_cuadra",
    ];
    const foto = async (c: pg.Client): Promise<string> => {
      const tablas = await c.query(
        "select table_name from information_schema.tables where table_schema = 'public' and table_name = any($1) order by 1",
        [TABLAS],
      );
      const funciones = await c.query(
        "select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = any($1) order by 1",
        [FUNCIONES],
      );
      const disparador = await c.query(
        "select tgname from pg_trigger where tgname = 'linea_de_conjunto_cuadra_linea' and not tgisinternal",
      );
      const restricciones = await c.query(
        `select conname, pg_get_constraintdef(oid) as d from pg_constraint
          where conname in ('producto_clase_de_uso_ck', 'producto_conjunto_ck') and connamespace = 'public'::regnamespace order by 1`,
      );
      const precio = await c.query<{ con: boolean }>(
        "select prosrc like '%''CONJUNTO''%' as con from pg_proc where proname = 'precio_de_venta_validar'",
      );
      return JSON.stringify([
        tablas.rows,
        funciones.rows,
        disparador.rows,
        restricciones.rows,
        precio.rows,
      ]);
    };

    it("sin datos revierte todo (tablas, funciones, el disparador de linea_cuenta, el CHECK y el precio de 0025) y se vuelve a aplicar igual", async () => {
      const aparte = await crearBaseAparte(base as NonNullable<typeof base>);
      const c = new pg.Client({ connectionString: aparte.base.dueno });
      await c.connect();
      await revertirElRenombre(c);
      try {
        const con = await foto(c);
        const reversion = await readFile(join(CARPETA_DE_MIGRACIONES, REVERSION), "utf8");
        const migracion = await readFile(join(CARPETA_DE_MIGRACIONES, MIGRACION), "utf8");
        const leer = (archivo: string) => readFile(join(CARPETA_DE_MIGRACIONES, archivo), "utf8");
        await c.query(await leer(REVERSION_DE_0190));
        await c.query(await leer(REVERSION_DE_0189));
        await c.query(reversion);
        const sin = JSON.parse(await foto(c)) as unknown[][];
        expect(sin.slice(0, 3)).toEqual([[], [], []]);
        expect(JSON.stringify(sin[3])).not.toContain("CONJUNTO");
        expect(sin[4]).toEqual([{ con: false }]);
        expect(
          (await c.query("select 1 from public.migracion where nombre = $1", [MIGRACION])).rowCount,
        ).toBe(0);
        await c.query(reversion).then(
          () => expect.unreachable("revertir sin las tablas tiene que avisar"),
          (error: unknown) => expect((error as { code?: string }).code).toBe("55000"),
        );
        await c.query(migracion);
        await c.query(await leer(MIGRACION_0189));
        await c.query(await leer(MIGRACION_0190));
        expect(await foto(c)).toBe(con);
      } finally {
        await c.end();
        await aparte.destruir();
      }
    });

    it("con un combo FRENA (55000) y no cambia nada", async () => {
      const aparte = await crearBaseAparte(base as NonNullable<typeof base>);
      const c = new pg.Client({ connectionString: aparte.base.dueno });
      await c.connect();
      try {
        const mundo = await crearMundo(c);
        await productoDeBase(c, mundo.empresa, { nombre: "Combo", clase: "CONJUNTO" });
        const antes = await foto(c);
        const reversion = await readFile(join(CARPETA_DE_MIGRACIONES, REVERSION), "utf8");
        await c.query(reversion).then(
          () => expect.unreachable("revertir con datos tiene que frenar"),
          (error: unknown) => expect((error as { code?: string }).code).toBe("55000"),
        );
        expect(await foto(c)).toBe(antes);
      } finally {
        await c.end();
        await aparte.destruir();
      }
    });
  });
});
