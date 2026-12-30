import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import type { CobroPreparado } from "../cobrar/modelo-de-cobro";
import { armarLosTextosDeImprimir } from "../../patrones/papel/textos-de-imprimir";
import { textosDeCobrar } from "../cobrar/textos-de-cobrar";
import { textosDeDividirEnElCobro } from "../cobrar/textos-de-dividir-en-el-cobro";
import { CobroDeLaMesa } from "./CobroDeLaMesa.cliente";

/** Cobrar una mesa sin la caja lista (DEC-PAN-138): «Cobrar» queda apagado y la pantalla dice por qué y qué hacer, con los textos de la venta rápida. */
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const nunca = () => Promise.reject(new Error("no se llama"));
const CAMBIO = "La cuenta cambió desde que se imprimió. Imprimila de nuevo antes de cobrar.";
const registrar = (cambioDesdeQueSeImprimio: boolean) =>
  vi.fn(() => Promise.resolve({ ok: true as const, dato: { cambioDesdeQueSeImprimio } }));

const imprimirCuenta = vi.fn((): Promise<unknown> => Promise.reject(new Error("sin red")));
const MOTIVO = "Pedí a alguien con el permiso «Imprimir».";

async function mesa(
  preparado: CobroPreparado,
  rutaParaAbrirLaCaja: string | null,
  registrarMostrada = registrar(false),
  motivo: string | null = null,
) {
  await render(
    <CobroDeLaMesa
      quien="persona-1"
      mesaId="mesa-1"
      cuentaId="cuenta-1"
      total={{ moneda: "ARS", monto: "800.00" }}
      preparado={preparado}
      textos={textosDeCobrar()}
      textosDeDividir={textosDeDividirEnElCobro()}
      rutaParaAbrirLaCaja={rutaParaAbrirLaCaja}
      avisoDeCambio={CAMBIO}
      textoImprimirCuenta="Imprimir cuenta"
      motivoSinImprimir={motivo}
      impresion={{
        imprimirCuenta: imprimirCuenta as never,
        textos: armarLosTextosDeImprimir(),
        acciones: { imprimir: nunca, reimprimir: nunca, declarar: nunca, papel: nunca },
        puede: motivo === null,
        configurarImpresoras: null,
      }}
      acciones={{ cobrar: nunca, anular: nunca, imprimir: nunca, registrarMostrada }}
    />,
  );
}

const cobrar = () => page.getByRole("button", { name: "Cobrar", exact: true });

describe("CobroDeLaMesa sin la caja lista", () => {
  it("sin caja abierta: «Abrí la caja para cobrar» con «Abrir caja», y «Cobrar» apagado", async () => {
    await mesa({ estado: "ABRIR_LA_CAJA" }, "/caja");
    await expect.element(page.getByText("Abrí la caja para cobrar")).toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "Abrir caja" }))
      .toHaveAttribute("href", "/caja");
    await expect.element(cobrar()).toBeDisabled();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("con la caja abierta no hay aviso", async () => {
    await mesa(
      { estado: "LISTO", cajaId: "caja-1", opciones: { medios: [], marcasDeTarjeta: [] } },
      "/caja",
    );
    await expect.element(cobrar()).toBeInTheDocument();
    await expect.element(page.getByText("Abrí la caja para cobrar")).not.toBeInTheDocument();
    await expect.element(page.getByRole("link", { name: "Abrir caja" })).not.toBeInTheDocument();
  });

  it("quien no puede abrir la caja ve el aviso sin el enlace", async () => {
    await mesa({ estado: "ABRIR_LA_CAJA" }, null);
    await expect.element(page.getByText("Abrí la caja para cobrar")).toBeVisible();
    await expect.element(page.getByRole("link", { name: "Abrir caja" })).not.toBeInTheDocument();
  });

  it("sin ninguna caja creada lo dice; con el día en cierre o sin permiso, el genérico", async () => {
    await mesa({ estado: "SIN_CAJA_CREADA" }, null);
    await expect.element(page.getByText("Todavía no hay una caja en esta sucursal.")).toBeVisible();
    await mesa({ estado: "NO_PERMITIDO", jornadaAbierta: false }, null);
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
    await expect.element(cobrar().last()).toBeDisabled();
  });
});

describe("CobroDeLaMesa: la cuenta mostrada", () => {
  const LISTO = {
    estado: "LISTO",
    cajaId: "caja-1",
    opciones: { medios: [], marcasDeTarjeta: [] },
  } as const;

  it("al abrirse registra la cuenta como mostrada, sin que nadie toque nada", async () => {
    const registrarMostrada = registrar(false);
    await mesa(LISTO, "/caja", registrarMostrada);
    await vi.waitFor(() => {
      expect(registrarMostrada).toHaveBeenCalledWith({ cuentaId: "cuenta-1" });
    });
    await expect.element(page.getByText(CAMBIO)).not.toBeInTheDocument();
  });

  it("si cambió desde que se imprimió, avisa y no traba «Cobrar»", async () => {
    await mesa(LISTO, "/caja", registrar(true));
    await expect.element(page.getByText(CAMBIO)).toBeVisible();
    await expect.element(cobrar()).toBeInTheDocument();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("el aviso ofrece «Imprimir cuenta»; si se corta la red, lo dice", async () => {
    await mesa(LISTO, "/caja", registrar(true));
    await page.getByRole("button", { name: "Imprimir cuenta" }).click();
    await expect
      .element(
        page.getByText(
          "Sin conexión. Lo último que enviaste está sin confirmar. Cuando vuelva, revisá si entró antes de hacerlo de nuevo por otro lado.",
        ),
      )
      .toBeVisible();
    expect(imprimirCuenta).toHaveBeenCalledWith(expect.objectContaining({ cuentaId: "cuenta-1" }));
  });

  it("impresa bien, el aviso se apaga y el botón y su papel quedan; «Cobrar» sigue disponible", async () => {
    imprimirCuenta.mockImplementationOnce(() =>
      Promise.resolve({
        ok: true,
        dato: { precuentaId: "p1", numero: 2, trabajoId: "t1", sinImpresora: true },
      }),
    );
    await mesa(LISTO, "/caja", registrar(true));
    await expect.element(page.getByText(CAMBIO)).toBeVisible();
    await page.getByRole("button", { name: "Imprimir cuenta" }).click();
    await expect.element(page.getByText(CAMBIO)).not.toBeInTheDocument();
    await expect.element(page.getByRole("region", { name: "Imprimir cuenta" })).toBeVisible();
    await expect.element(cobrar()).toBeInTheDocument();
  });

  it("sin permiso para imprimir, el aviso dice a quién pedirlo y no ofrece el botón", async () => {
    await mesa(LISTO, "/caja", registrar(true), MOTIVO);
    await expect.element(page.getByText(MOTIVO, { exact: false })).toBeVisible();
    expect(page.getByRole("button", { name: "Imprimir cuenta" }).elements()).toHaveLength(0);
  });
});
