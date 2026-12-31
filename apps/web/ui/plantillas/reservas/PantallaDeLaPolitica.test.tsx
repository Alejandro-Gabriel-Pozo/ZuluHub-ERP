import { errorDeCodigo } from "../../../../../src/capacidades/experiencia/respuesta";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { restaurarConexion, tocar, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { ESPERA_ANTES_DE_CONFIRMAR_MS } from "../../patrones/useEsperaTrasElAviso";
import {
  PantallaDeLaPolitica,
  type PoliticaDeLaPantalla,
  type PropsDePantallaDeLaPolitica,
} from "./PantallaDeLaPolitica.cliente";

/** La política de cancelación en Chromium: lo que viaja, el doble toque, la versión que otra persona cambió y los avisos que dicen qué corregir. */

const SUCURSAL = "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e";
const FABRICA: PoliticaDeLaPantalla = {
  sucursalId: SUCURSAL,
  politicaId: null,
  texto: "",
  tramos: [
    { dias: 2, porcentaje: 100, destino: "RETENCION" },
    { dias: 0, porcentaje: 0, destino: "RETENCION" },
  ],
  diasMaximos: 365,
  tramosMaximos: 12,
  largoMaximoDelTexto: 2000,
};
const NUEVA = "1f2e3d4c-5b6a-4978-8a9b-0c1d2e3f4a5b";

afterEach(async () => {
  restaurarConexion();
  await page.viewport(390, 844);
});

const pantalla = (props: Partial<PropsDePantallaDeLaPolitica> = {}) => (
  <PantallaDeLaPolitica
    inicial={FABRICA}
    guardar={() => Promise.resolve({ ok: true, dato: { politicaId: NUEVA } })}
    ver={() => Promise.resolve({ ok: true, dato: FABRICA })}
    esperaEntreVerificacionesMs={20}
    {...props}
  />
);
const guardarBoton = () => page.getByRole("button", { name: "Guardar" });
const dias = (n: number) => page.getByRole("textbox", { name: "Días antes de la entrada" }).nth(n);

describe("política de cancelación", () => {
  it("precarga la de fábrica sin guardar nada; un triple toque es un solo guardado, con la versión que veía", async () => {
    const pedidos: unknown[] = [];
    await render(
      pantalla({
        guardar: (p) => {
          pedidos.push(p);
          return Promise.resolve({ ok: true, dato: { politicaId: NUEVA } });
        },
      }),
    );
    expect(pedidos).toHaveLength(0);
    await expect.element(dias(0)).toHaveValue("2");
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    tocar(guardarBoton());
    tocar(guardarBoton());
    tocar(guardarBoton());
    await expect.element(page.getByText("Guardado")).toBeVisible();
    expect(pedidos).toHaveLength(1);
    const { clave, ...pedido } = pedidos[0] as Record<string, unknown>;
    expect(clave).toEqual(expect.any(String));
    expect(pedido).toEqual({
      anteriorId: null,
      sucursalId: SUCURSAL,
      texto: "",
      tramos: FABRICA.tramos,
    });
  });

  it("si otra persona la cambió, muestra la vigente sin borrar lo escrito, ignora el segundo toque y deja volver a guardar", async () => {
    const vigente: PoliticaDeLaPantalla = {
      ...FABRICA,
      politicaId: NUEVA,
      texto: "La de otra persona",
      tramos: [{ dias: 7, porcentaje: 50, destino: "A_FAVOR" }],
    };
    const pedidos: Record<string, unknown>[] = [];
    await render(
      pantalla({
        ver: () => Promise.resolve({ ok: true, dato: vigente }),
        guardar: (p) => {
          pedidos.push(p as Record<string, unknown>);
          return Promise.resolve(
            pedidos.length === 1
              ? { ok: false, error: errorDeCodigo("RESERVAS_POLITICA_CAMBIO") }
              : { ok: true, dato: { politicaId: NUEVA } },
          );
        },
      }),
    );
    await userEvent.fill(dias(0), "9");
    await userEvent.click(guardarBoton());
    await expect.element(page.getByText(/Otra persona cambió la política/)).toBeVisible();
    tocar(guardarBoton());
    expect(pedidos).toHaveLength(1);
    await expect.element(dias(0)).toHaveValue("9");
    await expect.element(page.getByText(/Días antes de la entrada: 7 /)).toBeVisible();
    await expect.element(page.getByText(/Texto para mostrar: La de otra persona/)).toBeVisible();
    await new Promise((listo) => setTimeout(listo, ESPERA_ANTES_DE_CONFIRMAR_MS + 50));
    await userEvent.click(guardarBoton());
    await vi.waitFor(() => expect(pedidos).toHaveLength(2));
    expect(pedidos[1]?.["anteriorId"]).toBe(NUEVA);
    expect(pedidos[1]?.["clave"]).not.toBe(pedidos[0]?.["clave"]);
  });

  it.each([
    [390, 16],
    [360, 16],
    [360, 28],
  ])(
    "a %i px con letra de %i no desborda y no tiene fallas de accesibilidad",
    async (ancho, letra) => {
      document.documentElement.style.fontSize = `${String(letra)}px`;
      await page.viewport(ancho, 3000);
      try {
        await render(pantalla());
        await expect.element(guardarBoton()).toBeVisible();
        expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(ancho);
        expect(await violacionesDeAccesibilidad()).toEqual([]);
      } finally {
        document.documentElement.style.fontSize = "";
      }
    },
  );

  it("dice qué corregir y no manda nada: tramos repetidos, porcentaje de más y un carácter no admitido", async () => {
    const guardar = vi.fn(() =>
      Promise.resolve({ ok: true as const, dato: { politicaId: NUEVA } }),
    );
    await render(pantalla({ guardar }));
    await userEvent.fill(dias(1), "2");
    await userEvent.fill(
      page.getByRole("textbox", { name: "Porcentaje que se devuelve" }).nth(0),
      "150",
    );
    await userEvent.fill(page.getByRole("textbox", { name: "Texto para mostrar" }), "<x>");
    await userEvent.click(guardarBoton());
    await expect.element(page.getByText(/Hay dos tramos con los mismos días/)).toBeVisible();
    await expect.element(page.getByText("Poné un porcentaje entero, entre 0 y 100.")).toBeVisible();
    await expect.element(page.getByText(/carácter que no se admite/)).toBeVisible();
    expect(guardar).not.toHaveBeenCalled();
  });
});
