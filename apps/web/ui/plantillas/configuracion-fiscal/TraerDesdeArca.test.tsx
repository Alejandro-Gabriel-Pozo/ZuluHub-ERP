import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import {
  errorDeCodigo,
  type Respuesta,
} from "../../../../../src/capacidades/experiencia/respuesta";
import { tocar, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { PERMITIDO, enArmazon, legibleYTocable, ventana } from "./ayudas-de-pruebas";
import {
  armarTraerDesdeArca,
  type PuntosDeArcaParaTraerParaLaPantalla,
} from "./modelo-de-traer-desde-arca";
import { TraerDesdeArca } from "./TraerDesdeArca.cliente";

/**
 * «Traer desde ARCA» en Chromium (DEC-FIS-050): una fila por punto de venta de ARCA con su selector de sucursal y «Agregar» (el alta de siempre, con el
 * número de ARCA y un id fijado al abrir: un toque doble o un reintento son UN punto de venta), el vacío, y los mensajes cuando no se pudo preguntar.
 * Las acciones del servidor van simuladas.
 */
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

type Accion = (pedido: unknown) => Promise<Respuesta<unknown>>;
const crear = vi.fn<Accion>();

const EMISOR = "5a5f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b";
const DOS_SUCURSALES = [
  { valor: "s-centro", etiqueta: "Casa central" },
  { valor: "s-plaza", etiqueta: "Sucursal Plaza" },
];

const pantalla = (
  r: PuntosDeArcaParaTraerParaLaPantalla,
  sucursales = DOS_SUCURSALES,
  oferta = PERMITIDO,
) => (
  <TraerDesdeArca
    armado={armarTraerDesdeArca(r)}
    emisorId={EMISOR}
    sucursales={sucursales}
    crear={crear}
    rutaDelCertificado="/configuracion-fiscal/certificado-de-arca"
    oferta={oferta}
  />
);
const HAY_UNO: PuntosDeArcaParaTraerParaLaPantalla = {
  estado: "CONSULTADO",
  paraTraer: [4],
  yaEstan: [2, 3],
};

beforeEach(() => {
  for (const f of [crear, router.push, router.refresh]) f.mockReset();
});
afterEach(async () => {
  await page.viewport(390, 844);
});

const agregar = () => page.getByRole("button", { name: "Agregar" }).first();

describe("traer desde ARCA: lo que se ve", () => {
  it.each([390, 1280])(
    "a %i px: sin violaciones como página, legible y tocable, sin desborde lateral",
    async (ancho) => {
      await ventana(ancho);
      await render(enArmazon("Traer desde ARCA", pantalla(HAY_UNO)));
      expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
      legibleYTocable();
      await expect.element(page.getByText("00004")).toBeVisible();
      await expect
        .element(page.getByText("ARCA tiene estos puntos de venta", { exact: false }))
        .toBeVisible();
      await expect
        .element(page.getByText("Ya están en Pedernal: 00002, 00003 (no se listan)."))
        .toBeVisible();
    },
  );

  it("sin nada para traer: el vacío y el aviso, sin botón Agregar", async () => {
    await render(pantalla({ estado: "CONSULTADO", paraTraer: [], yaEstan: [] }));
    await expect
      .element(
        page.getByText("ARCA no tiene otros puntos de venta para facturar por web services."),
      )
      .toBeVisible();
    expect(page.getByRole("button", { name: "Agregar" }).elements()).toHaveLength(0);
  });

  it("sin certificado: el mensaje aprobado, «Cargar certificado» y «Revisar de nuevo»", async () => {
    await render(pantalla({ estado: "SIN_CONSULTAR", motivo: "CERTIFICADO_FALTANTE" }));
    await expect.element(page.getByText("Falta cargar")).toBeVisible();
    tocar(page.getByRole("button", { name: "Cargar certificado" }));
    expect(router.push).toHaveBeenCalledWith("/configuracion-fiscal/certificado-de-arca");
    tocar(page.getByRole("button", { name: "Revisar de nuevo" }));
    expect(router.refresh).toHaveBeenCalled();
  });

  it("ARCA no responde: el mensaje y «Revisar de nuevo», sin «Cargar certificado»", async () => {
    await render(pantalla({ estado: "SIN_CONSULTAR", motivo: "ARCA_NO_RESPONDE" }));
    await expect.element(page.getByText("ARCA no está disponible", { exact: false })).toBeVisible();
    expect(page.getByRole("button", { name: "Cargar certificado" }).elements()).toHaveLength(0);
    await expect.element(page.getByRole("button", { name: "Revisar de nuevo" })).toBeVisible();
  });
});

describe("traer desde ARCA: «Agregar»", () => {
  it("con varias sucursales, apagado hasta elegir una", async () => {
    await render(pantalla(HAY_UNO));
    await expect.element(agregar()).toBeDisabled();
    await page.getByRole("combobox", { name: "Sucursal" }).selectOptions("s-plaza");
    await expect.element(agregar()).toBeEnabled();
  });

  it("con una sola sucursal abierta, ya viene elegida", async () => {
    await render(pantalla(HAY_UNO, [{ valor: "s-centro", etiqueta: "Casa central" }]));
    await expect.element(agregar()).toBeEnabled();
  });

  it("manda el id, el emisor, la sucursal y el número UNA vez aunque se toque tres veces, y recarga", async () => {
    crear.mockResolvedValue({ ok: true, dato: {} });
    await render(pantalla(HAY_UNO));
    await page.getByRole("combobox", { name: "Sucursal" }).selectOptions("s-plaza");
    const boton = agregar();
    tocar(boton);
    tocar(boton);
    tocar(boton);
    await vi.waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(crear).toHaveBeenCalledTimes(1);
    const pedido = crear.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(Object.keys(pedido).sort()).toEqual(["emisorId", "id", "numero", "sucursalId"]);
    expect(pedido).toMatchObject({ emisorId: EMISOR, sucursalId: "s-plaza", numero: 4 });
    expect(String(pedido["id"])).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("si el servidor rechaza, dice por qué con el texto del catálogo y no recarga", async () => {
    crear.mockResolvedValue({ ok: false, error: errorDeCodigo("FISCAL_PUNTO_DE_VENTA_DUPLICADO") });
    await render(pantalla(HAY_UNO, [{ valor: "s-centro", etiqueta: "Casa central" }]));
    tocar(agregar());
    await vi.waitFor(() => expect(crear).toHaveBeenCalledTimes(1));
    expect(router.refresh).not.toHaveBeenCalled();
    expect(document.body.textContent).not.toContain("FISCAL_PUNTO_DE_VENTA_DUPLICADO");
  });

  it("la red se corta: reintenta el MISMO pedido (mismo id)", async () => {
    crear
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce({ ok: true, dato: {} });
    await render(pantalla(HAY_UNO, [{ valor: "s-centro", etiqueta: "Casa central" }]));
    tocar(agregar());
    await vi.waitFor(() => expect(crear).toHaveBeenCalledTimes(2), { timeout: 5000 });
    expect(crear.mock.calls[1]).toEqual(crear.mock.calls[0]);
  });

  it("sin permiso: «Agregar» apagado con su motivo, y tocarlo no envía", async () => {
    await render(
      pantalla(HAY_UNO, [{ valor: "s-centro", etiqueta: "Casa central" }], {
        permitida: false,
        motivo: "Sin permiso.",
      }),
    );
    await expect.element(agregar()).toBeDisabled();
    await expect.element(page.getByText("Sin permiso.")).toBeVisible();
    tocar(agregar());
    expect(crear).not.toHaveBeenCalled();
  });
});
