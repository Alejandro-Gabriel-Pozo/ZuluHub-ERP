import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { restaurarConexion, simularConexion } from "../../pruebas/ayudas";
import { ConFranjaDelArmazon } from "../../patrones/FranjaDelArmazon.cliente";
import { FranjaSinConexion } from "../../patrones/FranjaSinConexion.cliente";
import { useCobroRegistrado, type PreguntarPorLaVenta } from "./useCobroRegistrado.cliente";

/**
 * La franja tras recargar (DEC-VEN-166). Previene: que diga «no se envió nada» con un cobro que puede haber entrado, y que la franja salga dos veces.
 */
const SIN_CONFIRMAR =
  "Sin conexión. Lo último que enviaste está sin confirmar. Cuando vuelva, revisá si entró antes de hacerlo de nuevo por otro lado.";
const NADA = "Sin conexión. Cuando vuelva, podés seguir: no se envió nada.";

function Recargada({
  llave,
  preguntar,
}: Readonly<{ llave: string; preguntar: PreguntarPorLaVenta }>) {
  useCobroRegistrado(llave, preguntar, { esperasMs: [0] });
  return <FranjaSinConexion texto={NADA} />;
}

const anotado = (llave: string, visto = false) =>
  sessionStorage.setItem(
    `pedernal:cobro-mandado:${llave}`,
    JSON.stringify({ cuentaId: "c1", ejemplarId: "e1", vuelto: "0.00", visto }),
  );

afterEach(async () => {
  await cleanup();
  restaurarConexion();
  sessionStorage.clear();
});

describe.each([
  ["venta rápida", "yo:mostrador"],
  ["mesa", "yo:mesa:m1"],
])("%s recargada sin internet", (_donde, llave) => {
  it.each([
    ["la consulta falla", () => Promise.reject(new Error("sin red"))],
    ["no figura", () => Promise.resolve({ ok: true as const, dato: null })],
  ])("%s: la franja dice que está sin confirmar", async (_caso, preguntar) => {
    anotado(llave);
    await render(<Recargada llave={llave} preguntar={preguntar} />);
    simularConexion(false);
    await expect.element(page.getByText(SIN_CONFIRMAR)).toBeVisible();
    await expect.element(page.getByText(NADA)).not.toBeInTheDocument();
  });
});

describe("la franja", () => {
  it("sin nada recordado dice que no se envió nada, y dentro del armazón no se repite", async () => {
    await render(
      <>
        <FranjaSinConexion texto={NADA} />
        <ConFranjaDelArmazon>
          <FranjaSinConexion texto={NADA} />
        </ConFranjaDelArmazon>
      </>,
    );
    simularConexion(false);
    await expect.element(page.getByText(NADA)).toBeVisible();
    expect(page.getByText(NADA).elements()).toHaveLength(1);
  });
});
