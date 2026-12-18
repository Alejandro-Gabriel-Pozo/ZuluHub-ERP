import { describe, expect, it } from "vitest";
import {
  leerElPedidoDeAgregarAlPedido,
  leerElPedidoDeAgregarPromocion,
  leerElPedidoDeCambiarDeMesa,
  leerElPedidoDeCorregirComensales,
  leerElPedidoDeTomarPedido,
  leerElPedidoDeUnaCuenta,
  leerElPedidoDelMapa,
} from "./entradas-de-cuenta-de-mesa";

const CUENTA = "11111111-1111-4111-8111-111111111111";
const MESA = "22222222-2222-4222-8222-222222222222";

describe("entradas de la cuenta de mesa", () => {
  it("el mapa sin pedido o sin filtro es «Todas»; un filtro del conjunto pasa y cualquier otro es inválido", () => {
    for (const crudo of [undefined, null, {}, { filtro: undefined }]) {
      expect(leerElPedidoDelMapa(crudo)).toEqual({ ok: true, valor: { filtro: "TODAS" } });
    }
    for (const filtro of ["TODAS", "LIBRES", "EN_PEDIDO", "OCUPADAS"]) {
      expect(leerElPedidoDelMapa({ filtro })).toEqual({ ok: true, valor: { filtro } });
    }
    for (const filtro of ["libres", "UNIDA", "", 1, null, "TODAS "]) {
      expect(leerElPedidoDelMapa({ filtro }).ok).toBe(false);
    }
  });

  it("tomar pedido: lee solo el id de la cuenta, el de la mesa y los comensales; descarta empresa, sucursal, persona y estado", () => {
    expect(
      leerElPedidoDeTomarPedido({
        cuentaId: CUENTA,
        mesaId: MESA,
        comensales: "4",
        empresaId: "x",
        sucursalId: "y",
        personaId: "z",
        estado: "ABIERTA",
      }),
    ).toEqual({ ok: true, valor: { cuentaId: CUENTA, mesaId: MESA, comensales: 4 } });
  });

  it("los comensales son obligatorios y sin valor por defecto: ausentes o sin forma de uno o dos dígitos, el pedido es inválido", () => {
    for (const comensales of [undefined, "", "abc", "123", "-1", "1.5", " 4", 4]) {
      expect(
        leerElPedidoDeTomarPedido({ cuentaId: CUENTA, mesaId: MESA, comensales }),
      ).toMatchObject({ ok: false });
    }
  });

  it("corregir comensales: lee la cuenta, los comensales y la versión opcional; una versión sin forma de entero es inválida", () => {
    expect(
      leerElPedidoDeCorregirComensales({
        cuentaId: CUENTA,
        comensales: "6",
        versionEsperada: 2,
        sillas: "9",
      }),
    ).toEqual({ ok: true, valor: { cuentaId: CUENTA, comensales: 6, versionEsperada: 2 } });
    expect(leerElPedidoDeCorregirComensales({ cuentaId: CUENTA, comensales: "6" })).toEqual({
      ok: true,
      valor: { cuentaId: CUENTA, comensales: 6 },
    });
    for (const versionEsperada of ["2", 0, 1.5, -1]) {
      expect(
        leerElPedidoDeCorregirComensales({ cuentaId: CUENTA, comensales: "6", versionEsperada }),
      ).toMatchObject({ ok: false });
    }
  });

  it("los ids sin forma de id, ausentes o de otro tipo son inválidos en todos los pedidos", () => {
    const malos = ["", "no-es-un-id", 7, null, undefined, `${CUENTA} `];
    for (const malo of malos) {
      expect(leerElPedidoDeTomarPedido({ cuentaId: malo, mesaId: MESA }).ok).toBe(false);
      expect(leerElPedidoDeTomarPedido({ cuentaId: CUENTA, mesaId: malo }).ok).toBe(false);
      expect(leerElPedidoDeUnaCuenta({ cuentaId: malo }).ok).toBe(false);
      expect(leerElPedidoDeCambiarDeMesa({ cuentaId: CUENTA, mesaDestinoId: malo }).ok).toBe(false);
    }
    for (const crudo of [undefined, null, "texto", 3, []]) {
      expect(leerElPedidoDeTomarPedido(crudo).ok).toBe(false);
      expect(leerElPedidoDeUnaCuenta(crudo).ok).toBe(false);
      expect(leerElPedidoDeCambiarDeMesa(crudo).ok).toBe(false);
    }
  });

  it("liberar y cambiar de mesa: solo las claves declaradas", () => {
    expect(leerElPedidoDeUnaCuenta({ cuentaId: CUENTA, extra: 1 })).toEqual({
      ok: true,
      valor: { cuentaId: CUENTA },
    });
    expect(
      leerElPedidoDeCambiarDeMesa({ cuentaId: CUENTA, mesaDestinoId: MESA, sucursalId: "otra" }),
    ).toEqual({ ok: true, valor: { cuentaId: CUENTA, mesaDestinoId: MESA } });
  });

  it("agregar al pedido: lee solo lo declarado; el precio, el total, la sucursal y la persona se descartan y la cantidad es texto", () => {
    const base = {
      cuentaId: CUENTA,
      lineaId: MESA,
      productoId: CUENTA,
      opcionIds: [MESA],
      cantidad: "1.5",
    };
    expect(
      leerElPedidoDeAgregarAlPedido({
        ...base,
        varianteId: MESA,
        salida: "DESPUES",
        precioAbierto: "10.00",
        confirmaciones: ["VENTA_A_CERO"],
        precioUnitario: "1",
        sucursalId: "x",
        personaId: "x",
      }),
    ).toEqual({
      ok: true,
      valor: {
        ...base,
        varianteId: MESA,
        salida: "DESPUES",
        precioAbierto: "10.00",
        confirmaciones: ["VENTA_A_CERO"],
      },
    });
    expect(leerElPedidoDeAgregarAlPedido(base)).toEqual({ ok: true, valor: base });
    for (const malo of [
      { ...base, cantidad: 1 },
      { ...base, cantidad: "1".repeat(41) },
      { ...base, lineaId: "no-es-un-id" },
      { ...base, opcionIds: ["x"] },
      { ...base, opcionIds: Array.from({ length: 51 }, () => MESA) },
      { ...base, salida: "AHORITA" },
      { ...base, confirmaciones: Array.from({ length: 11 }, () => "VENTA_A_CERO") },
      { ...base, precioAbierto: 5 },
      { cuentaId: CUENTA },
      undefined,
    ]) {
      expect(leerElPedidoDeAgregarAlPedido(malo).ok).toBe(false);
    }
  });

  it("agregar al pedido lee la nota para la cocina como TEXTO (nunca otra cosa); el largo y los caracteres los valida el servidor", () => {
    const base = {
      cuentaId: CUENTA,
      lineaId: MESA,
      productoId: CUENTA,
      opcionIds: [],
      cantidad: "1",
    };
    expect(leerElPedidoDeAgregarAlPedido({ ...base, nota: "sin cebolla" })).toMatchObject({
      ok: true,
      valor: { nota: "sin cebolla" },
    });
    expect(leerElPedidoDeAgregarAlPedido(base)).toMatchObject({ ok: true });
    for (const nota of [1, null, {}, ["a"], true]) {
      expect(leerElPedidoDeAgregarAlPedido({ ...base, nota }).ok).toBe(false);
    }
  });

  describe("agregar una promoción al pedido", () => {
    const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
    const ELECCION = { posicion: 1, unidad: 1, productoId: U(4), opcionIds: [] };
    const PEDIDO = { cuentaId: U(1), lineaId: U(2), productoId: U(3), elecciones: [ELECCION] };

    it("lee solo lo declarado: sin precio, sin cantidad, sin sucursal ni persona", () => {
      const r = leerElPedidoDeAgregarPromocion({
        ...PEDIDO,
        precio: "1",
        cantidad: "5",
        sucursalId: U(9),
        personaId: U(8),
        salida: "DESPUES",
        nota: "sin sal",
      });
      expect(r).toEqual({
        ok: true,
        valor: { ...PEDIDO, salida: "DESPUES", nota: "sin sal" },
      });
    });

    it("una clave de más en una elección (un precio, por ejemplo) se descarta: no llega al servidor", () => {
      const r = leerElPedidoDeAgregarPromocion({
        ...PEDIDO,
        elecciones: [{ ...ELECCION, precio: "1" }],
      });
      expect(r.ok && r.valor.elecciones).toEqual([ELECCION]);
    });

    it("la elección lleva posición, unidad y opciones; el plato y la medida son opcionales", () => {
      const conMedida = { ...ELECCION, varianteOpcionId: U(5) };
      expect(leerElPedidoDeAgregarPromocion({ ...PEDIDO, elecciones: [conMedida] }).ok).toBe(true);
      const { productoId: _p, ...fija } = ELECCION;
      void _p;
      expect(leerElPedidoDeAgregarPromocion({ ...PEDIDO, elecciones: [fija] }).ok).toBe(true);
    });

    it.each([
      ["sin elecciones", { ...PEDIDO, elecciones: [] }],
      ["con la posición en cero", { ...PEDIDO, elecciones: [{ ...ELECCION, posicion: 0 }] }],
      ["con la posición decimal", { ...PEDIDO, elecciones: [{ ...ELECCION, posicion: 1.5 }] }],
      ["con la unidad en cero", { ...PEDIDO, elecciones: [{ ...ELECCION, unidad: 0 }] }],
      [
        "con una opción que no es id",
        { ...PEDIDO, elecciones: [{ ...ELECCION, opcionIds: ["x"] }] },
      ],
      ["sin opcionIds", { ...PEDIDO, elecciones: [{ posicion: 1, unidad: 1 }] }],
      ["con la línea sin forma de id", { ...PEDIDO, lineaId: "x" }],
      ["con la cuenta ausente", { lineaId: U(2), productoId: U(3), elecciones: [ELECCION] }],
      [
        "con más de 200 elecciones",
        { ...PEDIDO, elecciones: Array.from({ length: 201 }, () => ELECCION) },
      ],
      ["con otra salida", { ...PEDIDO, salida: "NUNCA" }],
      ["que no es un objeto", "texto"],
    ])("rechaza un pedido %s", (_caso, pedido) => {
      expect(leerElPedidoDeAgregarPromocion(pedido).ok).toBe(false);
    });
  });
});
