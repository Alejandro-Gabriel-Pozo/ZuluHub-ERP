import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import {
  errorDeCodigo,
  type Respuesta,
} from "../../../../../src/capacidades/experiencia/respuesta";
import type { DiagnosticoDeActivacionParaLaPantalla } from "../../../../../src/composicion/facturacion-web";
import { tocar, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { PERMITIDO, enArmazon, legibleYTocable, ventana } from "./ayudas-de-pruebas";
import { ActivarFacturacion } from "./ActivarFacturacion.cliente";
import { armarActivarFacturacion } from "./modelo-de-activar-facturacion";

/**
 * «Activar facturación» en Chromium (DEC-FIS-049): los tres pasos, la primera falla abierta con su ruta, «Revisar de nuevo» (pide la pantalla
 * otra vez, sin enviar nada), «Copiar», «Cargar certificado», «Usar {número}» (un solo envío aunque se toque tres veces) y «Pasar a producción»
 * apagado hasta que los tres pasos estén listos. Las acciones del servidor van simuladas.
 */
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

type Accion = (pedido: unknown) => Promise<Respuesta<unknown>>;
const editar = vi.fn<Accion>();
const cambiarAmbiente = vi.fn<Accion>();
const escribir = vi.fn<(t: string) => Promise<void>>();

const PUNTO = { id: "0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b", version: 7 };
const RUTAS = {
  certificado: "/configuracion-fiscal/certificado-de-arca",
  datosFiscales: "/configuracion-fiscal/datos-fiscales",
  detalle: `/configuracion-fiscal/puntos-de-venta/${PUNTO.id}`,
};

type Paso = DiagnosticoDeActivacionParaLaPantalla["pasos"][number];
const LISTO = (paso: Paso["paso"]): Paso => ({ paso, estado: "LISTO", motivo: null });
const PENDIENTE = (paso: Paso["paso"]): Paso => ({ paso, estado: "PENDIENTE", motivo: null });
const FALLA = (paso: Paso["paso"], motivo: NonNullable<Paso["motivo"]>): Paso => ({
  paso,
  estado: "FALLA",
  motivo,
});
const diag = (
  pasos: readonly [Paso, Paso, Paso],
  cambios: Partial<DiagnosticoDeActivacionParaLaPantalla> = {},
): DiagnosticoDeActivacionParaLaPantalla => ({
  numero: 3,
  pasos,
  arcaNoResponde: false,
  puedePasar: false,
  condicion: "MONOTRIBUTO",
  numerosDeArcaParaUsar: [],
  ...cambios,
});
const NO_FIGURA = diag([
  LISTO("CERTIFICADO"),
  LISTO("SERVICIO"),
  FALLA("PUNTO_DE_VENTA", "NO_FIGURA"),
]);
const EN_ORDEN = diag([LISTO("CERTIFICADO"), LISTO("SERVICIO"), LISTO("PUNTO_DE_VENTA")], {
  puedePasar: true,
});

const pantalla = (d: DiagnosticoDeActivacionParaLaPantalla) => (
  <ActivarFacturacion
    armado={armarActivarFacturacion(d)}
    punto={PUNTO}
    editar={editar}
    cambiarAmbiente={cambiarAmbiente}
    rutas={RUTAS}
    ofertaDePasar={PERMITIDO}
    ofertaDeUsar={PERMITIDO}
  />
);

beforeEach(() => {
  for (const f of [editar, cambiarAmbiente, escribir, router.push, router.refresh]) f.mockReset();
  escribir.mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText: escribir },
    configurable: true,
  });
});
afterEach(async () => {
  await page.viewport(390, 844);
});

const boton = (nombre: string) => page.getByRole("button", { name: nombre }).first();

describe("activar facturación: lo que se ve", () => {
  it.each([390, 1280])(
    "a %i px: sin violaciones como página, legible y tocable, sin desborde lateral",
    async (ancho) => {
      await ventana(ancho);
      await render(enArmazon("Activar facturación", pantalla(NO_FIGURA)));
      expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
      legibleYTocable();
      await expect.element(page.getByText("Servicio de facturación electrónica")).toBeVisible();
      await expect.element(page.getByText("Falta resolver")).toBeVisible();
    },
  );

  it("la falla muestra su mensaje, la ruta en ARCA y el aviso de «Factura en línea»; «Pasar a producción» apagado", async () => {
    await render(pantalla(NO_FIGURA));
    await expect
      .element(
        page.getByText("ARCA no tiene este punto de venta para facturar por web services", {
          exact: false,
        }),
      )
      .toBeVisible();
    await expect.element(page.getByText("En ARCA, con la clave fiscal del titular:")).toBeVisible();
    await expect
      .element(page.getByText("Factura Electrónica - Monotributo - Webservices", { exact: false }))
      .toBeVisible();
    await expect.element(page.getByText("Factura en línea", { exact: false })).toBeVisible();
    await expect.element(boton("Pasar a producción")).toBeDisabled();
  });

  it("con todo en orden, tres «Listo» y «Pasar a producción» activo", async () => {
    await render(pantalla(EN_ORDEN));
    await expect.element(page.getByText("Listo").first()).toBeVisible();
    await expect.element(boton("Pasar a producción")).toBeEnabled();
  });

  it("sin dato de condición, las dos rutas rotuladas", async () => {
    await render(pantalla({ ...NO_FIGURA, condicion: "SIN_DATO" }));
    await expect
      .element(page.getByText("Responsable Monotributo", { exact: false }).first())
      .toBeVisible();
    await expect
      .element(page.getByText("IVA Responsable Inscripto", { exact: false }).first())
      .toBeVisible();
  });
});

describe("activar facturación: los botones", () => {
  it("«Revisar de nuevo» pide la pantalla otra vez y no envía nada", async () => {
    await render(pantalla(NO_FIGURA));
    tocar(boton("Revisar de nuevo"));
    await vi.waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(editar).not.toHaveBeenCalled();
    expect(cambiarAmbiente).not.toHaveBeenCalled();
  });

  it("«Copiar» copia el título, el paso con su mensaje y la ruta", async () => {
    await render(pantalla(NO_FIGURA));
    tocar(boton("Copiar"));
    await vi.waitFor(() => expect(escribir).toHaveBeenCalledTimes(1));
    const copiado = escribir.mock.calls[0]?.[0] ?? "";
    expect(copiado).toContain("Activar facturación");
    expect(copiado).toContain("Punto de venta 00003: ARCA no tiene este punto de venta");
    expect(copiado).toContain("Sistema: Factura Electrónica - Monotributo - Webservices");
  });

  it("«Cargar certificado» lleva a la carga del certificado", async () => {
    await render(
      pantalla(
        diag([
          FALLA("CERTIFICADO", "CERTIFICADO_FALTANTE"),
          PENDIENTE("SERVICIO"),
          PENDIENTE("PUNTO_DE_VENTA"),
        ]),
      ),
    );
    tocar(boton("Cargar certificado"));
    expect(router.push).toHaveBeenCalledWith(RUTAS.certificado);
  });

  it("«Datos fiscales» lleva a corregir la condición", async () => {
    await render(pantalla(NO_FIGURA));
    tocar(boton("Datos fiscales"));
    expect(router.push).toHaveBeenCalledWith(RUTAS.datosFiscales);
  });

  it("«Usar 00004» manda solo el id, la versión y el número UNA vez aunque se toque tres veces, y recarga", async () => {
    editar.mockResolvedValue({ ok: true, dato: {} });
    await render(pantalla({ ...NO_FIGURA, numerosDeArcaParaUsar: [4] }));
    const usar = boton("Usar 00004");
    tocar(usar);
    tocar(usar);
    tocar(usar);
    await vi.waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(editar).toHaveBeenCalledTimes(1);
    expect(editar).toHaveBeenCalledWith({
      puntoDeVentaId: PUNTO.id,
      versionEsperada: 7,
      numero: 4,
    });
  });

  it("si el servidor rechaza «Usar», dice por qué con el texto del catálogo y no recarga", async () => {
    editar.mockResolvedValue({
      ok: false,
      error: errorDeCodigo("FISCAL_PUNTO_DE_VENTA_NUMERO_INMUTABLE"),
    });
    await render(pantalla({ ...NO_FIGURA, numerosDeArcaParaUsar: [4] }));
    tocar(boton("Usar 00004"));
    await vi.waitFor(() => expect(editar).toHaveBeenCalledTimes(1));
    expect(router.refresh).not.toHaveBeenCalled();
    expect(document.body.textContent).not.toContain("FISCAL_PUNTO_DE_VENTA_NUMERO_INMUTABLE");
  });

  it("ARCA no responde: el aviso y «Revisar de nuevo»; «Pasar a producción» apagado", async () => {
    await render(
      pantalla(
        diag([PENDIENTE("CERTIFICADO"), PENDIENTE("SERVICIO"), PENDIENTE("PUNTO_DE_VENTA")], {
          arcaNoResponde: true,
        }),
      ),
    );
    await expect
      .element(page.getByText("ARCA no está disponible en este momento.", { exact: false }))
      .toBeVisible();
    await expect.element(boton("Revisar de nuevo")).toBeEnabled();
    await expect.element(boton("Pasar a producción")).toBeDisabled();
  });
});
