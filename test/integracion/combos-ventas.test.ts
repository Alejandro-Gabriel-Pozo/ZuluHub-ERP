import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import type { ComponenteDeConjunto } from "../../src/modulos/catalogo/dominio/conjuntos";
import {
  opcionId,
  productoId,
  seccionDeCartaId,
} from "../../src/modulos/catalogo/dominio/identificadores";
import { ok } from "../../src/primitivas/resultado/resultado";
import { nombreAlAzarDeProducto, productoDeBase } from "./catalogo-apoyo";
import {
  montarVentas,
  nuevoId,
  valorDe,
  type EscenarioDeVentas,
  type MundoDeVentas,
} from "./ventas-apoyo";

/**
 * Vender un combo (promoción) con la base real (E8 §3.4, 0181): la línea sale al precio del combo, con cantidad 1 y la alícuota de sus unidades, y sella la
 * versión, cada unidad (producto, medida, precio de lista, alícuota) y sus opciones (las predefinidas por la promoción y las del cliente). Un reintento no duplica
 * (mismo `lineaId`), dos ventas a la vez no se pisan, lo vendido no cambia si después cambian el precio o el contenido, y lo que la promoción no admite no escribe
 * nada. Previene: un combo cobrado dos veces por un clic doble, una gaseosa que la promoción no incluye, un recargo dentro del combo y una línea a medias.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

const AHORA = "2026-01-01T00:00:00Z";
const monto = (valor: string) => ({ moneda: "ARS", monto: valor });

describe.skipIf(base === null)("combos: vender una promoción", () => {
  let m: MundoDeVentas;
  let e: EscenarioDeVentas;
  const p = { hamburguesa: "", gaseosa: "", jugo: "", agua: "", cafe: "" };
  const o = { naranja: "", hielo: "", chico: "", mediano: "" };
  const s = { bebidas: "", cafes: "" };

  const seccion = async (empresa: string, nombre: string): Promise<string> => {
    const id = nuevoId();
    await m.dueno.query(
      "insert into seccion_de_carta (id, empresa_id, nombre, nombre_clave, orden) values ($1, $2, $3, $4, 0)",
      [id, empresa, nombre, nombre.toLowerCase()],
    );
    return id;
  };
  const enSeccion = (producto: string, seccionId: string) =>
    m.dueno.query("update producto set seccion_de_carta_id = $2 where id = $1", [
      producto,
      seccionId,
    ]);

  /**
   * El combo con el repositorio real del catálogo, en una transacción con el contexto firmado del administrador (la base exige que la versión la cree la persona
   * del contexto), y su precio de la empresa. Es lo que deja `crearConjunto` (probado en `combos-casos-de-uso.test.ts`), sin pasar por la perilla del plan.
   */
  const crearCombo = async (
    esc: EscenarioDeVentas,
    componentes: readonly ComponenteDeConjunto[],
    precio = "5000",
  ): Promise<string> => {
    const id = nuevoId();
    const nombre = nombreAlAzarDeProducto("Promo");
    valorDe(
      await m.entorno.ejecutar({ contexto: esc.administrador }, async (tx) => {
        await tx.conjuntos.insertarCombo(esc.administrador.empresaId, {
          id: productoId(id),
          nombre,
          nombreClave: nombre.normalize("NFC").toLowerCase(),
          creadoPor: esc.administrador.personaId,
        });
        await tx.conjuntos.insertarVersion(esc.administrador.empresaId, {
          id: nuevoId(),
          productoId: productoId(id),
          numero: 1,
          componentes,
          creadaPor: esc.administrador.personaId,
          creadaEn: esc.administrador.ahora,
        });
        return ok(null);
      }),
    );
    await m.precio({ empresa: esc.empresa, producto: id, precio, desde: AHORA });
    return id;
  };
  /** Una versión nueva del combo (lo que deja `guardarConjunto`). */
  const nuevaVersion = async (
    combo: string,
    numero: number,
    componentes: readonly ComponenteDeConjunto[],
  ) =>
    valorDe(
      await m.entorno.ejecutar({ contexto: e.administrador }, async (tx) => {
        await tx.conjuntos.insertarVersion(e.administrador.empresaId, {
          id: nuevoId(),
          productoId: productoId(combo),
          numero,
          componentes,
          creadaPor: e.administrador.personaId,
          creadaEn: e.administrador.ahora,
        });
        return ok(null);
      }),
    );

  /** Hamburguesa fija + 2 bebidas de la lista: gaseosa, o jugo con «Naranja» predefinida. */
  const comboClasico = (): ComponenteDeConjunto[] => [
    { tipo: "FIJO", cantidad: 1, productoId: productoId(p.hamburguesa), varianteOpcionId: null },
    {
      tipo: "ELECCION_EN_SECCION",
      cantidad: 2,
      seccionDeCartaId: seccionDeCartaId(s.bebidas),
      platos: [
        { productoId: productoId(p.gaseosa), varianteOpcionId: null, opcionIds: [] },
        {
          productoId: productoId(p.jugo),
          varianteOpcionId: null,
          opcionIds: [opcionId(o.naranja)],
        },
      ],
    },
  ];
  /** Hamburguesa fija + una bebida cualquiera de la sección (sin lista). */
  const comboAbierto = (): ComponenteDeConjunto[] => [
    { tipo: "FIJO", cantidad: 1, productoId: productoId(p.hamburguesa), varianteOpcionId: null },
    {
      tipo: "ELECCION_EN_SECCION",
      cantidad: 1,
      seccionDeCartaId: seccionDeCartaId(s.bebidas),
      platos: [],
    },
  ];
  /** Un café de la lista con la medida «Mediano» fijada. */
  const comboCafe = (): ComponenteDeConjunto[] => [
    {
      tipo: "ELECCION_EN_SECCION",
      cantidad: 1,
      seccionDeCartaId: seccionDeCartaId(s.cafes),
      platos: [
        { productoId: productoId(p.cafe), varianteOpcionId: opcionId(o.mediano), opcionIds: [] },
      ],
    },
  ];
  const eleccionesClasicas = () => [
    { posicion: 1, unidad: 1, opcionIds: [] },
    { posicion: 2, unidad: 1, productoId: p.gaseosa, opcionIds: [] },
    { posicion: 2, unidad: 2, productoId: p.jugo, opcionIds: [] },
  ];

  const abrirCuenta = async (contexto: ContextoOperativo = e.gerente, sucursal = e.sucursal) => {
    const cuenta = nuevoId();
    valorDe(await m.casos.abrirCuenta(contexto, { cuentaId: cuenta, sucursalId: sucursal }));
    return cuenta;
  };
  const lineasDe = (cuenta: string) =>
    m.contar("select count(*) as n from linea_cuenta where cuenta_id = $1", [cuenta]);
  const unidadesDe = (linea: string) =>
    m.filas<{
      posicion: number;
      unidad: number;
      producto_id: string;
      variante_opcion_id: string | null;
      precio_de_lista: string;
      alicuota: string;
      opciones: number;
    }>(
      `select posicion, unidad, producto_id, variante_opcion_id, precio_de_lista::text as precio_de_lista, alicuota, opciones
         from linea_cuenta_componente where linea_id = $1 order by posicion, unidad`,
      [linea],
    );
  const versionDeLaLinea = async (linea: string) =>
    (
      await m.filas<{ numero: number }>(
        `select v.numero from linea_cuenta_conjunto l join version_de_conjunto v on v.id = l.version_id where l.linea_id = $1`,
        [linea],
      )
    )[0]?.numero;

  beforeAll(async () => {
    if (base === null) return;
    m = await montarVentas(base, { conexiones: 8 });
    e = await m.escenario();
    s.bebidas = await seccion(e.empresa, "Bebidas");
    s.cafes = await seccion(e.empresa, "Cafes");
    p.hamburguesa = await m.productoVendible(e.empresa, "4000", {
      nombre: nombreAlAzarDeProducto("Hamburguesa"),
    });
    p.gaseosa = await m.productoVendible(e.empresa, "1000", {
      nombre: nombreAlAzarDeProducto("Gaseosa"),
    });
    p.jugo = await m.productoVendible(e.empresa, "1500", {
      nombre: nombreAlAzarDeProducto("Jugo"),
    });
    p.agua = await m.productoVendible(e.empresa, "900", {
      nombre: nombreAlAzarDeProducto("Agua"),
      alicuota: "10.5",
    });
    for (const x of [p.gaseosa, p.jugo, p.agua]) await enSeccion(x, s.bebidas);
    const sabor = await m.grupoDeBase(e.empresa, p.jugo, {
      clase: "INCLUIDA",
      esObligatorio: true,
    });
    o.naranja = (
      await m.opcionDeBase(e.empresa, p.jugo, sabor, { nombre: "Naranja", orden: 1 })
    ).opcion;
    await m.opcionDeBase(e.empresa, p.jugo, sabor, { nombre: "Durazno", orden: 2 });
    const extras = await m.grupoDeBase(e.empresa, p.gaseosa, { clase: "ADICIONAL" });
    o.hielo = (
      await m.opcionDeBase(e.empresa, p.gaseosa, extras, { nombre: "Hielo", recargo: "200" })
    ).opcion;
    // El café tiene precio solo por medida (no por producto).
    p.cafe = await productoDeBase(m.dueno, e.empresa, { nombre: nombreAlAzarDeProducto("Cafe") });
    await enSeccion(p.cafe, s.cafes);
    const medida = await m.grupoDeBase(e.empresa, p.cafe, { clase: "VARIANTE", esTamano: true });
    o.chico = (
      await m.opcionDeBase(e.empresa, p.cafe, medida, { nombre: "Chico", orden: 1 })
    ).opcion;
    o.mediano = (
      await m.opcionDeBase(e.empresa, p.cafe, medida, { nombre: "Mediano", orden: 2 })
    ).opcion;
    for (const [opcion, precio] of [
      [o.chico, "2500"],
      [o.mediano, "3300"],
    ] as const) {
      await m.precio({ empresa: e.empresa, producto: p.cafe, opcion, precio, desde: AHORA });
    }
  });
  afterAll(async () => {
    if (base !== null) await m.cerrar();
  });

  it("vender un combo deja UNA línea al precio del combo, con su alícuota, los sellos de cada unidad (con la opción predefinida) y la auditoría", async () => {
    const combo = await crearCombo(e, comboClasico());
    const cuenta = await abrirCuenta();
    const linea = nuevoId();
    const r = await m.casos.agregarLineaDeConjunto(e.gerente, {
      cuentaId: cuenta,
      lineaId: linea,
      productoId: combo,
      elecciones: eleccionesClasicas(),
    });
    expect(r).toEqual({
      ok: true,
      valor: {
        posicion: 1,
        precioUnitario: monto("5000.000000"),
        totalProvisorio: monto("5000.00"),
        yaExistia: false,
      },
    });
    const [fila] = await m.filas<{
      producto_id: string;
      uno: boolean;
      alicuota: string;
      precio_unitario: string;
      origen_del_precio: string;
    }>(
      `select producto_id, cantidad = 1 as uno, alicuota, precio_unitario::text as precio_unitario, origen_del_precio
         from linea_cuenta where id = $1`,
      [linea],
    );
    expect(fila).toEqual({
      producto_id: combo,
      uno: true,
      alicuota: "21",
      precio_unitario: "5000.000000",
      origen_del_precio: "EMPRESA",
    });
    expect(await versionDeLaLinea(linea)).toBe(1);
    expect(await unidadesDe(linea)).toEqual([
      {
        posicion: 1,
        unidad: 1,
        producto_id: p.hamburguesa,
        variante_opcion_id: null,
        precio_de_lista: "4000.000000",
        alicuota: "21",
        opciones: 0,
      },
      {
        posicion: 2,
        unidad: 1,
        producto_id: p.gaseosa,
        variante_opcion_id: null,
        precio_de_lista: "1000.000000",
        alicuota: "21",
        opciones: 0,
      },
      {
        posicion: 2,
        unidad: 2,
        producto_id: p.jugo,
        variante_opcion_id: null,
        precio_de_lista: "1500.000000",
        alicuota: "21",
        opciones: 1,
      },
    ]);
    const opciones = await m.filas<{ opcion_id: string; clase: string }>(
      "select opcion_id, clase from componente_de_linea_opcion where linea_id = $1",
      [linea],
    );
    expect(opciones).toEqual([{ opcion_id: o.naranja, clase: "INCLUIDA" }]);
    const auditadas = (await m.auditoria(e.empresa, "LINEA_AGREGADA")).filter(
      (a) => a.entidad_id === linea,
    );
    expect(auditadas).toHaveLength(1);
    expect(auditadas[0]?.despues).toMatchObject({
      productoId: combo,
      cantidad: "1",
      componentes: [
        { posicion: 1, unidad: 1, productoId: p.hamburguesa },
        { posicion: 2, unidad: 1, productoId: p.gaseosa },
        { posicion: 2, unidad: 2, productoId: p.jugo },
      ],
    });
  });

  it("repetir agregarLineaDeConjunto con el mismo id deja una línea y devuelve yaExistia; con otras elecciones, LINEA_ID_EN_USO", async () => {
    const combo = await crearCombo(e, comboClasico());
    const cuenta = await abrirCuenta();
    const pedido = {
      cuentaId: cuenta,
      lineaId: nuevoId(),
      productoId: combo,
      elecciones: eleccionesClasicas(),
    };
    valorDe(await m.casos.agregarLineaDeConjunto(e.gerente, pedido));
    // Las elecciones en otro orden son el mismo pedido.
    expect(
      await m.casos.agregarLineaDeConjunto(e.gerente, {
        ...pedido,
        elecciones: [...pedido.elecciones].reverse(),
      }),
    ).toEqual({
      ok: true,
      valor: {
        posicion: 1,
        precioUnitario: monto("5000.000000"),
        totalProvisorio: monto("5000.00"),
        yaExistia: true,
      },
    });
    // Pausado después de vender, el reintento sigue siendo lo hecho (se lee lo sellado, no el combo de ahora).
    await m.dueno.query("update producto set activo = false where id = $1", [combo]);
    expect(await m.casos.agregarLineaDeConjunto(e.gerente, pedido)).toMatchObject({
      ok: true,
      valor: { yaExistia: true },
    });
    expect(
      await m.casos.agregarLineaDeConjunto(e.gerente, {
        ...pedido,
        elecciones: [
          { posicion: 1, unidad: 1, opcionIds: [] },
          { posicion: 2, unidad: 1, productoId: p.gaseosa, opcionIds: [] },
          { posicion: 2, unidad: 2, productoId: p.gaseosa, opcionIds: [] },
        ],
      }),
    ).toEqual({ ok: false, error: "LINEA_ID_EN_USO" });
    expect(await lineasDe(cuenta)).toBe(1);
    expect(
      (await m.auditoria(e.empresa, "LINEA_AGREGADA")).filter(
        (a) => a.entidad_id === pedido.lineaId,
      ),
    ).toHaveLength(1);
  });

  it("el mismo combo dos veces a la vez con el mismo id (clic doble) deja UNA línea; dos combos distintos a la vez en la misma cuenta, dos líneas", async () => {
    const combo = await crearCombo(e, comboClasico());
    const cuenta = await abrirCuenta();
    const pedido = {
      cuentaId: cuenta,
      lineaId: nuevoId(),
      productoId: combo,
      elecciones: eleccionesClasicas(),
    };
    const dobles = await Promise.all([
      m.casos.agregarLineaDeConjunto(e.gerente, pedido),
      m.casos.agregarLineaDeConjunto(e.gerente, pedido),
    ]);
    expect(dobles.filter((r) => r.ok && !r.valor.yaExistia)).toHaveLength(1);
    for (const r of dobles) {
      if (!r.ok) expect(r.error).toBe("LINEA_ID_EN_USO");
    }
    expect(await lineasDe(cuenta)).toBe(1);
    const otra = await abrirCuenta();
    const dos = await Promise.all(
      [nuevoId(), nuevoId()].map((lineaId) =>
        m.casos.agregarLineaDeConjunto(e.gerente, { ...pedido, cuentaId: otra, lineaId }),
      ),
    );
    expect(dos.map((r) => (r.ok ? r.valor.posicion : 0)).sort()).toEqual([1, 2]);
    expect(await lineasDe(otra)).toBe(2);
    const [total] = await m.filas<{ total: string }>(
      "select total_provisorio::text as total from cuenta_consumo where id = $1",
      [otra],
    );
    expect(total?.total).toBe("10000.00");
  });

  it.each([
    [
      "falta elegir una bebida",
      () => eleccionesClasicas().slice(0, 2),
      { error: "ELECCION_INCOMPLETA", posicion: 2, unidad: 2 },
    ],
    [
      "una bebida que la promoción no incluye",
      () => [
        { posicion: 1, unidad: 1, opcionIds: [] },
        { posicion: 2, unidad: 1, productoId: p.agua, opcionIds: [] },
        { posicion: 2, unidad: 2, productoId: p.gaseosa, opcionIds: [] },
      ],
      { error: "ELECCION_INVALIDA", posicion: 2, unidad: 1 },
    ],
    [
      "un recargo dentro del combo",
      () => [
        { posicion: 1, unidad: 1, opcionIds: [] },
        { posicion: 2, unidad: 1, productoId: p.gaseosa, opcionIds: [o.hielo] },
        { posicion: 2, unidad: 2, productoId: p.gaseosa, opcionIds: [] },
      ],
      { error: "ADICIONAL_EN_CONJUNTO_NO_ADMITIDO", posicion: 2, unidad: 1 },
    ],
    [
      "un producto en el lugar fijo",
      () => [
        { posicion: 1, unidad: 1, productoId: p.gaseosa, opcionIds: [] },
        { posicion: 2, unidad: 1, productoId: p.gaseosa, opcionIds: [] },
        { posicion: 2, unidad: 2, productoId: p.gaseosa, opcionIds: [] },
      ],
      { error: "ELECCION_INVALIDA", posicion: 1, unidad: 1 },
    ],
  ])("%s: se rechaza y no escribe nada", async (_, elecciones, error) => {
    const combo = await crearCombo(e, comboClasico());
    const cuenta = await abrirCuenta();
    const r = await m.casos.agregarLineaDeConjunto(e.gerente, {
      cuentaId: cuenta,
      lineaId: nuevoId(),
      productoId: combo,
      elecciones: elecciones(),
    });
    expect(r).toEqual({ ok: false, error });
    expect(await lineasDe(cuenta)).toBe(0);
  });

  it("dos alícuotas distintas en un combo (restricción B), opciones incompletas y un combo pausado: se rechazan sin escribir", async () => {
    const combo = await crearCombo(e, comboAbierto());
    const cuenta = await abrirCuenta();
    const vender = (productoIdDeBebida: string, opcionIds: string[] = []) =>
      m.casos.agregarLineaDeConjunto(e.gerente, {
        cuentaId: cuenta,
        lineaId: nuevoId(),
        productoId: combo,
        elecciones: [
          { posicion: 1, unidad: 1, opcionIds: [] },
          { posicion: 2, unidad: 1, productoId: productoIdDeBebida, opcionIds },
        ],
      });
    expect(await vender(p.agua)).toEqual({ ok: false, error: "CONJUNTO_CON_ALICUOTAS_DISTINTAS" });
    // Sin lista no hay opción predefinida: el sabor del jugo lo elige el cliente.
    expect(await vender(p.jugo)).toMatchObject({
      ok: false,
      error: { error: "COMPONENTE_NO_DISPONIBLE", posicion: 2, unidad: 1 },
    });
    expect(await lineasDe(cuenta)).toBe(0);
    expect(await vender(p.jugo, [o.naranja])).toMatchObject({ ok: true });
    await m.dueno.query("update producto set activo = false where id = $1", [combo]);
    expect(await vender(p.gaseosa)).toEqual({ ok: false, error: "PRODUCTO_INACTIVO" });
    expect(await lineasDe(cuenta)).toBe(1);
  });

  it("un combo no se vende por el camino del producto suelto (PRODUCTO_ES_CONJUNTO), y el de otra empresa no existe", async () => {
    const combo = await crearCombo(e, comboClasico());
    const cuenta = await abrirCuenta();
    expect(
      await m.casos.agregarLinea(e.gerente, {
        cuentaId: cuenta,
        lineaId: nuevoId(),
        productoId: combo,
        opcionIds: [],
        cantidad: "1",
      }),
    ).toEqual({ ok: false, error: "PRODUCTO_ES_CONJUNTO" });
    const otra = await m.escenario();
    const ajena = await abrirCuenta(otra.gerente, otra.sucursal);
    expect(
      await m.casos.agregarLineaDeConjunto(otra.gerente, {
        cuentaId: ajena,
        lineaId: nuevoId(),
        productoId: combo,
        elecciones: eleccionesClasicas(),
      }),
    ).toEqual({ ok: false, error: "PRODUCTO_NO_ENCONTRADO" });
    expect(await lineasDe(cuenta)).toBe(0);
    expect(await lineasDe(ajena)).toBe(0);
  });

  it("la medida la fija la promoción: el café sale «Mediano» con el precio de esa medida; elegir otra medida se rechaza", async () => {
    const combo = await crearCombo(e, comboCafe(), "3000");
    const cuenta = await abrirCuenta();
    const linea = nuevoId();
    const vender = (lineaId: string, opcionIds: string[]) =>
      m.casos.agregarLineaDeConjunto(e.operador, {
        cuentaId: cuenta,
        lineaId,
        productoId: combo,
        elecciones: [{ posicion: 1, unidad: 1, productoId: p.cafe, opcionIds }],
      });
    expect((await vender(nuevoId(), [o.chico])).ok).toBe(false);
    expect(await lineasDe(cuenta)).toBe(0);
    valorDe(await vender(linea, []));
    expect(await unidadesDe(linea)).toEqual([
      {
        posicion: 1,
        unidad: 1,
        producto_id: p.cafe,
        variante_opcion_id: o.mediano,
        precio_de_lista: "3300.000000",
        alicuota: "21",
        opciones: 0,
      },
    ]);
  });

  it("lo vendido queda sellado: un precio y un contenido nuevos rigen para la línea siguiente, la ya cargada conserva los suyos y el ticket suma las dos", async () => {
    const combo = await crearCombo(e, comboClasico());
    const cuenta = await abrirCuenta();
    const primera = nuevoId();
    valorDe(
      await m.casos.agregarLineaDeConjunto(e.gerente, {
        cuentaId: cuenta,
        lineaId: primera,
        productoId: combo,
        elecciones: eleccionesClasicas(),
      }),
    );
    await nuevaVersion(combo, 2, comboAbierto());
    await m.precio({
      empresa: e.empresa,
      producto: combo,
      precio: "4500",
      desde: "2026-01-01T00:00:01Z",
    });
    await m.precio({
      empresa: e.empresa,
      producto: p.gaseosa,
      precio: "1200",
      desde: "2026-01-01T00:00:01Z",
    });
    const segunda = nuevoId();
    valorDe(
      await m.casos.agregarLineaDeConjunto(e.gerente, {
        cuentaId: cuenta,
        lineaId: segunda,
        productoId: combo,
        elecciones: [
          { posicion: 1, unidad: 1, opcionIds: [] },
          { posicion: 2, unidad: 1, productoId: p.gaseosa, opcionIds: [] },
        ],
      }),
    );
    expect(await versionDeLaLinea(primera)).toBe(1);
    expect(await versionDeLaLinea(segunda)).toBe(2);
    expect((await unidadesDe(primera)).map((u) => [u.producto_id, u.precio_de_lista])).toEqual([
      [p.hamburguesa, "4000.000000"],
      [p.gaseosa, "1000.000000"],
      [p.jugo, "1500.000000"],
    ]);
    expect((await unidadesDe(segunda)).map((u) => [u.producto_id, u.precio_de_lista])).toEqual([
      [p.hamburguesa, "4000.000000"],
      [p.gaseosa, "1200.000000"],
    ]);
    const ejemplarId = nuevoId();
    valorDe(await m.casos.cerrarCuenta(e.gerente, { cuentaId: cuenta, ejemplarId }));
    const [ejemplar] = await m.filas<{ total: string }>(
      "select total::text as total from ticket_ejemplar where id = $1",
      [ejemplarId],
    );
    expect(ejemplar?.total).toBe("9500.00");
  });
});
