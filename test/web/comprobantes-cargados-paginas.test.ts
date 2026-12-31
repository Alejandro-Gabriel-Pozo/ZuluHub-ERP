import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as SucursalElegida from "../../apps/web/servidor/sucursal-elegida";
import { errorDeCodigo, type Respuesta } from "../../src/capacidades/experiencia/respuesta";
import { delContenido } from "./contenido-de-la-pagina";

/// <reference path="../../apps/web/ui/css-modules.d.ts" />

/**
 * La LISTA (`/ventas-cargadas`) y el DETALLE (`/ventas-cargadas/{id}`) de los comprobantes cargados (CVC-3b-2): piden al servidor con el contexto de la empresa, pintan cada situación con textos del catálogo y respetan
 * el permiso (`ventas_cargadas.ver`: los tres roles; sin él, «sin permiso»; sin poder leer los permisos, ni el botón «Administrar»). La lista conserva el botón «Administrar» de 3a-2, ofrece el filtro de sucursal solo con
 * más de una en el alcance, no tiene botón «Aplicar», sin sucursal elegida dice «Elegí una sucursal.» y con una vacía no lleva texto; el detalle del tique y de la factura T muestra solo el total y uno que no existe es el
 * genérico. Un solo `h1`.
 */
vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: () => undefined }),
  redirect: (destino: string) => {
    throw new Error(`REDIRIGE ${destino}`);
  },
}));
const mundo = vi.hoisted(
  (): {
    acciones: string[] | null;
    elegibles: { id: string; nombre: string; activa: boolean }[];
    elegida: string | null;
    lista: unknown;
    detalle: unknown;
    puntos: unknown;
    pedidos: Record<string, string>[];
    detallesPedidos: string[];
  } => ({
    acciones: [],
    elegibles: [],
    elegida: null,
    lista: null,
    detalle: null,
    puntos: null,
    pedidos: [],
    detallesPedidos: [],
  }),
);
vi.mock("../../apps/web/servidor/sucursal-elegida", async (importOriginal) => ({
  ...(await importOriginal<typeof SucursalElegida>()),
  sucursalDelPedido: () =>
    Promise.resolve({
      ok: true,
      dato: { elegibles: mundo.elegibles, elegida: mundo.elegida, efectiva: mundo.elegida ?? "" },
    }),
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
vi.mock("../../apps/web/servidor/ventas-cargadas", () => ({
  cargarLaListaDeComprobantes: (
    _contexto: unknown,
    armar: (dispositivo: string | null) => Record<string, string>,
  ) => {
    mundo.pedidos.push(armar(mundo.elegida));
    return Promise.resolve(mundo.lista);
  },
  cargarElDetalleDelComprobante: (_contexto: unknown, id: string) => {
    mundo.detallesPedidos.push(id);
    return Promise.resolve(mundo.detalle);
  },
  cargarLosPuntosDeVentaExternos: () => Promise.resolve(mundo.puntos),
}));
vi.mock("../../apps/web/servidor/sesion", () => ({
  dependenciasDeSesion: {},
  empresaDelPedido: () =>
    Promise.resolve({
      puerta: { marca: { nombre: "Marca de prueba" } },
      entrada: {
        ok: true,
        dato: {
          tipo: "ENTRA",
          empresa: { nombre: "Empresa de prueba" },
          contexto: { id: "contexto" },
        },
      },
    }),
}));

const S1 = "0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b";
const S2 = "7d2e1f00-1111-4222-8333-944455556666";
const C1 = "5a5a5a5a-1111-4222-8333-444455556666";
const C2 = "6b6b6b6b-1111-4222-8333-444455556666";
const C3 = "8c8c8c8c-1111-4222-8333-444455556666";
const P1 = "9d9d9d9d-1111-4222-8333-444455556666";
const LISTA = "../../apps/web/app/s/app/(operacion)/ventas-cargadas/page";
const DETALLE = "../../apps/web/app/s/app/(operacion)/ventas-cargadas/[id]/page";
type Pagina = (props: unknown) => Promise<unknown>;
const html = async (ruta: string, props: unknown) => {
  const { default: Pagina } = (await import(/* @vite-ignore */ ruta)) as { default: Pagina };
  return renderToStaticMarkup((await Pagina(props)) as ReactNode);
};
const lista = (params: Record<string, string> = {}) =>
  html(LISTA, { searchParams: Promise.resolve(params) });
const detalle = (id: string) => html(DETALLE, { params: Promise.resolve({ id }) });
const h1 = (marcado: string) => [...marcado.matchAll(/<h1\b[^>]*>(.*?)<\/h1>/g)].map((m) => m[1]);
const ok = <D>(dato: D): Respuesta<D> => ({ ok: true, dato });
const VER = ["ventas_cargadas.ver"];

const fila = (parcial: Record<string, unknown> = {}) => ({
  id: C1,
  tipo: "FACTURA_A",
  letra: "A",
  tratamiento: "CON_DESGLOSE",
  puntoNumero: 3,
  numero: 430,
  fecha: "2026-12-12",
  importe: "217800.00",
  receptorNombre: "Distribuidora Sur S.R.L.",
  receptorDocumento: null,
  sucursalId: S1,
  estado: "REGISTRADO",
  motivoDeAnulacion: null,
  reemplazadaPor: null,
  sobreLaFactura: null,
  ...parcial,
});
const unaLista = (filas: unknown[], parcial: Record<string, unknown> = {}) =>
  ok({
    sucursal: { id: S1, nombre: "Centro", activa: true },
    sucursalesParaElegir: [{ id: S1, nombre: "Centro", activa: true }],
    filas,
    siguiente: null,
    ...parcial,
  });

beforeEach(() => {
  Object.assign(mundo, {
    acciones: VER,
    elegibles: [{ id: S1, nombre: "Centro", activa: true }],
    elegida: S1,
    pedidos: [],
    detallesPedidos: [],
    puntos: ok([{ id: P1, numero: 3, activo: true }]),
    lista: unaLista([
      fila(),
      fila({
        id: C2,
        numero: 429,
        importe: "60500.00",
        estado: "ANULADO",
        reemplazadaPor: { id: C1, tipo: "FACTURA_A", puntoNumero: 3, numero: 430 },
      }),
      fila({
        id: C3,
        tipo: "NOTA_CREDITO_A",
        numero: 12,
        importe: "-21780.00",
        sobreLaFactura: { id: C1, tipo: "FACTURA_A", puntoNumero: 3, numero: 430 },
      }),
    ]),
  });
});

describe("la lista de comprobantes cargados", () => {
  it("un solo h1; el botón «Administrar» sigue arriba; las tarjetas con su tipo, total, anulado y nota; sin botón «Aplicar»", async () => {
    const marcado = await lista();
    expect(h1(marcado)).toEqual(["Comprobantes de venta cargados"]);
    expect(marcado).toContain(">Administrar<");
    expect(marcado).toContain("Factura A 00003-00000430");
    expect(marcado).toContain("$ 217.800,00");
    expect(marcado).toContain("12/12/2026 · Distribuidora Sur S.R.L. · Centro");
    expect(marcado).toContain("Reemplazada por la 00003-00000430");
    expect(marcado).toContain("Nota de crédito A 00003-00000012");
    expect(marcado).toContain("-$ 21.780,00");
    expect(marcado).toContain("Sobre la factura 00003-00000430");
    expect(marcado).not.toContain("Aplicar");
    expect(marcado).toContain(`href="/ventas-cargadas/${C1}"`);
  });

  it("los filtros: punto de venta externo, desde, hasta y estado; la sucursal solo si hay más de una en el alcance", async () => {
    const uno = await lista();
    expect(uno).toMatch(/<label[^>]*>Punto de venta externo<\/label>/);
    expect(uno).toMatch(/<label[^>]*>Desde<\/label>/);
    expect(uno).toMatch(/<label[^>]*>Hasta<\/label>/);
    expect(uno).toMatch(/<label[^>]*>Estado<\/label>/);
    expect(uno).not.toMatch(/<label[^>]*>Sucursal<\/label>/);
    mundo.elegibles = [
      { id: S1, nombre: "Centro", activa: true },
      { id: S2, nombre: "Norte", activa: true },
    ];
    const dos = await lista();
    expect(dos).toMatch(/<label[^>]*>Sucursal<\/label>/);
    // Sin «todas»: solo las del alcance.
    expect(dos).toContain(">Norte<");
    expect(dos).not.toMatch(/<option[^>]*value=""[^>]*>Todas?</);
  });

  it("pide al servidor solo los filtros permitidos de la dirección, con la sucursal del dispositivo si la dirección no trae una", async () => {
    await lista({
      estado: "ANULADO",
      desde: "2026-12-01",
      punto: P1,
      sucursal: "todas",
      empresa: S2,
    });
    expect(mundo.pedidos).toEqual([
      { sucursalElegida: S1, estado: "ANULADO", puntoDeVentaExternoId: P1, desde: "2026-12-01" },
    ]);
    await lista({ sucursal: S2 });
    expect(mundo.pedidos[1]).toEqual({ sucursalElegida: S2 });
  });

  it("la lista vacía no lleva texto (no hay uno aprobado)", async () => {
    mundo.lista = unaLista([]);
    const marcado = await lista();
    expect(marcado).toMatch(/<ul[^>]*aria-label="Comprobantes de venta cargados"[^>]*><\/ul>/);
    expect(marcado).not.toMatch(/No hay|Todavía|Sin comprobantes/);
  });

  it("la página que sigue lleva el filtro y la clave del último visto", async () => {
    mundo.lista = unaLista([fila()], { siguiente: C1 });
    const marcado = await lista({ estado: "CARGADO" });
    expect(marcado).toContain("Página siguiente");
    expect(marcado.replaceAll("&amp;", "&")).toContain(
      `/ventas-cargadas?estado=CARGADO&despues=${C1}`,
    );
  });

  it("una clave de página que no sirve (vieja o tocada a mano) vuelve a la primera página con el mismo filtro", async () => {
    mundo.lista = { ok: false, error: errorDeCodigo("VENTA_SIN_EMISION_ACCION_NO_PERMITIDA") };
    await expect(lista({ estado: "ANULADO", despues: C2 })).rejects.toThrow(
      "REDIRIGE /ventas-cargadas?estado=ANULADO",
    );
  });

  it("sin sucursal elegida sale «Elegí una sucursal.» y el selector de sucursal para elegir una", async () => {
    mundo.elegida = null;
    mundo.elegibles = [
      { id: S1, nombre: "Centro", activa: true },
      { id: S2, nombre: "Norte", activa: true },
    ];
    mundo.lista = {
      ok: false,
      error: errorDeCodigo("FISCAL_SUCURSAL_NO_ELEGIDA"),
    };
    const marcado = await lista();
    expect(marcado).toContain("Elegí una sucursal.");
    expect(marcado).toMatch(/<label[^>]*>Sucursal<\/label>/);
    expect(marcado).toContain("Elegí una opción");
    expect(marcado).toContain(">Administrar<");
  });

  it("un error del servidor sale con el genérico y el operador ve lo mismo que el gerente", async () => {
    mundo.lista = { ok: false, error: errorDeCodigo("VENTA_SIN_EMISION_ACCION_NO_PERMITIDA") };
    expect(await lista()).toContain("Esta acción no está permitida");
  });

  it("sin `ventas_cargadas.ver` (o con el módulo cerrado) sale «sin permiso» y no hay botón ni lista; sin poder leer los permisos, tampoco", async () => {
    mundo.acciones = [];
    const sin = await lista();
    expect(sin).toContain("No tenés permiso para hacer esto.");
    expect(sin).not.toContain("Administrar");
    expect(sin).not.toContain("Factura A");
    expect(mundo.pedidos).toEqual([]);
    mundo.acciones = null;
    expect(await lista()).not.toContain("Administrar");
  });
});

const unDetalle = (parcial: Record<string, unknown> = {}) =>
  ok({
    ...fila(),
    clase: "FACTURA",
    fechaDeServicioDesde: null,
    fechaDeServicioHasta: null,
    fechaDeVencimientoDePago: null,
    netoGravado: "180000.00",
    noGravado: null,
    exento: null,
    iva: "37800.00",
    moneda: "ARS",
    medioDePago: { tipo: "EFECTIVO", nombre: null },
    aCuenta: false,
    referencia: null,
    cae: null,
    caeVencimiento: null,
    lineas: [
      { numero: 1, concepto: "Alojamiento", alicuota: "21", neto: "180000.00", iva: "37800.00" },
    ],
    notas: [
      {
        id: C3,
        tipo: "NOTA_CREDITO_A",
        puntoNumero: 3,
        numero: 12,
        fecha: "2026-12-13",
        importe: "-21780.00",
        estado: "REGISTRADO",
      },
    ],
    registradoPor: "ana@ejemplo.com",
    registradoEn: "2026-12-12T14:02:00.000Z",
    cobrosVinculados: [],
    enCuentaCorriente: false,
    sinCobroVinculado: false,
    completadoPor: null,
    completadoEn: null,
    anuladoPor: null,
    anuladoEn: null,
    reemplazaA: null,
    ...parcial,
  });

describe("el detalle de un comprobante cargado", () => {
  it("un solo h1 con el tipo y número; fecha, cliente, sucursal, total y medio de pago; conceptos, notas e historia; sin botones", async () => {
    mundo.detalle = unDetalle();
    const marcado = await detalle(C1);
    expect(mundo.detallesPedidos).toEqual([C1]);
    expect(h1(marcado)).toEqual(["Factura A 00003-00000430"]);
    for (const texto of [
      "Fecha",
      "12/12/2026",
      "Cliente",
      "Distribuidora Sur S.R.L.",
      "Sucursal",
      "Centro",
      "Total",
      "$ 217.800,00",
      "Medio de pago",
      "Efectivo",
      "Conceptos",
      "Alojamiento · 21 %",
      "$ 180.000,00",
      "Notas sobre esta factura",
      "Nota de crédito A 00003-00000012",
      "-$ 21.780,00",
      "Historia",
      "Registrado por ana@ejemplo.com · 12/12/2026 11:02",
    ]) {
      expect(marcado, texto).toContain(texto);
    }
    expect(delContenido(marcado)).not.toContain("<button");
    expect(marcado).not.toContain("Volver");
    expect(marcado).not.toContain("Cobros vinculados");
  });

  it("«Cobros vinculados»: cada cobro con lo que cubre, el medio sale de ellos; «Elegir cobros» con su permiso y «Desvincular» con el de corregir", async () => {
    const cobro = {
      cobroId: C2,
      tipo: "TICKET",
      ticketNumero: 1842,
      caja: "Caja 1",
      registradoEn: "2026-12-12T14:30:00.000Z",
      medioTipo: "EFECTIVO",
      medioNombre: "Efectivo de recepción",
      importe: "150000.00",
      importeCubierto: "150000.00",
      disponible: "150000.00",
    };
    mundo.detalle = unDetalle({ cobrosVinculados: [cobro] });
    mundo.acciones = ["ventas_cargadas.ver", "ventas_cargadas.vincular_cobros"];
    const operador = await detalle(C1);
    for (const texto of [
      "Cobros vinculados",
      "Ticket 1842 · Caja 1 · 12/12/2026 11:30",
      "Efectivo de recepción",
      "Suma de cobros: $ 150.000,00",
      "Diferencia: $ 67.800,00",
      "Elegir cobros",
    ]) {
      expect(operador, texto).toContain(texto);
    }
    expect(operador).not.toContain("Desvincular");
    mundo.acciones = ["ventas_cargadas.ver", "ventas_cargadas.corregir"];
    const gerente = await detalle(C1);
    expect(gerente).toContain("Desvincular");
    expect(gerente).not.toContain("Elegir cobros");
  });

  it("el único cobro de una factura cuyo medio sale de él no se desvincula: se corrige la factura", async () => {
    const cobro = {
      cobroId: C2,
      tipo: "INGRESO_DE_DINERO",
      ticketNumero: null,
      caja: "Caja 1",
      registradoEn: "2026-12-12T14:30:00.000Z",
      medioTipo: "EFECTIVO",
      medioNombre: null,
      importe: "217800.00",
      importeCubierto: "217800.00",
      disponible: "217800.00",
    };
    mundo.detalle = unDetalle({ cobrosVinculados: [cobro], medioDePago: null });
    mundo.acciones = ["ventas_cargadas.ver", "ventas_cargadas.corregir"];
    const marcado = await detalle(C1);
    expect(marcado).toContain("Para cambiar el único cobro, corregí la factura.");
    expect(marcado).not.toContain(">Desvincular<");
  });

  it("en una nota de crédito no se ofrecen cobros; en la cuenta corriente no se ofrece «Elegir cobros»", async () => {
    mundo.acciones = [
      "ventas_cargadas.ver",
      "ventas_cargadas.vincular_cobros",
      "ventas_cargadas.corregir",
    ];
    mundo.detalle = unDetalle({ clase: "NOTA_DE_CREDITO", tipo: "NOTA_CREDITO_A" });
    const nota = await detalle(C1);
    expect(nota).not.toContain("Cobros vinculados");
    expect(nota).not.toContain("Elegir cobros");
    mundo.detalle = unDetalle({ enCuentaCorriente: true, sinCobroVinculado: true });
    const aCuenta = await detalle(C1);
    expect(aCuenta).toContain("Sin cobro vinculado");
    expect(aCuenta).not.toContain("Elegir cobros");
  });

  it("un tique o una factura T muestran solo el total: sin conceptos ni IVA aunque el comprobante los traiga", async () => {
    mundo.detalle = unDetalle({
      tipo: "TIQUE",
      letra: null,
      tratamiento: "SOLO_TOTAL",
      lineas: [],
      notas: [],
    });
    const marcado = await detalle(C1);
    expect(h1(marcado)).toEqual(["Tique 00003-00000430"]);
    expect(marcado).toContain("$ 217.800,00");
    expect(marcado).not.toContain("Conceptos");
    expect(marcado).not.toContain("Alojamiento");
  });

  it("un comprobante anulado dice «Anulado» y por cuál se reemplazó", async () => {
    mundo.detalle = unDetalle({
      estado: "ANULADO",
      reemplazadaPor: { id: C2, tipo: "FACTURA_A", puntoNumero: 3, numero: 431 },
    });
    const marcado = await detalle(C1);
    expect(marcado).toContain("Anulado");
    expect(marcado).toContain("Reemplazada por la 00003-00000431");
  });

  it("uno que no existe, de otra empresa o de otra sucursal sale con el genérico, sin datos", async () => {
    mundo.detalle = { ok: false, error: errorDeCodigo("VENTA_SIN_EMISION_ACCION_NO_PERMITIDA") };
    const marcado = await detalle(C1);
    expect(marcado).toContain("Esta acción no está permitida");
    expect(marcado).not.toContain("Factura A");
  });
});
