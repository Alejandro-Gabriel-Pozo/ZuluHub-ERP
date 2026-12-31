import { describe, expect, it } from "vitest";
import {
  CODIGO_DEL_MOTIVO_REQUERIDO,
  MOTIVO_VACIO,
  conElMotivoEscrito,
  conElMotivoPedido,
  elCampoSeVe,
  esPedidoDelMotivo,
  huellaDelContenido,
  motivoQueSale,
  motivoVigente,
} from "../../apps/web/ui/plantillas/compras/modelo-del-motivo-de-la-diferencia";
import {
  FACTURA_VACIA,
  facturaParaElServidor,
  huellaDeLaFactura,
  type FacturaEscrita,
} from "../../apps/web/ui/plantillas/compras/nueva/modelo-de-factura";
import {
  renglonNuevo,
  type RenglonCotizado,
  type RenglonEscrito,
} from "../../apps/web/ui/plantillas/compras/nueva/modelo-de-nueva-compra";
import {
  GASTO_VACIO,
  armarElPedidoDelGasto,
  type GastoEscrito,
} from "../../apps/web/ui/plantillas/compras/gastos/modelo-de-nuevo-gasto";
import {
  notaVacia,
  armarElPedidoDeNota,
  type NotaEscrita,
} from "../../apps/web/ui/plantillas/compras/notas/modelo-de-pedido-de-nota";
import { armarElPedidoDeFactura } from "../../apps/web/ui/plantillas/compras/facturas/modelo-de-cargar-factura";
import { armarElPedidoDeReemplazo } from "../../apps/web/ui/plantillas/compras/reemplazo/modelo-de-reemplazo";
import { motivoDeAnulacionDesdeTexto } from "../../src/modulos/compras/dominio/registrar-compra";

/**
 * El motivo de la diferencia con el total del papel (COM-02b, DEC-COM-175): cuándo se ve el campo, cuándo se descarta lo escrito y qué sale en el pedido de cada una de las cinco pantallas. La pantalla no calcula el tope: lo dice el servidor
 * (`FUERA_DEL_TOPE` de la cotización o el rechazo al guardar). Previene: un motivo mandado dentro del tope (el servidor lo rechaza) o un motivo viejo mandado con importes que cambiaron.
 */
const MOTIVO = "El proveedor redondeó el total a mano";

describe("cuándo se ve el campo", () => {
  const huella = "contenido";
  it.each([
    ["el servidor dice que pasa del tope", "FUERA_DEL_TOPE", false, true],
    ["el servidor rechazó el último intento por falta del motivo", null, true, true],
    ["rechazó aunque la cotización diga que está dentro", "REDONDEO", true, true],
    ["dentro del tope (redondeo)", "REDONDEO", false, false],
    ["igual", "IGUAL", false, false],
    ["sin cotización todavía", null, false, false],
  ] as const)("%s", (_c, estado, pide, esperado) => {
    expect(elCampoSeVe(MOTIVO_VACIO, huella, estado, pide)).toBe(esperado);
  });

  it("queda visible para el mismo contenido una vez que el servidor lo pidió, aunque se borre el aviso del rechazo", () => {
    const pedido = conElMotivoPedido(MOTIVO_VACIO, huella);
    expect(elCampoSeVe(pedido, huella, null, false)).toBe(true);
  });
});

describe("el motivo vale para el contenido sobre el que se escribió", () => {
  it("con el mismo contenido se conserva; si el contenido cambia, vuelve vacío y deja de estar pedido", () => {
    const escrito = conElMotivoEscrito(conElMotivoPedido(MOTIVO_VACIO, "a"), "a", MOTIVO);
    expect(motivoVigente(escrito, "a")).toEqual({
      texto: MOTIVO,
      sobre: "a",
      pedidoPorElServidor: true,
    });
    expect(motivoVigente(escrito, "b")).toEqual({
      texto: "",
      sobre: "b",
      pedidoPorElServidor: false,
    });
    expect(elCampoSeVe(escrito, "b", null, false)).toBe(false);
  });

  it("escribir sobre otro contenido empieza de cero y no arrastra lo pedido antes", () => {
    const pedido = conElMotivoPedido(MOTIVO_VACIO, "a");
    expect(conElMotivoEscrito(pedido, "b", "nuevo")).toEqual({
      texto: "nuevo",
      sobre: "b",
      pedidoPorElServidor: false,
    });
  });

  it("la huella es el contenido en texto; sin contenido (todavía falta algo) es vacía", () => {
    expect(huellaDelContenido(null)).toBe("");
    expect(huellaDelContenido({ a: "1" })).toBe('{"a":"1"}');
    expect(huellaDelContenido({ a: "1" })).not.toBe(huellaDelContenido({ a: "2" }));
  });
});

describe("qué motivo sale", () => {
  const escrito = (texto: string) => conElMotivoEscrito(MOTIVO_VACIO, "h", texto);
  it("fuera del tope y escrito: sale sin los espacios de los bordes", () => {
    expect(motivoQueSale(escrito(`  ${MOTIVO}  `), "h", "FUERA_DEL_TOPE")).toBe(MOTIVO);
  });
  it("dentro del tope o sin cotización no sale nunca, aunque haya algo escrito", () => {
    for (const estado of ["IGUAL", "REDONDEO", null] as const) {
      expect(motivoQueSale(escrito(MOTIVO), "h", estado)).toBeNull();
    }
  });
  it("vacío o de solo espacios no sale (el servidor lo volvería a rechazar)", () => {
    expect(motivoQueSale(escrito(""), "h", "FUERA_DEL_TOPE")).toBeNull();
    expect(motivoQueSale(escrito("   "), "h", "FUERA_DEL_TOPE")).toBeNull();
  });
  it("si cambió el contenido no sale el motivo viejo", () => {
    expect(motivoQueSale(escrito(MOTIVO), "otro", "FUERA_DEL_TOPE")).toBeNull();
  });
  it("lo que sale lo acepta el lector del servidor (la misma regla del motivo)", () => {
    expect(motivoDeAnulacionDesdeTexto(MOTIVO).ok).toBe(true);
  });
});

describe("el rechazo que pide el motivo", () => {
  it("se reconoce por su código público y no por otro", () => {
    expect(esPedidoDelMotivo({ codigo: CODIGO_DEL_MOTIVO_REQUERIDO })).toBe(true);
    expect(esPedidoDelMotivo({ codigo: "COMPRAS_FACTURA_REPETIDA" })).toBe(false);
    expect(esPedidoDelMotivo(null)).toBe(false);
    expect(esPedidoDelMotivo(undefined)).toBe(false);
  });
});

const FUERA = {
  diferenciaDelTotal: { estado: "FUERA_DEL_TOPE", diferencia: "5.00", tope: "1.00" },
} as const;
const DENTRO = {
  diferenciaDelTotal: { estado: "REDONDEO", diferencia: "0.50", tope: "1.00" },
} as const;

describe("el pedido de cada pantalla lleva el motivo solo cuando corresponde", () => {
  const renglon: RenglonEscrito = {
    ...renglonNuevo(1, { productoId: "p1", nombre: "Bife", unidadBase: "GRAMO" }),
    cantidad: "2000",
    precio: "1.5",
  };
  const SIN_COTIZAR = new Map<string, RenglonCotizado>();
  const baseFactura: FacturaEscrita = {
    ...FACTURA_VACIA,
    tipo: "FACTURA_A",
    puntoDeVenta: "5",
    numero: "1187",
    fecha: "2026-11-20",
    totalSegunFactura: "3630.00",
  };
  const facturaCon = (texto: string): FacturaEscrita => ({
    ...baseFactura,
    motivo: conElMotivoEscrito(
      MOTIVO_VACIO,
      huellaDeLaFactura(baseFactura, [renglon], SIN_COTIZAR),
      texto,
    ),
  });

  it("factura (Nueva compra, Cargar factura y Reemplazar comparten el armado): con el motivo escrito y fuera del tope sale; dentro del tope o sin cotizar, no", () => {
    const f = facturaCon(MOTIVO);
    expect(facturaParaElServidor(f, [renglon], SIN_COTIZAR, false, FUERA)).toMatchObject({
      motivoDeLaDiferencia: MOTIVO,
    });
    expect(facturaParaElServidor(f, [renglon], SIN_COTIZAR, false, DENTRO)).not.toHaveProperty(
      "motivoDeLaDiferencia",
    );
    expect(facturaParaElServidor(f, [renglon], SIN_COTIZAR, false, null)).not.toHaveProperty(
      "motivoDeLaDiferencia",
    );
    expect(
      facturaParaElServidor(facturaCon(""), [renglon], SIN_COTIZAR, false, FUERA),
    ).not.toHaveProperty("motivoDeLaDiferencia");
  });

  it("factura: cambiar el total del papel descarta el motivo escrito", () => {
    const f = { ...facturaCon(MOTIVO), totalSegunFactura: "3631.00" };
    expect(facturaParaElServidor(f, [renglon], SIN_COTIZAR, false, FUERA)).not.toHaveProperty(
      "motivoDeLaDiferencia",
    );
  });

  it("«Cargar factura» y «Reemplazar» arman el pedido con el mismo motivo", () => {
    const f = facturaCon(MOTIVO);
    const cargar = armarElPedidoDeFactura("prov", f, [renglon], false, FUERA);
    expect(cargar?.factura).toMatchObject({ motivoDeLaDiferencia: MOTIVO });
    expect(armarElPedidoDeFactura("prov", f, [renglon], false, DENTRO)?.factura).not.toHaveProperty(
      "motivoDeLaDiferencia",
    );
    const reemplazo = armarElPedidoDeReemplazo(
      f,
      [renglon],
      "Reemplazada por la 0005-1187",
      true,
      FUERA,
    );
    expect(reemplazo?.factura).toMatchObject({ motivoDeLaDiferencia: MOTIVO });
    // El motivo del reemplazo es otro dato y no se mezcla con el de la diferencia.
    expect(reemplazo?.motivo).toBe("Reemplazada por la 0005-1187");
  });

  const baseGasto: GastoEscrito = {
    ...GASTO_VACIO,
    tipo: "FACTURA_A",
    puntoDeVenta: "5",
    numero: "123",
    fecha: "2026-10-15",
    totalSegunFactura: "12100.00",
    renglones: [{ id: 1, rubroId: "r", neto: "10000.00", porcentaje: "", alicuota: "21" }],
    porcentajes: { s: "100" },
  };
  it("gasto: sale fuera del tope y escrito; dentro del tope no; con otro total se descarta", () => {
    const huella = JSON.stringify({
      tipo: "FACTURA_A",
      lineas: [{ cantidadFacturada: "1", precioNeto: "10000.00", alicuota: "21" }],
      percepciones: [],
      totalSegunFactura: "12100.00",
    });
    const gasto = { ...baseGasto, motivo: conElMotivoEscrito(MOTIVO_VACIO, huella, MOTIVO) };
    expect(armarElPedidoDelGasto("p", gasto, false, FUERA)?.gasto).toMatchObject({
      motivoDeLaDiferencia: MOTIVO,
    });
    expect(armarElPedidoDelGasto("p", gasto, false, DENTRO)?.gasto).not.toHaveProperty(
      "motivoDeLaDiferencia",
    );
    expect(
      armarElPedidoDelGasto("p", { ...gasto, totalSegunFactura: "12101.00" }, false, FUERA)?.gasto,
    ).not.toHaveProperty("motivoDeLaDiferencia");
  });

  const baseNota: NotaEscrita = {
    ...notaVacia(["21"]),
    tipo: "NOTA_CREDITO_A",
    puntoDeVenta: "3",
    numero: "77",
    fecha: "2026-11-27",
    importes: [{ id: 1, alicuota: "21", neto: "100000.00" }],
    totalSegunNota: "121000.00",
  };
  it("nota: no cotiza, así que el motivo sale solo si el servidor ya lo pidió para este contenido y se escribió", () => {
    const huella = JSON.stringify({
      tipo: "NOTA_CREDITO_A",
      importes: [{ alicuota: "21", neto: "100000.00" }],
      totalSegunNota: "121000.00",
    });
    const pedida = conElMotivoEscrito(conElMotivoPedido(MOTIVO_VACIO, huella), huella, MOTIVO);
    expect(
      armarElPedidoDeNota("f", { ...baseNota, motivo: pedida })?.nota.motivoDeLaDiferencia,
    ).toBe(MOTIVO);
    // Escrito pero sin que el servidor lo haya pedido: no sale (el servidor lo rechazaría).
    const sinPedir = conElMotivoEscrito(MOTIVO_VACIO, huella, MOTIVO);
    expect(armarElPedidoDeNota("f", { ...baseNota, motivo: sinPedir })?.nota).not.toHaveProperty(
      "motivoDeLaDiferencia",
    );
    // Cambiaron los importes: el motivo viejo no viaja.
    expect(
      armarElPedidoDeNota("f", { ...baseNota, motivo: pedida, totalSegunNota: "121001.00" })?.nota,
    ).not.toHaveProperty("motivoDeLaDiferencia");
  });
});
