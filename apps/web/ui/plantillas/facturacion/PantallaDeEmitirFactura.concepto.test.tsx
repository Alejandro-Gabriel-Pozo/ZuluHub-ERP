import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { ANCHOS_Y_LETRAS, conAnchoYLetra, sinDesborde } from "../../pruebas/anchos-de-avisos";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import {
  alPaso2,
  boton,
  campo,
  enArmazon,
  escribirRenglon,
  llegarARevisar,
  listo,
  servidorFalso,
} from "../../pruebas/ayudas-de-emision";

/** El concepto de la factura a mano (A-111 C17) en Chromium: por defecto nada cambia; con servicios, el período; lo mal puesto se corrige ahí. */
const HOY = "2027-01-02";
const VENCE = "Vencimiento para el pago";

vi.mock("next/navigation", () => ({
  usePathname: () => "/facturacion/comprobantes/emitir",
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

afterEach(async () => {
  await page.viewport(390, 844);
});

const renglon = () =>
  escribirRenglon(1, { descripcion: "Corte", cantidad: "1", precio: "121", iva: "21" });
const conServicios = async () => {
  await alPaso2();
  await userEvent.selectOptions(campo("Concepto"), "SERVICIOS");
  await renglon();
};
const emitir = async (pedidos: readonly unknown[]) => {
  await userEvent.click(boton("Emitir factura"));
  await vi.waitFor(() => expect(pedidos).toHaveLength(1));
  return pedidos[0] as { concepto: string; servicio: unknown };
};

describe("concepto de la factura a mano", () => {
  it("con «Productos» (por defecto) viaja como siempre: sin fechas, y «Revisar» no suma nada", async () => {
    const { pedidos, emitir: accion } = servidorFalso();
    await render(enArmazon({ hoy: HOY, emitir: accion }));
    await llegarARevisar();
    expect(page.getByRole("region", { name: "Concepto" }).elements()).toHaveLength(0);
    const enviado = await emitir(pedidos);
    expect([enviado.concepto, enviado.servicio]).toEqual(["PRODUCTOS", null]);
  });

  it("ir a servicios y volver a productos no manda fechas; lo escrito sigue al volver", async () => {
    const { pedidos, emitir: accion } = servidorFalso();
    await render(enArmazon({ hoy: HOY, emitir: accion }));
    await conServicios();
    await userEvent.fill(campo("Desde"), "2026-12-01");
    await userEvent.selectOptions(campo("Concepto"), "PRODUCTOS");
    await userEvent.selectOptions(campo("Concepto"), "SERVICIOS");
    await expect.element(campo("Desde")).toHaveValue("2026-12-01");
    await userEvent.selectOptions(campo("Concepto"), "PRODUCTOS");
    await userEvent.click(boton("Siguiente"));
    expect((await emitir(pedidos)).servicio).toBeNull();
  });

  it("con servicios: arrancan en hoy, se revisan antes de emitir y viajan", async () => {
    const { pedidos, emitir: accion } = servidorFalso();
    await render(enArmazon({ hoy: HOY, emitir: accion }));
    await conServicios();
    for (const rotulo of ["Desde", "Hasta", VENCE]) {
      await expect.element(campo(rotulo)).toHaveValue(HOY);
    }
    expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
    await userEvent.click(boton("Siguiente"));
    const resumen = page.getByRole("region", { name: "Concepto" });
    await expect.element(resumen).toBeVisible();
    expect(resumen.element().textContent).toContain("ConceptoServicios");
    expect(resumen.element().textContent).toContain("Vencimiento para el pago: 02/01/2027");
    const enviado = await emitir(pedidos);
    expect([enviado.concepto, enviado.servicio]).toEqual([
      "SERVICIOS",
      { desde: HOY, hasta: HOY, vencimientoDePago: HOY },
    ]);
  });

  it.each([
    ["Desde", "", "Completá las fechas del período."],
    ["Desde", "2027-01-03", "«Desde» no puede ser posterior a «Hasta»."],
    [VENCE, "2027-01-01", "El vencimiento de pago no puede ser anterior a hoy."],
    ["Desde", "0026-12-01", "Revisá el año de la fecha."],
    [VENCE, "9999-01-01", "Revisá el año de la fecha."],
  ])("«%s» = «%s» frena en «Siguiente» con su motivo", async (rotulo, valor, motivo) => {
    await render(enArmazon({ hoy: HOY }));
    await conServicios();
    await userEvent.fill(campo(rotulo), valor);
    await userEvent.click(boton("Siguiente"));
    await expect.element(page.getByText(motivo)).toBeVisible();
    await expect.element(page.getByRole("region", { name: "Renglones" })).toBeVisible();
  });

  it("si el servidor rechaza las fechas (pasó la medianoche) vuelve a los renglones, marca el vencimiento y deja corregir", async () => {
    const { pedidos, emitir: accion } = servidorFalso(
      (n) =>
        Promise.resolve(
          n === 1
            ? {
                ok: false,
                error: {
                  codigo: "FISCAL_FECHAS_DE_SERVICIO_INVALIDAS",
                  clave: "error.fiscal_fechas_de_servicio_invalidas",
                },
              }
            : listo,
        ) as ReturnType<Parameters<typeof servidorFalso>[0] & object>,
    );
    await render(enArmazon({ hoy: HOY, emitir: accion }));
    await conServicios();
    await userEvent.click(boton("Siguiente"));
    await userEvent.click(boton("Emitir factura"));
    await expect
      .element(page.getByText("El vencimiento de pago no puede ser anterior a hoy."))
      .toBeVisible();
    await expect.element(campo(VENCE)).toHaveFocus();
    await userEvent.fill(campo(VENCE), "2027-01-03");
    await userEvent.click(boton("Siguiente"));
    await userEvent.click(boton("Emitir factura"));
    await vi.waitFor(() => expect(pedidos).toHaveLength(2));
  });

  // Se miden los campos NUEVOS: la pantalla ya desbordaba antes con letra 28 y 34 en «Siguiente» (hallazgo aparte, no es de este cambio).
  it.each(ANCHOS_Y_LETRAS)(
    "los campos del concepto entran a %i px con letra %i",
    async (ancho, letra) => {
      await conAnchoYLetra(ancho, letra, async () => {
        await render(enArmazon({ hoy: HOY }));
        await alPaso2();
        await userEvent.selectOptions(campo("Concepto"), "SERVICIOS");
        for (const rotulo of ["Concepto", "Desde", "Hasta", VENCE]) {
          const caja = campo(rotulo).element().getBoundingClientRect();
          expect(caja.left).toBeGreaterThanOrEqual(0);
          expect(caja.right).toBeLessThanOrEqual(ancho);
        }
      });
    },
  );
});
