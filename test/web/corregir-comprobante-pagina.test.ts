import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as SucursalElegida from "../../apps/web/servidor/sucursal-elegida";
import { errorDeCodigo } from "../../src/capacidades/experiencia/respuesta";

/// <reference path="../../apps/web/ui/css-modules.d.ts" />

/**
 * La página «Corregir» y su acción de servidor (CVC-3d-2b): la página se ve con `ventas_cargadas.corregir` (gerente y administrador); liga a la acción el comprobante, la versión que vio, el id del intento y lo que el formulario no edita
 * (no viajan en un campo); un comprobante anulado o que no es una factura A, B o C se ve sin formulario. La acción manda al servidor solo lo que escribió la persona más lo ligado, con el cobro CONSERVAR. Un solo `h1`.
 */
vi.mock("server-only", () => ({}));
const mundo = vi.hoisted(
  (): {
    acciones: string[] | null;
    detalle: unknown;
    ligadas: unknown[][];
    pedidos: unknown[];
    respuesta: unknown;
    revalidadas: string[];
    redirigidas: string[];
  } => ({
    acciones: [],
    detalle: null,
    ligadas: [],
    pedidos: [],
    respuesta: null,
    revalidadas: [],
    redirigidas: [],
  }),
);
vi.mock("next/cache", () => ({ revalidatePath: (r: string) => mundo.revalidadas.push(r) }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
  redirect: (r: string) => {
    mundo.redirigidas.push(r);
  },
}));
vi.mock("../../apps/web/servidor/sucursal-elegida", async (importOriginal) => ({
  ...(await importOriginal<typeof SucursalElegida>()),
  sucursalDelPedido: () =>
    Promise.resolve({ ok: true, dato: { elegibles: [], elegida: null, efectiva: "" } }),
}));
vi.mock("../../apps/web/servidor/composicion", () => ({
  web: {
    consultasDeEmpresas: () => ({
      permisosDelActor: () =>
        Promise.resolve(
          mundo.acciones === null
            ? { ok: false }
            : {
                ok: true,
                valor: {
                  acciones: mundo.acciones,
                  modulos: { activos: ["venta_sin_emision"], enSoloLectura: [] },
                },
              },
        ),
    }),
  },
}));
vi.mock("../../apps/web/servidor/con-la-empresa", () => ({
  conLaEmpresa: (f: (contexto: unknown) => unknown) => f({ empresaId: "contexto" }),
}));
vi.mock("../../src/composicion/corregir-y-anular-web", () => ({
  corregirUnComprobante: (_d: unknown, _c: unknown, pedido: unknown) => {
    mundo.pedidos.push(pedido);
    return Promise.resolve(mundo.respuesta);
  },
}));
vi.mock("../../apps/web/servidor/sesion", () => ({
  dependenciasDeSesion: {},
  empresaDelPedido: () =>
    Promise.resolve({
      puerta: { marca: { nombre: "Marca de prueba" } },
      entrada: {
        ok: true,
        dato: { tipo: "ENTRA", empresa: { nombre: "Empresa" }, contexto: { id: "contexto" } },
      },
    }),
}));

const ID = "0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b";
const detalle = (parcial: Record<string, unknown> = {}) => ({
  ok: true,
  dato: {
    id: ID,
    version: 4,
    tipo: "FACTURA_A",
    letra: "A",
    puntoNumero: 7,
    numero: 434,
    fecha: "2026-12-10",
    importe: "1210.00",
    tratamiento: "CON_DESGLOSE",
    estado: "REGISTRADO",
    sucursalId: "s1",
    clienteId: null,
    clienteNombre: null,
    receptorNombre: null,
    receptorDocumento: null,
    motivoDeAnulacion: null,
    reemplazadaPor: null,
    sobreLaFactura: null,
    clase: "FACTURA",
    moneda: "ARS",
    netoGravado: "1000.00",
    noGravado: "0.00",
    exento: "0.00",
    iva: "210.00",
    cae: null,
    caeVencimiento: null,
    referencia: null,
    medioDePago: null,
    aCuenta: true,
    puntoId: "p1",
    lineas: [
      {
        numero: 1,
        conceptoId: "c1",
        concepto: "Alojamiento",
        alicuota: "21",
        neto: "1000.00",
        iva: "210.00",
      },
    ],
    fechaDeServicioDesde: null,
    fechaDeServicioHasta: null,
    fechaDeVencimientoDePago: null,
    notas: [],
    registradoPor: null,
    registradoEn: "2026-12-10T12:00:00.000Z",
    cobrosVinculados: [],
    enCuentaCorriente: false,
    sinCobroVinculado: false,
    completadoPor: null,
    completadoEn: null,
    anuladoPor: null,
    anuladoEn: null,
    reemplazaA: null,
    ...parcial,
  },
});

vi.mock("../../apps/web/servidor/ventas-cargadas", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  cargarElDetalleDelComprobante: () => Promise.resolve(mundo.detalle),
  cargarLosDatosParaCorregir: () =>
    Promise.resolve({
      ok: true,
      dato: {
        sucursal: { id: "s1", nombre: "Centro" },
        fecha: "2026-12-10",
        puntos: [{ id: "p1", numero: 7, letrasPermitidas: ["A", "B", "C"], siguientes: [] }],
        conceptos: [{ id: "c1", nombre: "Alojamiento", alicuotaPorDefecto: "21" }],
        medios: [],
      },
    }),
}));
vi.mock("../../apps/web/app/s/app/acciones-de-ventas-cargadas", () => ({
  buscarCobrosAccion: {
    bind: () => () => Promise.resolve({ error: null, cobros: [], siguiente: null }),
  },
  buscarClientesAccion: () => Promise.resolve({ error: null, clientes: [] }),
  buscarTicketsAccion: { bind: () => () => Promise.resolve({ error: null, tickets: [] }) },
  corregirComprobanteAccion: {
    bind: (...ligadas: unknown[]) => {
      mundo.ligadas.push(ligadas);
      return () => Promise.resolve({ error: null });
    },
  },
}));

const RAIZ = "../../apps/web/app/s/app/(operacion)/ventas-cargadas/[id]";
const html = async () => {
  const { default: Pagina } = (await import(/* @vite-ignore */ `${RAIZ}/corregir/page`)) as {
    default: (props: { params: Promise<{ id: string }> }) => Promise<unknown>;
  };
  return renderToStaticMarkup((await Pagina({ params: Promise.resolve({ id: ID }) })) as ReactNode);
};
const h1 = (marcado: string) => [...marcado.matchAll(/<h1\b[^>]*>(.*?)<\/h1>/g)].map((m) => m[1]);

beforeEach(() => {
  Object.assign(mundo, {
    acciones: ["ventas_cargadas.ver", "ventas_cargadas.corregir"],
    detalle: detalle(),
    ligadas: [],
    pedidos: [],
    respuesta: { ok: true, dato: { id: ID, yaExistia: false } },
    revalidadas: [],
    redirigidas: [],
  });
});

describe("la página «Corregir»", () => {
  it("con `corregir` dibuja el motivo con su ayuda y el formulario precargado, con un solo h1 «Corregir · …», y liga lo que vio", async () => {
    const marcado = await html();
    expect(h1(marcado)).toEqual(["Corregir · Factura A 00007-00000434"]);
    expect(marcado).toContain("Motivo");
    expect(marcado).toContain("Queda registrado quién, cuándo y por qué.");
    expect(marcado).toContain('value="434"');
    expect(marcado).toContain('value="1000.00"');
    expect(mundo.ligadas).toHaveLength(1);
    const [nulo, id, version, clave, conservados] = mundo.ligadas[0] as unknown[];
    expect([nulo, id, version]).toEqual([null, ID, 4]);
    expect(typeof clave).toBe("string");
    expect(conservados).toEqual({
      clienteId: null,
      referencia: null,
      caeVencimiento: null,
      fechaDeServicioDesde: null,
      fechaDeServicioHasta: null,
      fechaDeVencimientoDePago: null,
    });
  });

  it("cada apertura es otro intento: otra clave", async () => {
    await html();
    await html();
    expect((mundo.ligadas[0] as unknown[])[3]).not.toBe((mundo.ligadas[1] as unknown[])[3]);
  });

  it("sin `corregir` (o sin poder leer los permisos) no hay formulario ni se liga nada", async () => {
    mundo.acciones = ["ventas_cargadas.ver"];
    expect(await html()).not.toContain("<form");
    mundo.acciones = null;
    expect(await html()).not.toContain("<form");
    expect(mundo.ligadas).toEqual([]);
  });

  it("uno anulado, una nota o un tique se ven sin formulario; uno que el servidor no devuelve sale con su error", async () => {
    mundo.detalle = detalle({ estado: "ANULADO", motivoDeAnulacion: "Error" });
    expect(await html()).not.toContain("<form");
    mundo.detalle = detalle({ tipo: "NOTA_CREDITO_A" });
    expect(await html()).not.toContain("<form");
    mundo.detalle = detalle({ tipo: "TIQUE_FACTURA_A" });
    expect(await html()).not.toContain("<form");
    mundo.detalle = { ok: false, error: errorDeCodigo("VENTA_SIN_EMISION_ACCION_NO_PERMITIDA") };
    expect(await html()).not.toContain("<form");
  });
});

describe("la acción de corregir", () => {
  const CLAVE = "8c1d2e3f-0000-4000-8000-000000000001";
  const conservados = {
    clienteId: null,
    referencia: "REF-1",
    caeVencimiento: "2026-12-20",
    fechaDeServicioDesde: null,
    fechaDeServicioHasta: null,
    fechaDeVencimientoDePago: null,
  };
  const formulario = (): FormData => {
    const datos = new FormData();
    datos.set("motivo", "Importe mal cargado");
    datos.set("punto", "p1");
    datos.set("letra", "A");
    datos.set("numero", "434");
    datos.set("fecha", "2026-12-10");
    datos.set("concepto-0", "c1");
    datos.set("alicuota-0", "21");
    datos.set("importe-0", "1200.00");
    datos.set("total", "1452.00");
    datos.set("documento", "20123456786");
    datos.set("empresaId", "otra");
    return datos;
  };

  it("manda lo ligado y lo escrito; sin el campo del cobro, CONSERVAR; si sale bien revalida y vuelve al detalle del nuevo", async () => {
    const { corregirElComprobanteDeLaPantalla } =
      await import("../../apps/web/servidor/ventas-cargadas");
    mundo.respuesta = { ok: true, dato: { id: "nuevo-id", yaExistia: false } };
    await corregirElComprobanteDeLaPantalla(ID, 4, CLAVE, conservados, formulario());
    expect(mundo.pedidos).toEqual([
      {
        clave: CLAVE,
        comprobanteId: ID,
        versionEsperada: 4,
        motivo: "Importe mal cargado",
        corregido: {
          puntoId: "p1",
          tipo: "FACTURA_A",
          numero: 434,
          fecha: "2026-12-10",
          receptorDocumento: "20123456786",
          receptorNombre: null,
          lineas: [{ conceptoId: "c1", alicuota: "21", importe: "1200.00" }],
          total: "1452.00",
          cobro: { tipo: "CONSERVAR" },
          cae: null,
          tickets: null,
          ...conservados,
        },
      },
    ]);
    expect(mundo.revalidadas).toEqual(["/ventas-cargadas"]);
    expect(mundo.redirigidas).toEqual(["/ventas-cargadas/nuevo-id"]);
  });

  it("con cobros elegidos manda cada cobro con lo que cubre (CVC-3); con un medio, el medio", async () => {
    const { corregirElComprobanteDeLaPantalla } =
      await import("../../apps/web/servidor/ventas-cargadas");
    mundo.respuesta = { ok: true, dato: { id: "nuevo-id", yaExistia: false } };
    const conCobros = formulario();
    conCobros.set("cobro", "COBROS");
    conCobros.append("cobroElegido", "c-1|1000.00");
    conCobros.append("cobroElegido", "c-2|452.00");
    await corregirElComprobanteDeLaPantalla(ID, 4, CLAVE, conservados, conCobros);
    const conMedio = formulario();
    conMedio.set("cobro", "m-1");
    await corregirElComprobanteDeLaPantalla(ID, 4, CLAVE, conservados, conMedio);
    expect(
      mundo.pedidos.map((p) => (p as { corregido: { cobro: unknown } }).corregido.cobro),
    ).toEqual([
      {
        tipo: "COBROS",
        cobros: [
          { cobroId: "c-1", importeCubierto: "1000.00" },
          { cobroId: "c-2", importeCubierto: "452.00" },
        ],
      },
      { tipo: "MEDIO", medioDePagoId: "m-1" },
    ]);
  });

  it("repetir el envío manda la misma clave (el servidor devuelve lo ya corregido)", async () => {
    const { corregirElComprobanteDeLaPantalla } =
      await import("../../apps/web/servidor/ventas-cargadas");
    mundo.respuesta = { ok: true, dato: { id: "nuevo-id", yaExistia: true } };
    await corregirElComprobanteDeLaPantalla(ID, 4, CLAVE, conservados, formulario());
    await corregirElComprobanteDeLaPantalla(ID, 4, CLAVE, conservados, formulario());
    const claves = mundo.pedidos.map((p) => (p as { clave: string }).clave);
    expect(claves).toEqual([CLAVE, CLAVE]);
  });

  it("un rechazo vuelve con su error y lo escrito, y no revalida ni redirige", async () => {
    const { corregirElComprobanteDeLaPantalla } =
      await import("../../apps/web/servidor/ventas-cargadas");
    const error = errorDeCodigo("SIN_PERMISO");
    mundo.respuesta = { ok: false, error };
    expect(
      await corregirElComprobanteDeLaPantalla(ID, 4, CLAVE, conservados, formulario()),
    ).toEqual({ error, guardado: null });
    expect(mundo.revalidadas).toEqual([]);
    expect(mundo.redirigidas).toEqual([]);
  });
});
