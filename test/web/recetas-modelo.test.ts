import { describe, expect, it } from "vitest";
import { leerLaEntradaDeLaListaDeRecetas } from "../../src/composicion/entradas-de-recetas";
import {
  FILTROS_DE_RECETAS,
  RUTA_DE_RECETAS,
  direccionDeLaListaDeRecetas,
  leerElFiltroDeRecetas,
  leerLaPaginaDeRecetas,
  leerElProductoDeLaDireccion,
  rutaDeEditarLaReceta,
  rutaDeLaCocina,
  rutaDeLaReceta,
  rutaDeLaRecetaNueva,
} from "../../apps/web/ui/plantillas/recetas/filtros-de-recetas";
import {
  armarLaCocina,
  armarLaReceta,
  type RecetaDeLaFicha,
} from "../../apps/web/ui/plantillas/recetas/modelo-de-receta";
import { armarLaListaDeRecetas } from "../../apps/web/ui/plantillas/recetas/modelo-de-recetas";

/**
 * El modelo de vista de Recetas (lista, ficha y ficha de cocina): lo que se ve en cada situación y nada más. Previene: un costo que pasa por `Number` (se pierde precisión), un cero donde
 * falta el costo, costos en una pantalla que no los trajo (el operador), una opción del filtro que la composición no acepta, y un texto armado a mano en lugar del aprobado.
 */

const ID = "0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b";

describe("las direcciones y el filtro", () => {
  it("la lista, la ficha y la cocina", () => {
    expect(RUTA_DE_RECETAS).toBe("/catalogo/recetas");
    expect(rutaDeLaReceta(ID)).toBe(`/catalogo/recetas/${ID}`);
    expect(rutaDeLaCocina(ID)).toBe(`/catalogo/recetas/${ID}/cocina`);
    expect(rutaDeEditarLaReceta(ID)).toBe(`/catalogo/recetas/${ID}/editar`);
  });

  it("la receta nueva, con o sin un producto ya elegido; el producto de la dirección es lo que dice", () => {
    expect(rutaDeLaRecetaNueva()).toBe("/catalogo/recetas/nueva");
    expect(rutaDeLaRecetaNueva(null)).toBe("/catalogo/recetas/nueva");
    expect(rutaDeLaRecetaNueva(ID)).toBe(`/catalogo/recetas/nueva?producto=${ID}`);
    expect(leerElProductoDeLaDireccion({ producto: ID })).toBe(ID);
    expect(leerElProductoDeLaDireccion({ producto: [ID, "x"] })).toBe(ID);
    expect(leerElProductoDeLaDireccion({})).toBe("");
  });

  it("sin filtro es la lista pelada; el filtro y la página viajan en la dirección", () => {
    expect(direccionDeLaListaDeRecetas("", null)).toBe("/catalogo/recetas");
    expect(direccionDeLaListaDeRecetas("sin", null)).toBe("/catalogo/recetas?receta=sin");
    expect(direccionDeLaListaDeRecetas("", "abc")).toBe("/catalogo/recetas?despues=abc");
    expect(direccionDeLaListaDeRecetas("sin", "a b")).toBe(
      "/catalogo/recetas?receta=sin&despues=a+b",
    );
  });

  it("lo que no es una opción conocida vuelve a «Todas» (también un valor repetido o raro)", () => {
    expect(leerElFiltroDeRecetas({ receta: "sin" })).toBe("sin");
    expect(leerElFiltroDeRecetas({ receta: ["sin", "con"] })).toBe("sin");
    expect(leerElFiltroDeRecetas({ receta: "con" })).toBe("");
    expect(leerElFiltroDeRecetas({ receta: "SIN" })).toBe("");
    expect(leerElFiltroDeRecetas({ receta: "'; drop table" })).toBe("");
    expect(leerElFiltroDeRecetas({})).toBe("");
  });

  it("la página es lo que dice la dirección (la valida el servidor); sin nada es la primera", () => {
    expect(leerLaPaginaDeRecetas({ despues: "xyz" })).toBe("xyz");
    expect(leerLaPaginaDeRecetas({ despues: ["uno", "dos"] })).toBe("uno");
    expect(leerLaPaginaDeRecetas({})).toBe("");
  });

  it("cada opción del filtro es una que la composición acepta y filtra «sin receta»", () => {
    for (const filtro of FILTROS_DE_RECETAS) {
      const entrada = leerLaEntradaDeLaListaDeRecetas({
        texto: "",
        conReceta: filtro,
        activo: "",
        despues: "",
      });
      expect(entrada).toEqual({ conReceta: false });
    }
  });
});

describe("la lista de recetas", () => {
  const lista = {
    recetas: [
      { productoId: ID, nombre: "Pizza", version: 3, costoPorUnidad: "1234.565000" },
      { productoId: "b", nombre: "Tarta", version: 1, costoPorUnidad: null },
      { productoId: "c", nombre: "Flan", version: null, costoPorUnidad: undefined },
    ],
    siguiente: null,
  };

  it("filtros «Todas» y «Sin receta» como enlaces; el actual se marca", () => {
    expect(armarLaListaDeRecetas(lista, "").filtros).toEqual([
      { href: "/catalogo/recetas", texto: "Todas", actual: true },
      { href: "/catalogo/recetas?receta=sin", texto: "Sin receta", actual: false },
    ]);
    expect(armarLaListaDeRecetas(lista, "sin").filtros.map((f) => f.actual)).toEqual([false, true]);
  });

  it("una fila por producto: el costo a 2 decimales (mitad hacia arriba), «Sin costo» si falta y «Sin receta» si no tiene", () => {
    const armada = armarLaListaDeRecetas(lista, "");
    expect(armada.filas).toEqual([
      {
        id: ID,
        href: `/catalogo/recetas/${ID}`,
        nombre: "Pizza",
        costo: "$ 1.234,57",
        sinReceta: null,
      },
      {
        id: "b",
        href: "/catalogo/recetas/b",
        nombre: "Tarta",
        costo: "Sin costo",
        sinReceta: null,
      },
      {
        id: "c",
        href: "/catalogo/recetas/c",
        nombre: "Flan",
        costo: null,
        sinReceta: "Sin receta",
      },
    ]);
    expect(armada.vacio).toBeNull();
  });

  it("sin receta con costos (un gerente: la consulta trae null) dice «Sin receta», sin «Sin costo» ni cero; y sin otra página no hay «Página siguiente»", () => {
    const armada = armarLaListaDeRecetas(
      {
        recetas: [{ productoId: ID, nombre: "Flan", version: null, costoPorUnidad: null }],
        siguiente: null,
      },
      "",
    );
    expect(armada.filas[0]).toMatchObject({ costo: null, sinReceta: "Sin receta" });
    expect(armada.siguiente).toBeNull();
  });

  it("sin costos en la consulta (un operador) no hay costo ni hueco: nunca cero", () => {
    const armada = armarLaListaDeRecetas(
      { recetas: [{ productoId: ID, nombre: "Pizza", version: 3 }], siguiente: null },
      "",
    );
    expect(armada.filas[0]?.costo).toBeNull();
    expect(JSON.stringify(armada)).not.toContain("$ 0");
  });

  it("el costo es exacto: no pasa por Number (un importe grande no pierde dígitos)", () => {
    const armada = armarLaListaDeRecetas(
      {
        recetas: [
          { productoId: ID, nombre: "Pizza", version: 1, costoPorUnidad: "123456789012.345678" },
        ],
        siguiente: null,
      },
      "",
    );
    expect(armada.filas[0]?.costo).toBe("$ 123.456.789.012,35");
  });

  it("«Nueva receta» solo si el servidor ya resolvió que la persona puede guardar (todo lo que no sea true, no)", () => {
    expect(armarLaListaDeRecetas(lista, "", { editar: true }).nueva).toEqual({
      href: "/catalogo/recetas/nueva",
      texto: "Nueva receta",
    });
    for (const acciones of [{}, { editar: false }, { editar: undefined }]) {
      expect(armarLaListaDeRecetas(lista, "", acciones).nueva).toBeNull();
    }
    expect(armarLaListaDeRecetas(lista, "").nueva).toBeNull();
  });

  it("sin recetas dice «Sin resultados»; con página siguiente ofrece «Página siguiente» con el filtro", () => {
    expect(armarLaListaDeRecetas({ recetas: [], siguiente: null }, "").vacio).toBe(
      "Sin resultados",
    );
    expect(armarLaListaDeRecetas({ ...lista, siguiente: "k" }, "sin").siguiente).toEqual({
      href: "/catalogo/recetas?receta=sin&despues=k",
      texto: "Página siguiente",
    });
  });
});

const receta = (cambios: Partial<NonNullable<RecetaDeLaFicha["ficha"]>> = {}): RecetaDeLaFicha => ({
  producto: { id: ID, nombre: "Pizza muzzarella" },
  ficha: {
    version: 3,
    esLaVigente: true,
    rinde: "10.0000",
    pasos: "Amasar, dejar levar y hornear.",
    componentes: [
      {
        numero: 1,
        nombre: "Harina",
        clase: "MATERIA_PRIMA",
        bruto: "2.5000",
        unidadId: "KILOGRAMO",
        merma: "0.0000",
        neto: "2.5000",
        costo: "1500.000000",
      },
      {
        numero: 2,
        nombre: "Tomate",
        clase: "MATERIA_PRIMA",
        bruto: "1.0000",
        unidadId: "KILOGRAMO",
        merma: "12.5000",
        neto: "0.8750",
        costo: null,
      },
    ],
    costos: { porUnidad: "300.500000", incompleto: false },
    ...cambios,
  },
});

describe("la ficha de una receta", () => {
  it("versión vigente, rinde, costo de la comida y cada ingrediente con su clase, bruto y, si hay merma, merma y neto", () => {
    const armada = armarLaReceta(receta());
    expect(armada.titulo).toBe("Pizza muzzarella");
    expect(armada.sinReceta).toBeNull();
    expect(armada.version).toBe("Versión 3 · vigente");
    expect(armada.datos).toEqual([
      { rotulo: "Rinde", valor: "10", fuerte: false },
      { rotulo: "Costo de la comida", valor: "$ 300,50", fuerte: true },
    ]);
    expect(armada.ingredientes?.titulo).toBe("Ingredientes");
    expect(armada.ingredientes?.filas).toEqual([
      {
        clave: "1",
        nombre: "Harina",
        costo: "$ 1.500,00",
        detalle: "Materia prima · Bruto 2,5 Kilogramo",
      },
      {
        clave: "2",
        nombre: "Tomate",
        costo: "Sin costo",
        detalle: "Materia prima · Bruto 1 Kilogramo · Merma 12,5 % · Neto 0,875 Kilogramo",
      },
    ]);
    expect(armada.pasos).toEqual({ titulo: "Pasos", texto: "Amasar, dejar levar y hornear." });
    expect(armada.cocina).toEqual({
      href: `/catalogo/recetas/${ID}/cocina`,
      texto: "Ficha de cocina",
    });
  });

  it("un costo incompleto dice «Sin costo» (nunca cero ni un parcial)", () => {
    const armada = armarLaReceta(receta({ costos: { porUnidad: "10.000000", incompleto: true } }));
    expect(armada.datos[1]).toEqual({
      rotulo: "Costo de la comida",
      valor: "Sin costo",
      fuerte: true,
    });
  });

  describe("precio sin IVA, food cost y margen", () => {
    const conVenta = (venta: {
      precioSinIva: string | null;
      foodCost: string | null;
      margen: string | null;
      margenPorcentaje: string | null;
    }) =>
      armarLaReceta(receta({ costos: { porUnidad: "3850.000000", incompleto: false, venta } }))
        .datos;

    it("con todo calculado: «Precio sin IVA», «Food cost» y «Margen» (pesos y porcentaje) debajo de «Costo de la comida»", () => {
      expect(
        conVenta({
          precioSinIva: "10000.00",
          foodCost: "38.5",
          margen: "6150.00",
          margenPorcentaje: "61.5",
        }),
      ).toEqual([
        { rotulo: "Rinde", valor: "10", fuerte: false },
        { rotulo: "Costo de la comida", valor: "$ 3.850,00", fuerte: true },
        { rotulo: "Precio sin IVA", valor: "$ 10.000,00", fuerte: false },
        { rotulo: "Food cost", valor: "38,5 %", fuerte: false },
        { rotulo: "Margen", valor: "$ 6.150,00 · 61,5 %", fuerte: true },
      ]);
    });

    it("costo mayor que el precio: food cost sobre 100 % y margen negativo con su signo (no se corta ni se pone en cero)", () => {
      const filas = conVenta({
        precioSinIva: "3719.01",
        foodCost: "103.5",
        margen: "-130.99",
        margenPorcentaje: "-3.5",
      });
      expect(filas.map((f) => f.valor).slice(2)).toEqual([
        "$ 3.719,01",
        "103,5 %",
        "-$ 130,99 · -3,5 %",
      ]);
    });

    it("sin dato: cada fila lo dice con «Sin dato», nunca un cero ni un número inventado", () => {
      const filas = conVenta({
        precioSinIva: null,
        foodCost: null,
        margen: null,
        margenPorcentaje: null,
      });
      expect(filas.map((f) => [f.rotulo, f.valor]).slice(2)).toEqual([
        ["Precio sin IVA", "Sin dato"],
        ["Food cost", "Sin dato"],
        ["Margen", "Sin dato"],
      ]);
    });

    it("el margen lleva pesos Y porcentaje: si falta uno de los dos, «Sin dato»", () => {
      const filas = conVenta({
        precioSinIva: "10000.00",
        foodCost: "38.5",
        margen: "6150.00",
        margenPorcentaje: null,
      });
      expect(filas.at(-1)?.valor).toBe("Sin dato");
      const otro = conVenta({
        precioSinIva: "10000.00",
        foodCost: "38.5",
        margen: null,
        margenPorcentaje: "61.5",
      });
      expect(otro.at(-1)?.valor).toBe("Sin dato");
    });

    it("sin la venta en la consulta (no la trajo) no hay filas nuevas", () => {
      expect(armarLaReceta(receta()).datos.map((d) => d.rotulo)).toEqual([
        "Rinde",
        "Costo de la comida",
      ]);
    });
  });

  it("sin costos en la consulta (un operador): ni «Costo de la comida» ni costo por línea ni huecos", () => {
    const sinCostos = receta();
    const ficha = sinCostos.ficha!;
    const armada = armarLaReceta({
      ...sinCostos,
      ficha: {
        ...ficha,
        costos: undefined,
        componentes: ficha.componentes.map((l) => ({ ...l, costo: undefined })),
      },
    });
    expect(armada.datos.map((d) => d.rotulo)).toEqual(["Rinde"]);
    expect(armada.ingredientes?.filas.map((f) => f.costo)).toEqual([null, null]);
    expect(JSON.stringify(armada)).not.toMatch(/\$|Sin costo/);
  });

  it("«Editar» lleva a editar la receta, solo si el servidor deja; sin receta ofrece «Nueva receta» con el producto elegido", () => {
    expect(armarLaReceta(receta(), { editar: true }).editar).toEqual({
      href: `/catalogo/recetas/${ID}/editar`,
      texto: "Editar",
    });
    for (const acciones of [{}, { editar: false }, { editar: undefined }]) {
      expect(armarLaReceta(receta(), acciones).editar).toBeNull();
    }
    expect(armarLaReceta(receta()).editar).toBeNull();
    const sin = { producto: { id: ID, nombre: "Flan" }, ficha: null };
    expect(armarLaReceta(sin, { editar: true }).editar).toEqual({
      href: `/catalogo/recetas/nueva?producto=${ID}`,
      texto: "Nueva receta",
    });
    expect(armarLaReceta(sin, { editar: false }).editar).toBeNull();
  });

  it("con sucursal elegida dice cuál receta rige: «Receta de la central» o «Receta propia de esta sucursal»; «La central cambió» solo si la central avanzó; sin sucursal no hay rótulo", () => {
    expect(armarLaReceta(receta()).ambito).toBeNull();
    expect(
      armarLaReceta(receta(), {}, {}, { rige: "CENTRAL", centralCambio: false }).ambito,
    ).toEqual({
      rotulo: "Receta de la central",
      aviso: null,
      comparar: null,
    });
    expect(
      armarLaReceta(receta(), {}, {}, { rige: "PROPIA", centralCambio: false }).ambito,
    ).toEqual({
      rotulo: "Receta propia de esta sucursal",
      aviso: null,
      comparar: null,
    });
    expect(armarLaReceta(receta(), {}, {}, { rige: "PROPIA", centralCambio: true }).ambito).toEqual(
      {
        rotulo: "Receta propia de esta sucursal",
        aviso: "La central cambió",
        comparar: null,
      },
    );
  });

  it("«Versiones» solo cuando lo que se ve es la receta de la central; «Comparar» del aviso lleva de la versión de la que nació la propia a la última de la central", () => {
    expect(armarLaReceta(receta()).versiones).toEqual({
      href: `/catalogo/recetas/${ID}/versiones`,
      texto: "Versiones",
    });
    expect(
      armarLaReceta(receta(), {}, {}, { rige: "CENTRAL", centralCambio: false }).versiones,
    ).toEqual({ href: `/catalogo/recetas/${ID}/versiones`, texto: "Versiones" });
    expect(
      armarLaReceta(receta(), {}, {}, { rige: "PROPIA", centralCambio: false }).versiones,
    ).toBeNull();
    const aviso = (central: { origen: number | null; ultima: number } | undefined, cambio = true) =>
      armarLaReceta(receta(), {}, {}, { rige: "PROPIA", centralCambio: cambio, central }).ambito
        ?.comparar;
    expect(aviso({ origen: 2, ultima: 5 })).toEqual({
      href: `/catalogo/recetas/${ID}/versiones/comparar?desde=2&hasta=5`,
      texto: "Comparar",
    });
    // Sin saber de cuál nació, o si la central no cambió, no hay a qué comparar.
    expect(aviso({ origen: null, ultima: 5 })).toBeNull();
    expect(aviso({ origen: 0, ultima: 5 })).toBeNull();
    expect(aviso(undefined)).toBeNull();
    expect(aviso({ origen: 2, ultima: 5 }, false)).toBeNull();
  });

  it("«Volver a la central» solo sobre una propia y solo si el servidor deja; «Editar» sigue significando editar", () => {
    const con = (r: "CENTRAL" | "PROPIA", acciones: { editar?: boolean; volver?: boolean }) =>
      armarLaReceta(receta(), acciones, {}, { rige: r, centralCambio: false });
    expect(con("PROPIA", { volver: true }).volver).toEqual({ texto: "Volver a la central" });
    expect(con("PROPIA", { volver: false }).volver).toBeNull();
    expect(con("PROPIA", {}).volver).toBeNull();
    expect(con("CENTRAL", { volver: true }).volver).toBeNull();
    expect(armarLaReceta(receta(), { volver: true }).volver).toBeNull();
    for (const rige of ["CENTRAL", "PROPIA"] as const) {
      expect(con(rige, { editar: true }).editar).toEqual({
        href: `/catalogo/recetas/${ID}/editar`,
        texto: "Editar",
      });
    }
  });

  it("una versión vieja no dice «vigente»; sin pasos no hay sección", () => {
    const armada = armarLaReceta(receta({ esLaVigente: false, pasos: null }));
    expect(armada.version).toBe("Versión 3");
    expect(armada.pasos).toBeNull();
  });

  it("un producto sin receta dice «Este producto no tiene receta» y nada más", () => {
    const armada = armarLaReceta({ producto: { id: ID, nombre: "Flan" }, ficha: null });
    expect(armada).toEqual({
      titulo: "Flan",
      sinReceta: "Este producto no tiene receta",
      version: null,
      datos: [],
      ingredientes: null,
      elecciones: null,
      pasos: null,
      cocina: null,
      editar: null,
      volver: null,
      versiones: null,
      ambito: null,
    });
  });

  it("una clase o una unidad que la pantalla no conoce se dicen con el propio valor (no se esconde el ingrediente)", () => {
    const ficha = receta().ficha!;
    const armada = armarLaReceta({
      producto: { id: ID, nombre: "X" },
      ficha: {
        ...ficha,
        componentes: [{ ...ficha.componentes[0]!, clase: "RARA", unidadId: "PARSEC" }],
      },
    });
    expect(armada.ingredientes?.filas[0]?.detalle).toBe("RARA · Bruto 2,5 PARSEC");
  });
});

describe("la ficha de una receta con elecciones (food cost con opciones, DEC-PRO-114)", () => {
  const SIN_DATO = { precioSinIva: null, foodCost: null, margen: null, margenPorcentaje: null };
  const opcion = (cambios: Record<string, unknown> = {}) => ({
    opcionId: "o1",
    nombre: "Puré",
    recargo: null,
    costo: "420.000000",
    costoDelPlato: "3870.000000",
    venta: {
      precioSinIva: "10000.00",
      foodCost: "38.7",
      margen: "6130.00",
      margenPorcentaje: "61.3",
    },
    ...cambios,
  });
  const conElecciones = (grupos: unknown) =>
    armarLaReceta(
      receta({
        costos: {
          porUnidad: "3450.000000",
          incompleto: false,
          elecciones: grupos as never,
        },
      }),
    ).elecciones;

  it("«Según lo que elija el cliente»: un bloque por grupo con costo, plato con la opción, food cost y margen", () => {
    const e = conElecciones([
      {
        grupoId: "g1",
        nombre: "Guarnición",
        esObligatorio: true,
        admiteVarias: false,
        opciones: [
          opcion(),
          opcion({
            opcionId: "o2",
            nombre: "Papas fritas",
            recargo: "1210.000000",
            costo: "610.000000",
            costoDelPlato: "4060.000000",
            venta: {
              precioSinIva: "11000.00",
              foodCost: "36.9",
              margen: "6940.00",
              margenPorcentaje: "63.1",
            },
          }),
        ],
      },
    ]);
    expect(e?.titulo).toBe("Según lo que elija el cliente");
    expect(e?.columnas).toEqual({
      costo: "Costo",
      plato: "Plato con la opción",
      foodCost: "Food cost",
      margen: "Margen",
    });
    expect(e?.grupos).toEqual([
      {
        clave: "g1",
        nombre: "Guarnición",
        reglas: "Obligatorio",
        filas: [
          {
            clave: "o1",
            nombre: "Puré",
            recargo: null,
            costo: "$ 420,00",
            plato: "$ 3.870,00",
            foodCost: "38,7 %",
            margen: "$ 6.130,00 · 61,3 %",
          },
          {
            clave: "o2",
            nombre: "Papas fritas",
            recargo: "Se cobra $ 1.210,00 de más",
            costo: "$ 610,00",
            plato: "$ 4.060,00",
            foodCost: "36,9 %",
            margen: "$ 6.940,00 · 63,1 %",
          },
        ],
      },
    ]);
  });

  it("lo que no se sabe se dice: «Sin costo» en la opción, «Sin dato» en el plato, el food cost y el margen (nunca cero)", () => {
    const e = conElecciones([
      {
        grupoId: "g1",
        nombre: "Guarnición",
        esObligatorio: false,
        admiteVarias: false,
        opciones: [opcion({ costo: null, costoDelPlato: null, venta: SIN_DATO })],
      },
    ]);
    expect(e?.grupos[0]?.filas[0]).toMatchObject({
      costo: "Sin costo",
      plato: "Sin dato",
      foodCost: "Sin dato",
      margen: "Sin dato",
    });
  });

  it("un margen negativo conserva su signo; «Obligatorio» y «Se puede elegir más de una» solo cuando corresponden", () => {
    const e = conElecciones([
      {
        grupoId: "g1",
        nombre: "Extras",
        esObligatorio: true,
        admiteVarias: true,
        opciones: [
          opcion({
            venta: {
              precioSinIva: "3719.01",
              foodCost: "103.5",
              margen: "-130.99",
              margenPorcentaje: "-3.5",
            },
          }),
        ],
      },
      {
        grupoId: "g2",
        nombre: "Salsa",
        esObligatorio: false,
        admiteVarias: false,
        opciones: [opcion()],
      },
    ]);
    expect(e?.grupos[0]?.reglas).toBe("Obligatorio · Se puede elegir más de una");
    expect(e?.grupos[0]?.filas[0]?.foodCost).toBe("103,5 %");
    expect(e?.grupos[0]?.filas[0]?.margen).toBe("-$ 130,99 · -3,5 %");
    expect(e?.grupos[1]?.reglas).toBeNull();
  });

  it("sin grupos (o sin costos.ver) no hay sección", () => {
    expect(conElecciones([])).toBeNull();
    expect(armarLaReceta(receta()).elecciones).toBeNull();
    expect(armarLaReceta({ ...receta(), ficha: null }).elecciones).toBeNull();
  });
});

describe("la ficha de cocina", () => {
  const cocina = {
    version: 3,
    rinde: "10.0000",
    pasos: "Hornear.",
    componentes: [
      { productoId: "p1", nombre: "Harina", cantidad: "2.5000", unidadId: "KILOGRAMO" },
      { productoId: "p2", nombre: "Agua", cantidad: "1.0000", unidadId: "LITRO" },
    ],
  };

  it("el nombre, «Rinde N · Versión V», cada ingrediente con su cantidad bruta y los pasos", () => {
    expect(armarLaCocina("Pizza", cocina)).toEqual({
      titulo: "Pizza",
      encabezado: "Rinde 10 · Versión 3",
      filas: [
        { clave: "0-p1", nombre: "Harina", cantidad: "2,5 Kilogramo" },
        { clave: "1-p2", nombre: "Agua", cantidad: "1 Litro" },
      ],
      pasos: "Hornear.",
    });
  });

  it("sin pasos no hay pasos; nunca lleva costos ni precios", () => {
    const armada = armarLaCocina("Pizza", { ...cocina, pasos: null });
    expect(armada.pasos).toBeNull();
    expect(JSON.stringify(armada)).not.toMatch(/\$|costo|precio/i);
  });
});
