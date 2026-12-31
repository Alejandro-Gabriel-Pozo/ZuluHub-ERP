import { describe, expect, it } from "vitest";
import {
  armarElPedidoDeDevolucion,
  armarLaFichaDeDevolucion,
  armarLaListaDeDevoluciones,
  existenciaParaMostrar,
  opcionesDeCompraDelProducto,
  productosQueSeOfrecen,
  type ComprasParaDevolverParaLaPantalla,
  type FichaDeDevolucionParaLaPantalla,
  type HojaDeDevolverParaLaPantalla,
  type ListaDeDevolucionesParaLaPantalla,
} from "./modelo-de-devoluciones";
import { textosDeDevoluciones } from "./textos-de-devoluciones";

const textos = textosDeDevoluciones();
const P1 = "10000000-0000-4000-8000-000000000001";
const P2 = "10000000-0000-4000-8000-000000000002";
const DEP = "20000000-0000-4000-8000-000000000001";
const OTRO_DEP = "20000000-0000-4000-8000-000000000002";
const MOTIVO = "30000000-0000-4000-8000-000000000001";
const PROV = "40000000-0000-4000-8000-000000000001";

const hoja: HojaDeDevolverParaLaPantalla = {
  depositos: [
    {
      id: DEP,
      nombre: "Rechazo",
      productos: [
        { productoId: P1, nombre: "Leche entera 1 L", unidadId: "UNIDAD", existencia: "24.0000" },
        { productoId: P2, nombre: "Harina 000", unidadId: "GRAMO", existencia: "3000.0000" },
      ],
    },
    { id: OTRO_DEP, nombre: "Cuarentena", productos: [] },
  ],
  motivos: [{ id: MOTIVO, nombre: "Temperatura" }],
};
const elegido = { proveedorId: PROV, depositoId: DEP, motivoId: MOTIVO };

describe("armarElPedidoDeDevolucion", () => {
  it("toma solo los productos del depósito elegido con una cantidad escrita, en el orden en que se ofrecen", () => {
    expect(armarElPedidoDeDevolucion(hoja, elegido, { [P2]: "100", [P1]: " 4 " })).toEqual({
      proveedorId: PROV,
      depositoId: DEP,
      motivoId: MOTIVO,
      lineas: [
        { productoId: P1, cantidad: "4" },
        { productoId: P2, cantidad: "100" },
      ],
    });
  });

  it("en blanco no se devuelve: sin ninguna cantidad no hay pedido", () => {
    expect(armarElPedidoDeDevolucion(hoja, elegido, {})).toBeNull();
    expect(armarElPedidoDeDevolucion(hoja, elegido, { [P1]: "", [P2]: "  " })).toBeNull();
  });

  it("una cantidad de un producto que no está en ese depósito no entra al pedido", () => {
    expect(
      armarElPedidoDeDevolucion(hoja, { ...elegido, depositoId: OTRO_DEP }, { [P1]: "4" }),
    ).toBeNull();
  });

  it("sin proveedor, con un depósito o un motivo que la hoja no ofrece, no hay pedido (nada se supone)", () => {
    const cantidades = { [P1]: "4" };
    expect(armarElPedidoDeDevolucion(hoja, { ...elegido, proveedorId: "" }, cantidades)).toBeNull();
    expect(armarElPedidoDeDevolucion(hoja, { ...elegido, depositoId: "" }, cantidades)).toBeNull();
    expect(
      armarElPedidoDeDevolucion(hoja, { ...elegido, depositoId: PROV }, cantidades),
    ).toBeNull();
    expect(armarElPedidoDeDevolucion(hoja, { ...elegido, motivoId: "" }, cantidades)).toBeNull();
    expect(armarElPedidoDeDevolucion(hoja, { ...elegido, motivoId: PROV }, cantidades)).toBeNull();
  });

  it("el remito va solo si se escribió algo (número o fecha); el servidor exige que vaya completo", () => {
    const cantidades = { [P1]: "4" };
    expect(armarElPedidoDeDevolucion(hoja, elegido, cantidades)).not.toHaveProperty("remito");
    expect(
      armarElPedidoDeDevolucion(hoja, elegido, cantidades, { numero: "  ", fecha: "" }),
    ).not.toHaveProperty("remito");
    expect(
      armarElPedidoDeDevolucion(hoja, elegido, cantidades, { numero: " R-1 ", fecha: "2026-11-30" })
        ?.remito,
    ).toEqual({ numero: "R-1", fecha: "2026-11-30" });
    expect(
      armarElPedidoDeDevolucion(hoja, elegido, cantidades, { numero: "", fecha: "2026-11-30" })
        ?.remito,
    ).toEqual({ numero: "", fecha: "2026-11-30" });
  });

  it("no replica reglas del servidor: una cantidad mayor que lo que hay igual se manda", () => {
    expect(armarElPedidoDeDevolucion(hoja, elegido, { [P1]: "999999" })?.lineas).toEqual([
      { productoId: P1, cantidad: "999999" },
    ]);
  });
});

describe("armarLaListaDeDevoluciones", () => {
  const lista: ListaDeDevolucionesParaLaPantalla = {
    devoluciones: [
      {
        devolucionId: P1,
        numero: 14,
        proveedor: "Distribuidora Central",
        motivo: "Temperatura",
        fechaNegocio: "2026-11-24",
        estado: "CONFIRMADA",
        notaPendiente: false,
        renglones: 1,
      },
      {
        devolucionId: P2,
        numero: 13,
        proveedor: null,
        motivo: "Vencida",
        fechaNegocio: "2026-11-23",
        estado: "ANULADA",
        notaPendiente: false,
        renglones: 2,
      },
    ],
    siguiente: null,
  };

  it("una fila por devolución con su enlace, el proveedor («—» si no se puede mostrar), el motivo y la fecha; una anulada lo dice", () => {
    const armada = armarLaListaDeDevoluciones(lista, textos);
    expect(armada.vacio).toBeNull();
    expect(armada.filas).toEqual([
      expect.objectContaining({
        id: P1,
        href: `/compras/devoluciones/${P1}`,
        titulo: "Devolución 14 · Distribuidora Central",
        segunda: "Temperatura · 24/11/2026",
      }),
      expect.objectContaining({
        titulo: "Devolución 13 · —",
        segunda: "Anulada · Vencida · 23/11/2026",
        nombreAccesible: "Devolución 13 · —, Anulada · Vencida · 23/11/2026",
      }),
    ]);
  });

  it("sin devoluciones dice «Sin resultados»", () => {
    expect(armarLaListaDeDevoluciones({ devoluciones: [], siguiente: null }, textos).vacio).toBe(
      "Sin resultados",
    );
  });

  it("con cursor ofrece la página siguiente con la dirección de la lista y ese cursor", () => {
    const armada = armarLaListaDeDevoluciones({ ...lista, siguiente: "abc|def" }, textos);
    expect(JSON.stringify(armada.paginaSiguiente)).toContain("despues=abc");
  });
});

describe("armarLaFichaDeDevolucion", () => {
  const ficha: FichaDeDevolucionParaLaPantalla = {
    devolucionId: P1,
    numero: 14,
    proveedor: "Distribuidora Central",
    motivo: "Temperatura",
    fechaNegocio: "2026-11-24",
    estado: "CONFIRMADA",
    notaPendiente: false,
    motivoDeAnulacion: null,
    facturaDeLaNotaId: null,
    remito: null,
    lineas: [{ numero: 1, producto: "Leche entera 1 L", cantidad: "24.0000", unidadId: "UNIDAD" }],
  };

  it("arma el título, el proveedor y la fecha, el motivo y las líneas con su cantidad y unidad", () => {
    const f = armarLaFichaDeDevolucion(ficha, textos);
    expect(f).toMatchObject({
      titulo: "Devolución 14",
      anulada: false,
      proveedorYFecha: "Distribuidora Central · 24/11/2026",
      motivo: { rotulo: "Motivo de la devolución", valor: "Temperatura" },
      motivoDeAnulacion: null,
    });
    expect(f.lineas).toEqual([{ clave: "1", nombre: "Leche entera 1 L", cantidad: "24 Unidad" }]);
  });

  it("«Anular devolución» solo con la devolución confirmada y el permiso (nace cerrado)", () => {
    expect(armarLaFichaDeDevolucion(ficha, textos).anular).toBe(false);
    expect(armarLaFichaDeDevolucion(ficha, textos, { devolver: true, anular: false }).anular).toBe(
      false,
    );
    expect(armarLaFichaDeDevolucion(ficha, textos, { devolver: false, anular: true }).anular).toBe(
      true,
    );
    const anulada: FichaDeDevolucionParaLaPantalla = {
      ...ficha,
      estado: "ANULADA",
      notaPendiente: false,
      motivoDeAnulacion: "Error de carga",
    };
    const f = armarLaFichaDeDevolucion(anulada, textos, { devolver: true, anular: true });
    expect(f).toMatchObject({
      anulada: true,
      anular: false,
      motivoDeAnulacion: { rotulo: "Motivo", texto: "Error de carga" },
    });
  });

  it("el remito de devolución, si se escribió, se muestra con su fecha", () => {
    expect(armarLaFichaDeDevolucion(ficha, textos).remito).toBeNull();
    expect(
      armarLaFichaDeDevolucion(
        { ...ficha, remito: { numero: "R-0001", fecha: "2026-11-30" } },
        textos,
      ).remito,
    ).toEqual({ rotulo: "Remito del proveedor", valor: "R-0001 · 30/11/2026" });
  });

  it("sin proveedor visible muestra «—»", () => {
    expect(armarLaFichaDeDevolucion({ ...ficha, proveedor: null }, textos).proveedorYFecha).toBe(
      "— · 24/11/2026",
    );
  });
});

describe("existenciaParaMostrar", () => {
  it("la cantidad con su unidad", () => {
    expect(existenciaParaMostrar("24.0000", "UNIDAD")).toBe("24 Unidad");
    expect(existenciaParaMostrar("3000.0000", "GRAMO")).toBe("3.000 Gramo");
  });
});

const C1 = "50000000-0000-4000-8000-000000000001";
const C2 = "50000000-0000-4000-8000-000000000002";
const compras: ComprasParaDevolverParaLaPantalla = {
  compraObligatoria: false,
  lineas: [
    {
      recepcionId: C1,
      compraNumero: 14,
      fechaNegocio: "2026-11-24",
      linea: 1,
      productoId: P1,
      recibido: "10.0000",
    },
    {
      recepcionId: C2,
      compraNumero: 9,
      fechaNegocio: "2026-11-02",
      linea: 3,
      productoId: P1,
      recibido: "6.0000",
    },
    {
      recepcionId: C1,
      compraNumero: 14,
      fechaNegocio: "2026-11-24",
      linea: 2,
      productoId: P2,
      recibido: "500.0000",
    },
  ],
};

describe("opcionesDeCompraDelProducto", () => {
  it("ofrece solo las líneas del producto, en el orden recibido, con compra, fecha y lo recibido", () => {
    expect(
      opcionesDeCompraDelProducto(compras, { productoId: P1, unidadId: "UNIDAD" }, textos),
    ).toEqual([
      { valor: `${C1}|1`, etiqueta: "Compra 14 · 24/11/2026 · Recibido 10 Unidad" },
      { valor: `${C2}|3`, etiqueta: "Compra 9 · 02/11/2026 · Recibido 6 Unidad" },
    ]);
  });

  it("sin compras leídas o sin líneas del producto no hay opciones", () => {
    expect(
      opcionesDeCompraDelProducto(null, { productoId: P1, unidadId: "UNIDAD" }, textos),
    ).toEqual([]);
    expect(
      opcionesDeCompraDelProducto(
        { compraObligatoria: false, lineas: [] },
        { productoId: P1, unidadId: "UNIDAD" },
        textos,
      ),
    ).toEqual([]);
  });
});

describe("armarElPedidoDeDevolucion con compra de origen", () => {
  it("la línea lleva compra y línea solo si lo elegido sigue siendo una de las compras ofrecidas para ese producto", () => {
    const pedido = armarElPedidoDeDevolucion(
      hoja,
      elegido,
      { [P1]: "4", [P2]: "100" },
      undefined,
      compras,
      { [P1]: `${C2}|3`, [P2]: `${C2}|3` },
    );
    expect(pedido?.lineas).toEqual([
      { productoId: P1, cantidad: "4", recepcionId: C2, lineaDeRecepcion: 3 },
      { productoId: P2, cantidad: "100" },
    ]);
  });

  it("sin elegir, con un valor inventado o sin compras leídas la línea sale sin origen", () => {
    for (const [leidas, elegidas] of [
      [compras, {}],
      [compras, { [P1]: "cualquier-cosa" }],
      [null, { [P1]: `${C1}|1` }],
    ] as const) {
      expect(
        armarElPedidoDeDevolucion(hoja, elegido, { [P1]: "4" }, undefined, leidas, elegidas)
          ?.lineas,
      ).toEqual([{ productoId: P1, cantidad: "4" }]);
    }
  });
});

describe("sin recepción separada (la compra es obligatoria)", () => {
  const obligatorias = { ...compras, compraObligatoria: true };

  it("solo se ofrecen los productos que vienen de alguna compra del proveedor; si no es obligatoria, todos", () => {
    const productos = [{ productoId: P1 }, { productoId: "sin-compra" }];
    expect(productosQueSeOfrecen(productos, obligatorias)).toEqual([{ productoId: P1 }]);
    expect(productosQueSeOfrecen(productos, compras)).toEqual(productos);
    expect(productosQueSeOfrecen(productos, null)).toEqual(productos);
  });
});
