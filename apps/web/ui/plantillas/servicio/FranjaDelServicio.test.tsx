import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { tocar, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { GENERICO } from "../caja/ayudas-de-pruebas";
import { FranjaDelServicio } from "./FranjaDelServicio.cliente";
import { textosDelServicio } from "./textos-del-servicio";

/**
 * La franja «abrir/cerrar el servicio» en Chromium: sin servicio ofrece «Abrir servicio» y con uno abierto «Servicio N · Abierto» con «Cerrar servicio»; el pedido de abrir lleva solo la clave del intento
 * (nunca empresa ni sucursal) y el doble toque es una sola llamada; si cerrar se rechaza por mesas con cuenta abierta las muestra; el rechazo del servidor sale como el genérico. Las acciones van simuladas.
 */
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

beforeEach(() => {
  router.push.mockReset();
  router.refresh.mockReset();
});

const SERVICIO = {
  servicioId: "11111111-1111-4111-8111-111111111111",
  numero: 2,
  fechaNegocio: "2026-11-30",
  abiertoEn: "2026-11-30T23:30:00.000Z",
  abiertoPor: "gerente@ejemplo.test",
};

function armar() {
  const abrir = vi.fn<(pedido: unknown) => Promise<unknown>>(() =>
    Promise.resolve({ ok: true, dato: { servicioId: "s", yaExistia: false } }),
  );
  const cerrar = vi.fn<(pedido: unknown) => Promise<unknown>>(() =>
    Promise.resolve({ ok: true, dato: { cerrado: true } }),
  );
  const acciones = {
    abrir: abrir as unknown as (p: unknown) => Promise<never>,
    cerrar: cerrar as unknown as (p: unknown) => Promise<never>,
  };
  return { abrir, cerrar, acciones };
}

const franja = (
  acciones: ReturnType<typeof armar>["acciones"],
  servicio: typeof SERVICIO | null,
) => <FranjaDelServicio servicio={servicio} acciones={acciones} textos={textosDelServicio()} />;

describe("franja del servicio", () => {
  it("sin servicio abierto ofrece «Abrir servicio»; con uno abierto dice «Servicio 2», «Abierto» y ofrece «Cerrar servicio»; es accesible", async () => {
    const { acciones } = armar();
    const vista = await render(franja(acciones, null));
    await expect.element(page.getByRole("button", { name: "Abrir servicio" })).toBeVisible();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    await vista.rerender(franja(acciones, SERVICIO));
    await expect.element(page.getByText("Servicio 2")).toBeVisible();
    await expect.element(page.getByText("Abierto")).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Cerrar servicio" })).toBeVisible();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("abrir manda solo la clave del intento; el doble toque es una sola llamada y la pantalla se recarga", async () => {
    const { abrir, acciones } = armar();
    let liberar: () => void = () => undefined;
    abrir.mockImplementation(
      () =>
        new Promise((resolver) => {
          liberar = () => {
            resolver({ ok: true, dato: { servicioId: "s", yaExistia: false } });
          };
        }),
    );
    await render(franja(acciones, null));
    const boton = page.getByRole("button", { name: "Abrir servicio" });
    tocar(boton);
    tocar(boton);
    tocar(boton);
    await vi.waitFor(() => {
      expect(abrir).toHaveBeenCalledTimes(1);
    });
    expect(abrir.mock.calls[0]?.[0]).toEqual({ claveDeIdempotencia: expect.any(String) as string });
    liberar();
    await vi.waitFor(() => {
      expect(router.refresh).toHaveBeenCalledTimes(1);
    });
    expect(abrir).toHaveBeenCalledTimes(1);
  });

  it("cerrar manda el servicio que se ve; si quedan mesas con cuenta abierta las lista y no recarga", async () => {
    const { cerrar, acciones } = armar();
    cerrar.mockResolvedValueOnce({
      ok: true,
      dato: { cerrado: false, mesas: ["Mesa 4", "Mesa 7"] },
    });
    await render(franja(acciones, SERVICIO));
    tocar(page.getByRole("button", { name: "Cerrar servicio" }));
    await expect.element(page.getByText("Mesas con cuenta abierta")).toBeVisible();
    await expect.element(page.getByText("Mesa 4")).toBeVisible();
    await expect.element(page.getByText("Mesa 7")).toBeVisible();
    expect(document.body.textContent).not.toContain("Avisale a quien atiende el salón");
    expect(cerrar.mock.calls[0]?.[0]).toEqual({ servicioId: SERVICIO.servicioId });
    expect(router.refresh).not.toHaveBeenCalled();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("rechazo por mesas abiertas sin ninguna para nombrar (quien cierra no ve el salón): sale solo la frase que dice a quién avisar, sin el encabezado de la lista, y no recarga", async () => {
    await page.viewport(390, 844);
    const { cerrar, acciones } = armar();
    cerrar.mockResolvedValueOnce({ ok: true, dato: { cerrado: false, mesas: [] } });
    await render(franja(acciones, SERVICIO));
    tocar(page.getByRole("button", { name: "Cerrar servicio" }));
    await expect
      .element(page.getByRole("alert"))
      .toHaveTextContent(
        "Hay mesas abiertas. Avisale a quien atiende el salón para que las cobre o las libere.",
      );
    expect(document.body.textContent).not.toContain("Mesas con cuenta abierta");
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
    expect(page.getByRole("listitem").elements()).toHaveLength(0);
    expect(router.refresh).not.toHaveBeenCalled();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("el rechazo del servidor sale como el genérico, sin error técnico", async () => {
    const { cerrar, acciones } = armar();
    cerrar.mockResolvedValueOnce(GENERICO);
    await render(franja(acciones, SERVICIO));
    tocar(page.getByRole("button", { name: "Cerrar servicio" }));
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
    expect(router.refresh).not.toHaveBeenCalled();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });
});

describe.each([390, 1280])("franja del servicio: aire (%i px)", (ancho) => {
  it("no lleva relleno arriba ni a los costados, y sus partes no se pisan", async () => {
    await page.viewport(ancho, 900);
    await render(franja(armar().acciones, SERVICIO));
    const seccion = document.querySelector("section") as HTMLElement;
    const estilo = getComputedStyle(seccion);
    expect([estilo.paddingTop, estilo.paddingLeft, estilo.paddingRight]).toEqual([
      "0px",
      "0px",
      "0px",
    ]);
    expect(seccion.scrollWidth).toBeLessThanOrEqual(seccion.clientWidth);
    await page.viewport(390, 844);
  });
});

describe("franja del servicio en el celular: hasta la línea", () => {
  it("sin avisos, del botón a la línea hay 13 px, y la zona que anuncia sigue existiendo", async () => {
    await page.viewport(390, 844);
    await render(franja(armar().acciones, SERVICIO));
    const seccion = (document.querySelector("section") as HTMLElement).getBoundingClientRect();
    const boton = page.getByRole("button", { name: "Cerrar servicio" }).element();
    expect(Math.round(seccion.bottom - boton.getBoundingClientRect().bottom)).toBe(13);
    const zona = document.querySelector('section > [role="status"]') as HTMLElement;
    expect(zona.getAttribute("aria-live")).toBe("polite");
    expect(getComputedStyle(zona).display).not.toBe("none");
  });
});

describe("franja del servicio en el celular: con un rechazo a la vista", () => {
  it("el aviso queda a 8 px del botón", async () => {
    await page.viewport(390, 844);
    const { cerrar, acciones } = armar();
    cerrar.mockResolvedValueOnce(GENERICO);
    await render(franja(acciones, SERVICIO));
    const boton = page.getByRole("button", { name: "Cerrar servicio" });
    tocar(boton);
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
    const aviso = page
      .getByText("Esta acción no está permitida")
      .element()
      .closest("[data-tono]") as HTMLElement;
    const separacion =
      aviso.getBoundingClientRect().top - boton.element().getBoundingClientRect().bottom;
    expect(Math.round(separacion)).toBe(8);
  });
});

describe("franja del servicio en una pantalla con otra acción principal", () => {
  it("«Abrir servicio» es secundario; sin decirlo, sigue lleno", async () => {
    const { acciones } = armar();
    const boton = page.getByRole("button", { name: "Abrir servicio" });
    const vista = await render(franja(acciones, null));
    await expect.element(boton).toHaveAttribute("data-variante", "primaria");
    await vista.rerender(
      <FranjaDelServicio
        servicio={null}
        acciones={acciones}
        textos={textosDelServicio()}
        conOtraAccionPrincipal
      />,
    );
    await expect.element(boton).toHaveAttribute("data-variante", "secundaria");
  });
});
