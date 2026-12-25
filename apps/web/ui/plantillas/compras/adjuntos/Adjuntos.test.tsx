import { afterEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { violacionesDeAccesibilidad } from "../../../pruebas/ayudas";
import {
  AdjuntosDeLaFactura,
  type PropsDeAdjuntosDeLaFactura,
} from "./AdjuntosDeLaFactura.cliente";
import { textosDeAdjuntos } from "./textos-de-adjuntos";

const router = { refresh: vi.fn(), push: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));

/**
 * La sección «Adjuntos» en Chromium real: un anulado se ve como «Anulado» con quién y por qué y se puede seguir bajando, sin permiso no hay selector ni anular, un doble toque es UNA subida y lo que falla se dice con su salida. Previene: subir o anular dos veces y
 * un error mudo.
 */
const textos = textosDeAdjuntos();
const ADJUNTOS = [
  {
    adjuntoId: "a1",
    nombre: "Factura.pdf",
    registradoEn: "2026-12-24T12:00:00.000Z",
    anulacion: null,
  },
  {
    adjuntoId: "a2",
    nombre: "Equivocado.pdf",
    registradoEn: "2026-12-24T12:00:00.000Z",
    anulacion: {
      por: "ana@hotel.test",
      en: "2026-12-24T13:00:00.000Z",
      motivo: "Se subió por error",
    },
  },
] as const;

const escritura = (props: NonNullable<PropsDeAdjuntosDeLaFactura["escritura"]>) => props;
const conSubida = (
  pedir = vi.fn(() =>
    Promise.resolve({ ok: true as const, dato: { url: "https://almacen.test/x", cabeceras: {} } }),
  ),
  confirmar = vi.fn(() => Promise.resolve({ ok: true as const, dato: null })),
) => ({
  pedir,
  confirmar,
  props: escritura({
    subida: { pedir, confirmar },
    tamanoMaximo: 100,
    aceptar: "application/pdf",
    anular: { a1: () => Promise.resolve({ estado: "INICIAL" as const }) },
  }),
});

const dibujar = (extra: Partial<PropsDeAdjuntosDeLaFactura> = {}) =>
  render(
    <AdjuntosDeLaFactura
      adjuntos={ADJUNTOS}
      textos={textos}
      noPermitido="No está permitido"
      descargar={() => Promise.resolve(null)}
      {...extra}
    />,
  );

const elegir = async (contenido = "hola", nombre = "nuevo.pdf") => {
  await userEvent.upload(
    page.getByLabelText(textos.archivo),
    new File([contenido], nombre, { type: "application/pdf" }),
  );
};

afterEach(() => {
  vi.unstubAllGlobals();
  router.refresh.mockClear();
});

describe("Adjuntos de una factura", () => {
  it("lista vigentes y anulados («Anulado» con quién y por qué), sin violaciones de accesibilidad y sin selector si no puede escribir", async () => {
    const { container } = await dibujar();
    await expect.element(page.getByText("Factura.pdf")).toBeVisible();
    await expect
      .element(page.getByText(/Anulado · ana@hotel\.test · .* · Se subió por error/))
      .toBeVisible();
    expect(page.getByRole("button", { name: textos.descargar }).elements()).toHaveLength(2);
    expect(page.getByLabelText(textos.archivo).elements()).toHaveLength(0);
    expect(page.getByRole("button", { name: textos.anular }).elements()).toHaveLength(0);
    expect(await violacionesDeAccesibilidad(container)).toEqual([]);
  });

  it("sin ningún archivo lo dice", async () => {
    await dibujar({ adjuntos: [] });
    await expect.element(page.getByText(textos.vacio)).toBeVisible();
  });

  it("un anulado no ofrece anular de nuevo", async () => {
    await dibujar({ escritura: conSubida().props });
    expect(page.getByRole("button", { name: textos.anular }).elements()).toHaveLength(1);
  });

  it("un doble toque es UNA subida: pedir, poner en el almacén y confirmar una vez; al terminar vuelve a leer", async () => {
    let soltar: (r: Response) => void = () => undefined;
    const almacen = vi.fn(() => new Promise<Response>((r) => (soltar = r)));
    vi.stubGlobal("fetch", almacen);
    const s = conSubida();
    await dibujar({ escritura: s.props });
    await elegir();
    const boton = page.getByRole("button", { name: textos.subir });
    await boton.click();
    await boton.click({ force: true }).catch(() => undefined);
    await vi.waitFor(() => expect(almacen).toHaveBeenCalledTimes(1));
    soltar(new Response(null, { status: 200 }));
    await vi.waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1));
    expect(s.pedir).toHaveBeenCalledTimes(1);
    expect(s.confirmar).toHaveBeenCalledTimes(1);
  });

  it("si el almacén rechaza, se dice y el reintento usa el MISMO id (no duplica)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(new Response(null, { status: 403 }))),
    );
    const s = conSubida();
    await dibujar({ escritura: s.props });
    await elegir();
    await page.getByRole("button", { name: textos.subir }).click();
    await expect.element(page.getByText(textos.noSePudo)).toBeVisible();
    expect(s.confirmar).not.toHaveBeenCalled();
    await page.getByRole("button", { name: textos.reintentar }).click();
    await vi.waitFor(() => expect(s.pedir).toHaveBeenCalledTimes(2));
    const ids = s.pedir.mock.calls.map((c) => (c as unknown as [{ subidaId: string }])[0].subidaId);
    expect(new Set(ids).size).toBe(1);
  });

  it("un archivo más grande que el máximo se dice sin llamar a nadie", async () => {
    const s = conSubida();
    await dibujar({ escritura: s.props });
    await elegir("x".repeat(101));
    await page.getByRole("button", { name: textos.subir }).click();
    await expect.element(page.getByText(textos.tamanoInvalido)).toBeVisible();
    expect(s.pedir).not.toHaveBeenCalled();
  });

  it("el motivo del servidor se traduce (tope, almacén, no permitido)", async () => {
    for (const [motivo, texto] of [
      ["TOPE", textos.tope],
      ["ALMACEN", textos.almacenNoDisponible],
      ["NO_PERMITIDO", "No está permitido"],
    ] as const) {
      const s = conSubida(vi.fn(() => Promise.resolve({ ok: false as const, motivo })) as never);
      const vista = await dibujar({ escritura: s.props });
      await elegir();
      await page.getByRole("button", { name: textos.subir }).click();
      await expect.element(page.getByText(texto)).toBeVisible();
      await vista.unmount();
    }
  });

  it("si la descarga no se puede, se dice DENTRO de la tarjeta tocada", async () => {
    await dibujar();
    await page.getByRole("button", { name: textos.descargar }).nth(1).click();
    await expect.element(page.getByText(textos.almacenNoDisponible)).toBeVisible();
    const tarjetas = page.getByRole("listitem").elements();
    expect(tarjetas[0]?.textContent).not.toContain(textos.almacenNoDisponible);
    expect(tarjetas[1]?.textContent).toContain(textos.almacenNoDisponible);
  });

  it("a 390 un nombre, un correo y un motivo largos sin espacios no ensanchan la página", async () => {
    await page.viewport(390, 844);
    const largo = "x".repeat(120);
    await dibujar({
      adjuntos: [
        {
          adjuntoId: "a9",
          nombre: `${largo}.pdf`,
          registradoEn: "2026-12-24T12:00:00.000Z",
          anulacion: { por: `${largo}@hotel.test`, en: "2026-12-24T13:00:00.000Z", motivo: largo },
        },
      ],
    });
    await expect.element(page.getByText(`${largo}.pdf`)).toBeVisible();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  });

  it("la hoja de «Anular» dice qué archivo se anula", async () => {
    await dibujar({ escritura: conSubida().props });
    await page.getByRole("button", { name: textos.anular }).click();
    await expect.element(page.getByRole("dialog").getByText("Factura.pdf")).toBeVisible();
  });

  it("tras subir, el foco vuelve al selector de archivo", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(new Response(null, { status: 200 }))),
    );
    await dibujar({ escritura: conSubida().props });
    await elegir();
    await page.getByRole("button", { name: textos.subir }).click();
    await vi.waitFor(() =>
      expect(document.activeElement).toBe(page.getByLabelText(textos.archivo).element()),
    );
  });
});
