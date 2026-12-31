import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as SucursalElegida from "../../apps/web/servidor/sucursal-elegida";
import { errorDeCodigo } from "../../src/capacidades/experiencia/respuesta";

/// <reference path="../../apps/web/ui/css-modules.d.ts" />

/**
 * La página «Anular» y su acción de servidor (CVC-3d-2a): la página se ve con `ventas_cargadas.anular` (gerente y administrador); liga a la acción el comprobante y la versión que vio (no viajan en un campo); un comprobante
 * ya anulado se ve sin formulario; uno que no existe es el error del servidor; con notas vigentes sale el rechazo y ningún formulario. La acción manda al servidor solo el motivo que escribió la persona. Un solo `h1`.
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
  anularUnComprobante: (_d: unknown, _c: unknown, pedido: unknown) => {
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
    lineas: [],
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
}));
vi.mock("../../apps/web/app/s/app/acciones-de-ventas-cargadas", () => ({
  buscarCobrosAccion: {
    bind: () => () => Promise.resolve({ error: null, cobros: [], siguiente: null }),
  },
  anularComprobanteAccion: {
    bind: (...ligadas: unknown[]) => {
      mundo.ligadas.push(ligadas);
      return () => Promise.resolve({ error: null });
    },
  },
}));

const RAIZ = "../../apps/web/app/s/app/(operacion)/ventas-cargadas/[id]";
const html = async () => {
  const { default: Pagina } = (await import(/* @vite-ignore */ `${RAIZ}/anular/page`)) as {
    default: (props: { params: Promise<{ id: string }> }) => Promise<unknown>;
  };
  return renderToStaticMarkup((await Pagina({ params: Promise.resolve({ id: ID }) })) as ReactNode);
};
const h1 = (marcado: string) => [...marcado.matchAll(/<h1\b[^>]*>(.*?)<\/h1>/g)].map((m) => m[1]);

beforeEach(() => {
  Object.assign(mundo, {
    acciones: ["ventas_cargadas.ver", "ventas_cargadas.anular"],
    detalle: detalle(),
    ligadas: [],
    pedidos: [],
    respuesta: { ok: true, dato: { id: ID, yaEstaba: false } },
    revalidadas: [],
    redirigidas: [],
  });
});

describe("la página «Anular»", () => {
  it("con `anular` dibuja el motivo y «Anular», con un solo h1 «Anular · …», y liga el comprobante y la versión que vio", async () => {
    const marcado = await html();
    expect(h1(marcado)).toEqual(["Anular · Factura A 00007-00000434"]);
    expect(marcado).toContain("Motivo");
    expect(marcado).toContain("Anular");
    expect(mundo.ligadas).toEqual([[null, ID, 4]]);
  });

  it("sin `anular` (o sin poder leer los permisos) no hay formulario ni se liga nada", async () => {
    mundo.acciones = ["ventas_cargadas.ver"];
    const sinPermiso = await html();
    expect(sinPermiso).not.toContain("<form");
    // Dice cuál falta, para saber a quién pedírselo.
    expect(sinPermiso).toContain("«Anular los comprobantes cargados»");
    mundo.acciones = null;
    expect(await html()).not.toContain("<form");
    expect(mundo.ligadas).toEqual([]);
  });

  it("uno ya anulado se ve sin formulario; uno que el servidor no devuelve sale con su error", async () => {
    mundo.detalle = detalle({ estado: "ANULADO", motivoDeAnulacion: "Error" });
    const anulado = await html();
    expect(anulado).not.toContain("<form");
    mundo.detalle = { ok: false, error: errorDeCodigo("VENTA_SIN_EMISION_ACCION_NO_PERMITIDA") };
    expect(await html()).not.toContain("<form");
  });

  it("con una nota vigente dice por qué y no hay formulario; una nota anulada no cuenta", async () => {
    mundo.detalle = detalle({
      notas: [
        {
          id: "n1",
          tipo: "NOTA_CREDITO_A",
          puntoNumero: 7,
          numero: 1,
          fecha: "2026-12-10",
          importe: "-121.00",
          estado: "REGISTRADO",
        },
      ],
    });
    const conNota = await html();
    expect(conNota).toContain("No se puede anular: tiene notas vigentes.");
    expect(conNota).toContain("Primero se anula la nota.");
    expect(conNota).not.toContain("<form");
    mundo.detalle = detalle({
      notas: [
        {
          id: "n1",
          tipo: "NOTA_CREDITO_A",
          puntoNumero: 7,
          numero: 1,
          fecha: "2026-12-10",
          importe: "-121.00",
          estado: "ANULADO",
        },
      ],
    });
    expect(await html()).toContain("<form");
  });
});

describe("la acción de anular", () => {
  it("manda al servidor solo el comprobante y la versión ligados y el motivo escrito; si sale bien revalida y vuelve al detalle", async () => {
    const { anularElComprobanteDeLaPantalla } =
      await import("../../apps/web/servidor/ventas-cargadas");
    const datos = new FormData();
    datos.set("motivo", "Error de carga");
    datos.set("empresaId", "otra");
    await anularElComprobanteDeLaPantalla(ID, 4, datos);
    expect(mundo.pedidos).toEqual([
      { comprobanteId: ID, versionEsperada: 4, motivo: "Error de carga" },
    ]);
    expect(mundo.revalidadas).toEqual(["/ventas-cargadas"]);
    expect(mundo.redirigidas).toEqual([`/ventas-cargadas/${ID}`]);
  });

  it("un rechazo vuelve con su error y no revalida ni redirige", async () => {
    const { anularElComprobanteDeLaPantalla } =
      await import("../../apps/web/servidor/ventas-cargadas");
    const error = errorDeCodigo("SIN_PERMISO");
    mundo.respuesta = { ok: false, error };
    const datos = new FormData();
    datos.set("motivo", "x");
    expect(await anularElComprobanteDeLaPantalla(ID, 4, datos)).toEqual({ error });
    expect(mundo.revalidadas).toEqual([]);
    expect(mundo.redirigidas).toEqual([]);
  });
});
