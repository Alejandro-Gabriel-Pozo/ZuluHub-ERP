import { beforeEach, describe, expect, it, vi } from "vitest";
import { errorDeCodigo } from "../../src/capacidades/experiencia/respuesta";

/**
 * Lo que la acción de servidor de «Cargar comprobante» (CVC-3c-2) le manda al servidor: de lo que escribió la persona a un pedido cerrado. La empresa, quién carga y la sucursal NO salen del formulario (la sucursal la liga
 * la página); el tipo sale de la letra; el cobro es un medio o «a cuenta»; los renglones se cortan en el primero que falta y los campos opcionales vacíos no se mandan. Previene: que un campo del formulario fije la
 * empresa o la sucursal, y un doble envío que cargue dos veces (la clave del intento viaja ligada, no escrita).
 */
vi.mock("server-only", () => ({}));
const mundo = vi.hoisted((): { pedidos: unknown[]; respuesta: unknown; revalidadas: string[] } => ({
  pedidos: [],
  respuesta: null,
  revalidadas: [],
}));
vi.mock("next/cache", () => ({
  revalidatePath: (ruta: string) => mundo.revalidadas.push(ruta),
}));
vi.mock("next/navigation", () => ({ redirect: () => undefined }));
vi.mock("../../apps/web/servidor/composicion", () => ({ web: {} }));
vi.mock("../../apps/web/servidor/sesion", () => ({ dependenciasDeSesion: {} }));
vi.mock("../../apps/web/servidor/sucursal-elegida", () => ({ sucursalDelPedido: () => undefined }));
vi.mock("../../apps/web/servidor/con-la-empresa", () => ({
  conLaEmpresa: (f: (contexto: unknown) => unknown) => f({ empresaId: "contexto" }),
}));
vi.mock("../../src/composicion/carga-manual-de-comprobantes-web", () => ({
  cargarUnComprobante: (_d: unknown, _c: unknown, pedido: unknown) => {
    mundo.pedidos.push(pedido);
    return Promise.resolve(mundo.respuesta);
  },
}));

import { cargarElComprobanteDeLaPantalla } from "../../apps/web/servidor/ventas-cargadas";

const CLAVE = "11111111-1111-4111-8111-111111111111";
const SUCURSAL = "22222222-2222-4222-8222-222222222222";
const MEDIO = "33333333-3333-4333-8333-333333333333";
const CONCEPTO = "44444444-4444-4444-8444-444444444444";
const formulario = (campos: Record<string, string>): FormData => {
  const datos = new FormData();
  for (const [k, v] of Object.entries(campos)) datos.set(k, v);
  return datos;
};
const BASE = {
  clase: "FACTURA",
  punto: "55555555-5555-4555-8555-555555555555",
  letra: "A",
  numero: "434",
  fecha: "2026-12-10",
  total: "121.00",
  cobro: MEDIO,
  "concepto-0": CONCEPTO,
  "alicuota-0": "21",
  "importe-0": "100.00",
  documento: "",
  nombre: "",
  cae: "",
};

beforeEach(() => {
  Object.assign(mundo, {
    pedidos: [],
    revalidadas: [],
    respuesta: { ok: true, dato: { id: "nuevo", yaExistia: false } },
  });
});

describe("la acción «Cargar comprobante»", () => {
  it("arma el pedido: clave y sucursal ligadas, tipo por la letra, cobro por medio, renglones y opcionales vacíos sin mandar", async () => {
    const r = await cargarElComprobanteDeLaPantalla(CLAVE, SUCURSAL, formulario(BASE));
    expect(r).toEqual({ error: null, guardado: { id: "nuevo" } });
    expect(mundo.pedidos).toEqual([
      {
        clave: CLAVE,
        sucursalElegida: SUCURSAL,
        puntoId: BASE.punto,
        tipo: "FACTURA_A",
        facturaAsociadaId: null,
        clienteId: null,
        tickets: null,
        numero: 434,
        fecha: "2026-12-10",
        receptorDocumento: null,
        receptorNombre: null,
        lineas: [{ conceptoId: CONCEPTO, alicuota: "21", importe: "100.00" }],
        total: "121.00",
        cobro: { tipo: "MEDIO", medioDePagoId: MEDIO },
        cae: null,
      },
    ]);
    expect(mundo.revalidadas).toEqual(["/ventas-cargadas"]);
  });

  it("una nota de crédito sobre una factura: el tipo sale de la clase y la letra y la factura viaja; la de débito sin factura va con null", async () => {
    const FACTURA = "66666666-6666-4666-8666-666666666666";
    await cargarElComprobanteDeLaPantalla(
      CLAVE,
      SUCURSAL,
      formulario({ ...BASE, clase: "NOTA_CREDITO", letra: "B", factura: FACTURA }),
    );
    await cargarElComprobanteDeLaPantalla(
      CLAVE,
      SUCURSAL,
      formulario({ ...BASE, clase: "NOTA_DEBITO", letra: "C" }),
    );
    expect(mundo.pedidos[0]).toMatchObject({ tipo: "NOTA_CREDITO_B", facturaAsociadaId: FACTURA });
    expect(mundo.pedidos[1]).toMatchObject({ tipo: "NOTA_DEBITO_C", facturaAsociadaId: null });
  });

  it("«Pendiente de cobro» sale como a cuenta; el documento, el nombre y el CAE escritos viajan", async () => {
    await cargarElComprobanteDeLaPantalla(
      CLAVE,
      SUCURSAL,
      formulario({
        ...BASE,
        letra: "B",
        cobro: "PENDIENTE",
        documento: "20-12345678-6",
        nombre: "Ana",
        cae: "12345678901234",
      }),
    );
    expect(mundo.pedidos[0]).toMatchObject({
      tipo: "FACTURA_B",
      cobro: { tipo: "A_CUENTA" },
      receptorDocumento: "20-12345678-6",
      receptorNombre: "Ana",
      cae: "12345678901234",
    });
  });

  it("los renglones se cortan en el primero que falta y un campo de más (empresa, sucursal) no viaja", async () => {
    await cargarElComprobanteDeLaPantalla(
      CLAVE,
      SUCURSAL,
      formulario({
        ...BASE,
        "concepto-1": CONCEPTO,
        "alicuota-1": "10.5",
        "importe-1": "5.00",
        "concepto-3": CONCEPTO,
        empresaId: "otra",
        sucursalElegida: "otra",
      }),
    );
    const pedido = mundo.pedidos[0] as { lineas: unknown[]; sucursalElegida: string };
    expect(pedido.lineas).toHaveLength(2);
    expect(pedido.sucursalElegida).toBe(SUCURSAL);
    expect(Object.keys(pedido)).not.toContain("empresaId");
  });

  it("un número que no son dígitos va como NaN (el servidor lo rechaza)", async () => {
    await cargarElComprobanteDeLaPantalla(CLAVE, SUCURSAL, formulario({ ...BASE, numero: "12,5" }));
    expect((mundo.pedidos[0] as { numero: number }).numero).toBeNaN();
  });

  it("un rechazo vuelve con su error y sin guardado; no revalida", async () => {
    const error = errorDeCodigo("SIN_PERMISO");
    mundo.respuesta = { ok: false, error };
    expect(await cargarElComprobanteDeLaPantalla(CLAVE, SUCURSAL, formulario(BASE))).toEqual({
      error,
      guardado: null,
    });
    expect(mundo.revalidadas).toEqual([]);
  });
});
