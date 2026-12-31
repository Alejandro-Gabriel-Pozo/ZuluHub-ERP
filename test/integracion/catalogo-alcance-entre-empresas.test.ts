import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { DECLARACIONES_DE_CONSULTAS_DE_CATALOGO } from "../../src/modulos/catalogo/publico";
import { cartaDeBase, cuentaDeImagenDeBase } from "./carta-publica-apoyo";
import {
  grupoDeBase,
  montarCatalogo,
  nombreAlAzarDeProducto,
  nuevoId,
  opcionDeBase,
  precioDeBase,
  productoDeBase,
  valorDe,
  type ContextoOperativo,
  type EscenarioDeCatalogo,
} from "./catalogo-apoyo";

/**
 * Cada consulta por pantalla del catálogo, pedida desde OTRA empresa (con sus listas y con los identificadores de la primera), no devuelve nada de la primera: ni un id ni un nombre.
 * La misma consulta pedida por la dueña sí los trae (sin eso la prueba no diría nada). Se comprueba lo que se ve, con el filtro del código y la seguridad por filas de la base juntos.
 * La tabla `CONSULTAS` está atada a las declaraciones: una consulta nueva sin su caso no compila. Previene: que una lista nueva o un cambio en una existente muestre el catálogo de otra empresa.
 */
const base = inject("baseDePruebas");
/** Anterior al «ahora» de los contextos de prueba: los precios ya rigen. */
const AHORA = "2026-10-01T00:00:00.000Z";

type Catalogo = Awaited<ReturnType<typeof montarCatalogo>>;
type Nombre = keyof typeof DECLARACIONES_DE_CONSULTAS_DE_CATALOGO;

type Datos = {
  producto: string;
  insumo: string;
  familia: string;
  nodo: string;
  combo: string;
  sucursal: string;
  /** Todo lo que identifica a la empresa dueña: ids y nombres. Nada de esto puede salir en la respuesta a otra empresa. */
  marcas: ReadonlySet<string>;
};

/** Cómo se pide cada consulta (`datos` = los identificadores de la empresa DUEÑA) y si a la dueña le tiene que volver algo suyo. */
type Caso = Readonly<{
  pedir: (c: Catalogo, contexto: ContextoOperativo, datos: Datos) => Promise<unknown>;
  /** `false` solo para lo que no es de ninguna empresa (las unidades) o contesta un sí/no. */
  laDuenaLoVe: boolean;
}>;

const CONSULTAS: Record<Nombre, Caso> = {
  listarProductos: { pedir: (c, x) => c.consultas.listarProductos(x), laDuenaLoVe: true },
  hayProductos: { pedir: (c, x) => c.consultas.hayProductos(x), laDuenaLoVe: false },
  hayProductosSinPrecio: {
    pedir: (c, x) => c.consultas.hayProductosSinPrecio(x),
    laDuenaLoVe: false,
  },
  productosParaVender: {
    pedir: (c, x, d) => c.consultas.productosParaVender(x, { sucursalId: d.sucursal }),
    laDuenaLoVe: true,
  },
  promocionesParaVender: {
    pedir: (c, x, d) => c.consultas.promocionesParaVender(x, { sucursalId: d.sucursal }),
    laDuenaLoVe: true,
  },
  verProducto: {
    pedir: (c, x, d) => c.consultas.verProducto(x, { productoId: d.producto }),
    laDuenaLoVe: true,
  },
  verPresentacionesDelProducto: {
    pedir: (c, x, d) => c.consultas.verPresentacionesDelProducto(x, { productoId: d.insumo }),
    laDuenaLoVe: true,
  },
  preciosDelProducto: {
    pedir: (c, x, d) => c.consultas.preciosDelProducto(x, { productoId: d.producto }),
    laDuenaLoVe: true,
  },
  productosParaConsumo: {
    pedir: (c, x) => c.consultas.productosParaConsumo(x),
    laDuenaLoVe: true,
  },
  productosVendibles: {
    pedir: (c, x) => c.consultas.productosVendibles(x),
    laDuenaLoVe: true,
  },
  productosParaCopiar: {
    pedir: (c, x, d) => c.consultas.productosParaCopiar(x, { productoDestinoId: d.insumo }),
    laDuenaLoVe: true,
  },
  vistaPreviaDeCopiaDeOpciones: {
    pedir: (c, x, d) =>
      c.consultas.vistaPreviaDeCopiaDeOpciones(x, {
        productoOrigenId: d.producto,
        productoDestinoId: d.insumo,
      }),
    laDuenaLoVe: true,
  },
  listarSeccionesDeCarta: {
    pedir: (c, x) => c.consultas.listarSeccionesDeCarta(x),
    laDuenaLoVe: true,
  },
  listarSeccionesParaGestionar: {
    pedir: (c, x) => c.consultas.listarSeccionesParaGestionar(x),
    laDuenaLoVe: true,
  },
  listarFichasDeOpcion: {
    pedir: (c, x) => c.consultas.listarFichasDeOpcion(x),
    laDuenaLoVe: true,
  },
  fichasDeLasOpcionesDelProducto: {
    pedir: (c, x, d) => c.consultas.fichasDeLasOpcionesDelProducto(x, { productoId: d.producto }),
    laDuenaLoVe: true,
  },
  opcionesParaLaPantalla: {
    pedir: (c, x, d) => c.consultas.opcionesParaLaPantalla(x, { productoId: d.producto }),
    laDuenaLoVe: true,
  },
  listarFamilias: { pedir: (c, x) => c.consultas.listarFamilias(x), laDuenaLoVe: true },
  verFamilia: {
    pedir: (c, x, d) => c.consultas.verFamilia(x, { familiaId: d.familia }),
    laDuenaLoVe: true,
  },
  listarPromociones: { pedir: (c, x) => c.consultas.listarPromociones(x), laDuenaLoVe: true },
  verPromocion: {
    pedir: (c, x, d) => c.consultas.verPromocion(x, { productoId: d.combo }),
    laDuenaLoVe: true,
  },
  saleEnLaCartaDeLasPromociones: {
    pedir: (c, x, d) => c.consultas.saleEnLaCartaDeLasPromociones(x, { sucursalId: d.sucursal }),
    laDuenaLoVe: true,
  },
  listarUnidades: { pedir: (c, x) => c.consultas.listarUnidades(x), laDuenaLoVe: false },
  listarClasificacion: {
    pedir: (c, x) => c.consultas.listarClasificacion(x),
    laDuenaLoVe: true,
  },
  destinosParaMoverNodo: {
    pedir: (c, x, d) => c.consultas.destinosParaMoverNodo(x, { nodoId: d.nodo }),
    laDuenaLoVe: true,
  },
  verClasificacionDelProducto: {
    pedir: (c, x, d) => c.consultas.verClasificacionDelProducto(x, { productoId: d.producto }),
    laDuenaLoVe: true,
  },
  verCartaPublica: {
    pedir: (c, x, d) => c.consultas.verCartaPublica(x, { sucursalId: d.sucursal }),
    laDuenaLoVe: true,
  },
  productosOcultos: {
    pedir: (c, x, d) => c.consultas.productosOcultos(x, { sucursalId: d.sucursal }),
    laDuenaLoVe: true,
  },
  productosFueraDeLaCarta: {
    pedir: (c, x, d) => c.consultas.productosFueraDeLaCarta(x, { sucursalId: d.sucursal }),
    laDuenaLoVe: true,
  },
  verPlatosDeLaCarta: {
    pedir: (c, x, d) => c.consultas.verPlatosDeLaCarta(x, { sucursalId: d.sucursal }),
    laDuenaLoVe: true,
  },
  listarCuentasDeImagen: {
    pedir: (c, x) => c.consultas.listarCuentasDeImagen(x),
    laDuenaLoVe: true,
  },
};

/** Todos los textos que hay en una respuesta (valores, a cualquier profundidad). Las claves de un `Map` también. */
function textosDe(valor: unknown, en = new Set<string>()): Set<string> {
  if (typeof valor === "string") en.add(valor);
  else if (valor instanceof Map || valor instanceof Set)
    for (const x of valor.entries()) textosDe(x, en);
  else if (typeof valor === "object" && valor !== null)
    for (const x of Object.values(valor)) textosDe(x, en);
  return en;
}

describe.skipIf(base === null)("catálogo: ninguna consulta muestra lo de otra empresa", () => {
  let c: Catalogo;
  let duena: EscenarioDeCatalogo;
  let otra: EscenarioDeCatalogo;
  let datos: Datos;

  beforeAll(async () => {
    if (base === null) return;
    c = await montarCatalogo(base, { conjuntos: true, conexiones: 6 });
    duena = await c.escenario();
    otra = await c.escenario();
    const e = duena.empresa;
    const nombres: string[] = [];
    const nombre = (prefijo: string) => {
      const n = nombreAlAzarDeProducto(prefijo);
      nombres.push(n);
      return n;
    };

    const seccion = valorDe(
      await c.casos.crearSeccionDeCarta(duena.gerente, {
        id: nuevoId(),
        nombre: nombre("Seccion"),
        orden: 0,
      }),
    ).seccionId;
    const producto = await productoDeBase(c.dueno, e, { nombre: nombre("Plato") });
    await c.dueno.query("update producto set seccion_de_vidriera_id = $2 where id = $1", [
      producto,
      seccion,
    ]);
    const precio = await precioDeBase(c.dueno, {
      empresa: e,
      producto,
      precio: "1000",
      desde: AHORA,
    });
    const nombreDelGrupo = nombre("Grupo");
    const nombreDeLaOpcion = nombre("Opcion");
    const grupo = await grupoDeBase(c.dueno, e, producto, {
      clase: "ADICIONAL",
      nombre: nombreDelGrupo,
    });
    const opcion = (
      await opcionDeBase(c.dueno, e, producto, grupo, { nombre: nombreDeLaOpcion, recargo: "10" })
    ).opcion;
    const insumo = await productoDeBase(c.dueno, e, { nombre: nombre("Harina"), clase: "INSUMO" });
    const presentacion = valorDe(
      await c.casos.crearPresentacion(duena.gerente, {
        productoId: insumo,
        nombre: nombre("Bolsa"),
        cantidad: "25",
        dePesoVariable: false,
      }),
    ).presentacion.id;

    const familia = nuevoId();
    valorDe(await c.casos.crearFamilia(duena.gerente, { id: familia, nombre: nombre("Familia") }));
    valorDe(
      await c.casos.agregarProductoAFamilia(duena.gerente, {
        familiaId: familia,
        productoId: producto,
        versionEsperada: 1,
      }),
    );
    const departamento = nuevoId();
    valorDe(
      await c.casos.crearNodoDeClasificacion(duena.gerente, {
        id: departamento,
        padreId: null,
        nombre: nombre("Depto"),
      }),
    );
    const otroDepartamento = nuevoId();
    valorDe(
      await c.casos.crearNodoDeClasificacion(duena.gerente, {
        id: otroDepartamento,
        padreId: null,
        nombre: nombre("Otro"),
      }),
    );
    const nodo = nuevoId();
    valorDe(
      await c.casos.crearNodoDeClasificacion(duena.gerente, {
        id: nodo,
        padreId: departamento,
        nombre: nombre("Categoria"),
      }),
    );
    valorDe(
      await c.casos.clasificarProducto(duena.gerente, {
        id: nuevoId(),
        productoId: producto,
        nodoId: nodo,
      }),
    );
    const ficha = nuevoId();
    valorDe(
      await c.casos.crearFichaDeOpcion(duena.gerente, {
        id: ficha,
        grupo: nombreDelGrupo,
        nombre: nombreDeLaOpcion,
        descripcion: "Texto de la ficha.",
      }),
    );
    const version = await c.filas<{ version: number }>(
      "select version_de_opciones as version from producto where id = $1",
      [producto],
    );
    valorDe(
      await c.casos.vincularFichaDeOpcion(duena.gerente, {
        productoId: producto,
        opcionId: opcion,
        fichaId: ficha,
        versionDeOpcionesEsperada: version[0]?.version ?? 1,
      }),
    );
    const combo = nuevoId();
    valorDe(
      await c.casos.crearConjunto(duena.administrador, {
        id: combo,
        precioId: nuevoId(),
        versionId: nuevoId(),
        nombre: nombre("Combo"),
        precio: "5000",
        componentes: [{ tipo: "FIJO", cantidad: 1, productoId: producto }],
      }),
    );
    valorDe(
      await c.casos.cambiarSaleEnLaCarta(duena.gerente, {
        productoId: combo,
        sucursalId: duena.sucursal,
        sale: true,
        seccionId: seccion,
      }),
    );
    const cuenta = await cuentaDeImagenDeBase(c.dueno, e, duena.personaDelGerente, "cuenta-duena");

    // Un segundo plato oculto en la sucursal, para que la lista de ocultos tenga algo de la dueña.
    const oculto = await productoDeBase(c.dueno, e, { nombre: nombre("Oculto") });
    await precioDeBase(c.dueno, { empresa: e, producto: oculto, precio: "500", desde: AHORA });
    valorDe(
      await c.casos.ocultarProducto(duena.gerente, {
        productoId: oculto,
        alcance: { tipo: "SUCURSAL", sucursalId: duena.sucursal },
        oculto: true,
      }),
    );

    const carta = await cartaDeBase(c.dueno, e, duena.sucursal, { nombre: nombre("Carta") });
    const fuera = await productoDeBase(c.dueno, e, { nombre: nombre("Fuera") });
    await c.dueno.query(
      `insert into disponibilidad_de_producto (empresa_id, producto_id, sucursal_id, oculto, fuera_de_vidriera, actualizado_en)
       values ($1, $2, $3, false, true, $4)`,
      [e, fuera, duena.sucursal, AHORA],
    );

    datos = {
      producto,
      insumo,
      familia,
      nodo,
      combo,
      sucursal: duena.sucursal,
      marcas: new Set([
        ...nombres,
        precio,
        seccion,
        producto,
        grupo,
        opcion,
        insumo,
        presentacion,
        familia,
        departamento,
        nodo,
        ficha,
        combo,
        oculto,
        otroDepartamento,
        carta.id,
        carta.codigo,
        fuera,
        "cuenta-duena",
        cuenta,
      ]),
    };
  });
  afterAll(async () => {
    await c?.cerrar();
  });

  const nombresDeConsultas = Object.keys(DECLARACIONES_DE_CONSULTAS_DE_CATALOGO) as Nombre[];

  it.each(nombresDeConsultas)("%s", async (consulta) => {
    const caso = CONSULTAS[consulta];
    const deLaDuena = textosDe(await caso.pedir(c, duena.gerente, datos));
    const vistas = [...deLaDuena].filter((t) => datos.marcas.has(t));
    if (caso.laDuenaLoVe) expect(vistas, "la dueña tiene que verlo").not.toEqual([]);

    // La otra empresa pide lo mismo, con los identificadores de la dueña (también su sucursal).
    const deLaOtra = textosDe(await caso.pedir(c, otra.gerente, datos));
    expect([...deLaOtra].filter((t) => datos.marcas.has(t))).toEqual([]);
  });

  it("los sí/no de la otra empresa no se encienden con lo de la dueña", async () => {
    expect(valorDe(await c.consultas.hayProductos(duena.gerente))).toBe(true);
    expect(valorDe(await c.consultas.hayProductos(otra.gerente))).toBe(false);
    expect(valorDe(await c.consultas.hayProductosSinPrecio(otra.gerente))).toBe(false);
  });
});
