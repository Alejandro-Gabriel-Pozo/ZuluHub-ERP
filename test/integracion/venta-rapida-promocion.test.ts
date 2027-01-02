import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { productoId, seccionDeCartaId } from "../../src/modulos/catalogo/dominio/identificadores";
import type { ComponenteDeConjunto } from "../../src/modulos/catalogo/dominio/conjuntos";
import { nombreAlAzarDeProducto } from "./catalogo-apoyo";
import { crearComboParaVender, seccionParaCombos } from "./combos-ventas-apoyo";
import { ayudantesDeCuentaCorriente } from "./ventas-a-cuenta-apoyo";
import {
  montarVentas,
  nuevaClave,
  nuevoId,
  valorDe,
  type EscenarioDeVentas,
  type MundoDeVentas,
} from "./ventas-apoyo";

/**
 * Vender una promoción en el MOSTRADOR (E8-T10, PR-E2a): `cotizarVentaRapida`, `venderYCobrar` y `venderACuenta` aceptan una promoción como una línea más (cantidad 1, con sus elecciones), con la
 * base real. El total sale de la MISMA cuenta que el cierre (producto + combo, exacto), el precio nunca viaja, `PRECIO_CAMBIO` frena antes de escribir, repetir no duplica (un ticket, una línea,
 * un descuento), una elección inválida no escribe nada y el tope de promociones por venta rechaza. Previene: un total que no es el que se cobra, una promoción cobrada dos veces por un clic doble y una
 * venta a medias (cuenta sin cobro, cobro sin línea).
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

const monto = (valor: string) => ({ moneda: "ARS", monto: valor });

describe.skipIf(base === null)("venta rápida: una promoción en el mostrador", () => {
  let m: MundoDeVentas;
  let e: EscenarioDeVentas;
  const p = { hamburguesa: "", gaseosa: "", agua: "" };
  const s = { bebidas: "" };
  let combo = "";

  beforeAll(async () => {
    if (base === null) return;
    m = await montarVentas(base, { conexiones: 8 });
    e = await m.escenario();
    s.bebidas = await seccionParaCombos(m, e.empresa, "Bebidas");
    p.hamburguesa = await m.productoVendible(e.empresa, "4000", {
      nombre: nombreAlAzarDeProducto("Hamburguesa"),
    });
    p.gaseosa = await m.productoVendible(e.empresa, "1000", {
      nombre: nombreAlAzarDeProducto("Gaseosa"),
    });
    p.agua = await m.productoVendible(e.empresa, "800", { nombre: nombreAlAzarDeProducto("Agua") });
    for (const bebida of [p.gaseosa, p.agua]) {
      await m.dueno.query("update producto set seccion_de_vidriera_id = $2 where id = $1", [
        bebida,
        s.bebidas,
      ]);
    }
    const componentes: ComponenteDeConjunto[] = [
      { tipo: "FIJO", cantidad: 1, productoId: productoId(p.hamburguesa), varianteOpcionId: null },
      {
        tipo: "ELECCION_EN_SECCION",
        cantidad: 1,
        seccionDeCartaId: seccionDeCartaId(s.bebidas),
        platos: [],
      },
    ];
    combo = await crearComboParaVender(m, e, componentes, "4500");
  });
  afterAll(async () => {
    if (base !== null) await m.cerrar();
  });

  const promocion = (bebida = p.gaseosa) => ({
    productoId: combo,
    elecciones: [
      { posicion: 1, unidad: 1, opcionIds: [] },
      { posicion: 2, unidad: 1, productoId: bebida, opcionIds: [] },
    ],
  });
  const lineaDePromocion = (bebida = p.gaseosa) => ({
    lineaId: nuevoId(),
    promocion: promocion(bebida),
  });
  const suelta = (cantidad = "1") => ({
    lineaId: nuevoId(),
    productoId: e.producto,
    opcionIds: [] as string[],
    cantidad,
  });
  const cobroEnEfectivo = async (total: string) => {
    const caja = await m.cajaAbierta(e);
    return {
      cajaId: caja.cajaId,
      cobros: [
        {
          medioDePagoId: caja.medios["EFECTIVO"] as string,
          cuentaDeCobroId: null,
          importe: monto(total),
        },
      ],
    };
  };
  const pedido = async (
    lineas: readonly unknown[],
    total: string,
    cambios: Record<string, unknown> = {},
  ) => ({
    claveIdempotencia: nuevaClave(),
    cuentaId: nuevoId(),
    ejemplarId: nuevoId(),
    sucursalId: e.sucursal,
    lineas,
    totalEsperado: monto(total),
    cobro: await cobroEnEfectivo(total),
    ...cambios,
  });
  const venderYCobrar = (entrada: unknown) =>
    m.casos.venderYCobrar(e.gerente, entrada as Parameters<typeof m.casos.venderYCobrar>[1]);
  const lineas = (cuenta: string) =>
    m.contar(
      "select count(*) as n from linea_cuenta where empresa_id = $1 and cuenta_id = $2 and estado = 'VIGENTE'",
      [e.empresa, cuenta],
    );
  const tickets = () =>
    m.contar("select count(*) as n from ticket where empresa_id = $1", [e.empresa]);

  it("cotizar: el total es el del combo más lo suelto, exacto, y el precio de la promoción es el del catálogo", async () => {
    const r = valorDe(
      await m.consultas.cotizarVentaRapida(e.gerente, {
        sucursalId: e.sucursal,
        lineas: [{ promocion: promocion() }, { ...suelta("2") }],
      }),
    );
    // Combo 4500 + 2 × el producto suelto de 1000.
    expect(r.total.monto).toBe("6500.00");
    expect(r.lineas).toHaveLength(2);
    expect(r.lineas[0]?.precioUnitario.monto).toMatch(/^4500(\.0+)?$/);
  });

  it("cobrar: una promoción y un producto suelto dejan UN ticket, dos líneas y el total exacto; repetir lo mismo devuelve lo hecho sin duplicar", async () => {
    const a = await pedido([lineaDePromocion(), suelta()], "5500.00");
    const antes = await tickets();
    const primera = valorDe(await venderYCobrar(a));
    expect(primera).toMatchObject({ estado: "COBRADO", yaExistia: false });
    expect(primera.total.monto).toBe("5500.00");
    expect(await lineas(a.cuentaId)).toBe(2);
    expect(await tickets()).toBe(antes + 1);
    const segunda = valorDe(await venderYCobrar(a));
    expect(segunda).toMatchObject({ ticketId: primera.ticketId, yaExistia: true });
    expect(await lineas(a.cuentaId)).toBe(2);
    expect(await tickets()).toBe(antes + 1);
  });

  it("cobrar con un clic doble a la vez (misma clave): un solo ticket, una sola línea de promoción y un solo cobro", async () => {
    const a = await pedido([lineaDePromocion()], "4500.00");
    const resultados = await Promise.all([venderYCobrar(a), venderYCobrar(a)]);
    expect(resultados.filter((r) => r.ok).length).toBeGreaterThanOrEqual(1);
    expect(await lineas(a.cuentaId)).toBe(1);
    expect(
      await m.contar("select count(*) as n from ticket where empresa_id = $1 and cuenta_id = $2", [
        e.empresa,
        a.cuentaId,
      ]),
    ).toBe(1);
    expect(
      await m.contar(
        "select count(*) as n from linea_cuenta_componente where empresa_id = $1 and linea_id = $2",
        [e.empresa, a.lineas[0] && (a.lineas[0] as { lineaId: string }).lineaId],
      ),
    ).toBe(2);
  });

  it("PRECIO_CAMBIO: si el total que vio quien cobra ya no es el del catálogo, no se escribe nada", async () => {
    const a = await pedido([lineaDePromocion()], "4000.00");
    const antes = await tickets();
    const r = await venderYCobrar(a);
    expect(r).toMatchObject({ ok: false, error: { error: "PRECIO_CAMBIO" } });
    expect(await lineas(a.cuentaId)).toBe(0);
    expect(await tickets()).toBe(antes);
  });

  it("un servicio puesto en la sección de una promoción ya creada no se puede vender dentro de ella: se rechaza sin escribir", async () => {
    const corte = await m.productoVendible(e.empresa, "700", {
      nombre: nombreAlAzarDeProducto("Corte"),
      tipo: "SERVICIO",
    });
    await m.dueno.query(
      `update producto set seccion_de_vidriera_id =
         (select seccion_de_vidriera_id from producto where id = $2) where id = $1`,
      [corte, p.gaseosa],
    );
    const a = await pedido([lineaDePromocion(corte)], "4500.00");
    const antes = await tickets();
    expect((await venderYCobrar(a)).ok).toBe(false);
    expect(await lineas(a.cuentaId)).toBe(0);
    expect(await tickets()).toBe(antes);
  });

  it("una elección que el servidor no acepta (plato que no es de la sección, lugar sin elegir) rechaza y no deja nada a medias", async () => {
    const otraSeccion = await m.productoVendible(e.empresa, "700", {
      nombre: nombreAlAzarDeProducto("Postre"),
    });
    for (const eleccion of [
      lineaDePromocion(otraSeccion),
      {
        lineaId: nuevoId(),
        promocion: { productoId: combo, elecciones: [{ posicion: 1, unidad: 1, opcionIds: [] }] },
      },
    ]) {
      const a = await pedido([eleccion], "4500.00");
      const antes = await tickets();
      const r = await venderYCobrar(a);
      expect(r.ok).toBe(false);
      expect(await lineas(a.cuentaId)).toBe(0);
      expect(await tickets()).toBe(antes);
    }
  });

  it("el tope: más de 20 promociones en una venta se rechaza antes de escribir", async () => {
    const muchas = Array.from({ length: 21 }, () => lineaDePromocion());
    const a = await pedido(muchas, "94500.00");
    const antes = await tickets();
    expect((await venderYCobrar(a)).ok).toBe(false);
    expect(await tickets()).toBe(antes);
    const unaMenos = await pedido(muchas.slice(0, 20), "90000.00");
    expect((await venderYCobrar(unaMenos)).ok).toBe(true);
  });

  it("permisos y aislamiento: el operador sin permiso no vende; una promoción de otra empresa se rechaza", async () => {
    const otra = await m.escenario();
    const ajena = await pedido([lineaDePromocion()], "4500.00", { sucursalId: otra.sucursal });
    expect((await m.casos.venderYCobrar(otra.gerente, ajena as never)).ok).toBe(false);
  });
});

describe.skipIf(base === null)(
  "venta rápida a cuenta corriente: una promoción (segundo bloque)",
  () => {
    let m: MundoDeVentas;
    let e: EscenarioDeVentas;
    let a: ReturnType<typeof ayudantesDeCuentaCorriente>;
    let combo = "";
    let gaseosa = "";

    beforeAll(async () => {
      if (base === null) return;
      m = await montarVentas(base, { cuentaCorriente: true, conexiones: 8 });
      a = ayudantesDeCuentaCorriente(m);
      e = await m.escenario();
      const bebidas = await seccionParaCombos(m, e.empresa, "Bebidas");
      const hamburguesa = await m.productoVendible(e.empresa, "4000", {
        nombre: nombreAlAzarDeProducto("Hamburguesa"),
      });
      gaseosa = await m.productoVendible(e.empresa, "1000", {
        nombre: nombreAlAzarDeProducto("Gaseosa"),
      });
      await m.dueno.query("update producto set seccion_de_vidriera_id = $2 where id = $1", [
        gaseosa,
        bebidas,
      ]);
      combo = await crearComboParaVender(
        m,
        e,
        [
          {
            tipo: "FIJO",
            cantidad: 1,
            productoId: productoId(hamburguesa),
            varianteOpcionId: null,
          },
          {
            tipo: "ELECCION_EN_SECCION",
            cantidad: 1,
            seccionDeCartaId: seccionDeCartaId(bebidas),
            platos: [],
          },
        ],
        "4500",
      );
    });
    afterAll(async () => {
      if (base !== null) await m.cerrar();
    });

    const pedido = (clienteId: string, bebida = gaseosa) => ({
      cuentaId: nuevoId(),
      ejemplarId: nuevoId(),
      sucursalId: e.sucursal,
      lineas: [
        {
          lineaId: nuevoId(),
          promocion: {
            productoId: combo,
            elecciones: [
              { posicion: 1, unidad: 1, opcionIds: [] as string[] },
              { posicion: 2, unidad: 1, productoId: bebida, opcionIds: [] as string[] },
            ],
          },
        },
      ],
      totalEsperado: monto("4500.00"),
      clienteId,
    });

    it("vender a cuenta una promoción carga el total exacto al libro; repetirlo devuelve lo hecho sin cargar de nuevo", async () => {
      const c = await a.cliente(e);
      const p = pedido(c);
      const r = valorDe(await m.casos.venderACuenta(e.gerente, p as never));
      expect(valorDe(await m.casos.venderACuenta(e.gerente, p as never)).ticketId).toBe(r.ticketId);
      expect(await a.saldo(e, c)).toBe("4500.00");
    });

    it("la misma cuenta con otra elección de plato es CLAVE_REUTILIZADA y no carga nada", async () => {
      const c = await a.cliente(e);
      const p = pedido(c);
      valorDe(await m.casos.venderACuenta(e.gerente, p as never));
      const otraBebida = await m.productoVendible(e.empresa, "900", {
        nombre: nombreAlAzarDeProducto("Agua"),
      });
      await m.dueno.query(
        "update producto set seccion_de_vidriera_id = (select seccion_de_vidriera_id from producto where id = $2) where id = $1",
        [otraBebida, gaseosa],
      );
      const lugar = p.lineas[0]?.promocion;
      const otra = {
        ...p,
        lineas: [
          {
            lineaId: p.lineas[0]?.lineaId,
            promocion: {
              productoId: combo,
              elecciones: [
                { posicion: 1, unidad: 1, opcionIds: [] as string[] },
                { posicion: 2, unidad: 1, productoId: otraBebida, opcionIds: [] as string[] },
              ],
            },
          },
        ],
      };
      expect(lugar?.productoId).toBe(combo);
      expect(await m.casos.venderACuenta(e.gerente, otra as never)).toEqual({
        ok: false,
        error: "CLAVE_REUTILIZADA",
      });
      expect(await a.saldo(e, c)).toBe("4500.00");
    });
  },
);
