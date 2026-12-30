import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import type { PreguntarPorLaVenta, VentaRegistrada } from "../cobrar/useCobroRegistrado.cliente";
import { textosDeCobrar } from "../cobrar/textos-de-cobrar";
import { textosDeLaVenta } from "./modelo-de-venta-rapida";
import { VentaRapidaConRecuperacion } from "./VentaRapidaConRecuperacion.cliente";

const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

/**
 * La venta rápida recargada con un cobro sin respuesta (DEC-VEN-167). Previene: que la pantalla quede vacía y se cobre dos veces, o que diga que no figura un cobro que sí está.
 */
const AVISO = "El último cobro no figura. Antes de cobrar de nuevo, revisalo en Tickets del día.";
const NO_SE_PUDO = "No se pudo revisar si entró. Probá de nuevo cuando haya conexión.";
const CLAVE = "pedernal:cobro-mandado:yo:mostrador";
const VENTA: VentaRegistrada = {
  ticketId: "t1",
  ejemplarId: "e1",
  numero: 7,
  estado: "COBRADO",
  total: { moneda: "ARS", monto: "800.00" },
  cobros: [],
  aCuenta: false,
  habitacion: null,
  mesa: null,
};

const anotado = () =>
  sessionStorage.setItem(
    CLAVE,
    JSON.stringify({ cuentaId: "c1", ejemplarId: "e1", vuelto: "0.00" }),
  );

const dibujar = (preguntar: PreguntarPorLaVenta) =>
  render(
    <VentaRapidaConRecuperacion
      quien="yo"
      preguntar={preguntar}
      esperasMs={[0, 200, 200]}
      secciones={[]}
      productos={[]}
      textos={textosDeLaVenta()}
      cotizar={vi.fn()}
      cobro={{
        preparado: {
          estado: "LISTO",
          cajaId: "caja-1",
          opciones: { medios: [], marcasDeTarjeta: [] },
        },
        textos: textosDeCobrar(),
        cobrar: vi.fn(),
        anular: vi.fn(),
        imprimir: vi.fn(),
        rutaParaAbrirLaCaja: null,
      }}
    />,
  );

afterEach(async () => {
  // Se desmonta acá y se deja pasar una vuelta: salir de un resultado olvida lo anotado en diferido, y no tiene que borrar lo de la prueba siguiente.
  await cleanup();
  await new Promise((listo) => setTimeout(listo, 10));
  sessionStorage.clear();
});

describe("venta rápida con un cobro sin respuesta", () => {
  it("el pedido no llegó: lo dice y lleva a «Tickets del día»; es accesible", async () => {
    anotado();
    await dibujar(() => Promise.resolve({ ok: true, dato: null }));
    await expect.element(page.getByText(AVISO)).toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "Tickets del día" }))
      .toHaveAttribute("href", "/ventas/tickets-del-dia");
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("el pedido llega tarde: muestra el ticket y el aviso desaparece", async () => {
    anotado();
    let veces = 0;
    await dibujar(() => Promise.resolve({ ok: true, dato: ++veces < 3 ? null : VENTA }));
    await expect.element(page.getByText("Ticket N.º 7")).toBeVisible();
    await expect.element(page.getByText(AVISO)).not.toBeInTheDocument();
  });

  it("si la consulta no contesta, lo dice, no afirma que no figura y «Reintentar» vuelve a preguntar", async () => {
    anotado();
    let hayRed = false;
    const preguntar = vi.fn<PreguntarPorLaVenta>(() =>
      hayRed ? Promise.resolve({ ok: true, dato: VENTA }) : Promise.reject(new Error("sin red")),
    );
    await dibujar(preguntar);
    await vi.waitFor(() => {
      expect(preguntar).toHaveBeenCalledTimes(3);
    });
    await expect.element(page.getByText(NO_SE_PUDO)).toBeVisible();
    await expect.element(page.getByText(AVISO)).not.toBeInTheDocument();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    hayRed = true;
    await page.getByRole("button", { name: "Reintentar" }).click();
    await expect.element(page.getByText("Ticket N.º 7")).toBeVisible();
    await expect.element(page.getByText(NO_SE_PUDO)).not.toBeInTheDocument();
  });
});
