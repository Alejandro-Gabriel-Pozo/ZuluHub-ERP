import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import {
  useCobroRegistrado,
  useOlvidarAlSalirDelResultado,
  type PreguntarPorLaVenta,
  type VentaRegistrada,
} from "./useCobroRegistrado.cliente";

/**
 * Lo que sobrevive a una recarga (DEC-VEN-165). «Recargar» es volver a montar con el mismo almacenamiento de la pestaña. Previene: que un cobro registrado no se muestre (y se vuelva a cobrar),
 * que un pedido que llega tarde se pierda, o que un resultado ya cerrado reaparezca.
 */
const VENTA = { numero: 7, habitacion: null } as unknown as VentaRegistrada;
const CLAVE = "pedernal:cobro-mandado:prueba";

function Pantalla({
  preguntar,
  soloLaCuenta,
}: Readonly<{ preguntar: PreguntarPorLaVenta; soloLaCuenta?: string }>) {
  const { recuperado, buscando, registro } = useCobroRegistrado("prueba", preguntar, {
    esperasMs: [0, 20, 20],
    soloLaCuenta,
  });
  useOlvidarAlSalirDelResultado(recuperado !== null, registro);
  return (
    <p>
      {recuperado === null
        ? buscando
          ? "buscando"
          : "nada"
        : `ticket ${String(recuperado.venta.numero)} vuelto ${recuperado.vuelto}`}
    </p>
  );
}

const anotado = () =>
  sessionStorage.setItem(CLAVE, JSON.stringify({ cuentaId: "c1", vuelto: "200.00" }));

afterEach(() => {
  sessionStorage.clear();
});

describe("el cobro que sobrevive a la recarga", () => {
  it("pregunta por la cuenta anotada y muestra la venta con su vuelto; al salir del resultado lo olvida", async () => {
    anotado();
    const preguntar = vi.fn<PreguntarPorLaVenta>(() => Promise.resolve({ ok: true, dato: VENTA }));
    const vista = await render(<Pantalla preguntar={preguntar} />);
    await expect.element(page.getByText("ticket 7 vuelto 200.00")).toBeVisible();
    expect(preguntar).toHaveBeenCalledWith({ cuentaId: "c1" });
    expect(sessionStorage.getItem(CLAVE)).not.toBeNull();
    await vista.unmount();
    await vi.waitFor(() => {
      expect(sessionStorage.getItem(CLAVE)).toBeNull();
    });
  });

  it("si todavía no figura, vuelve a preguntar (el pedido puede llegar tarde) y no olvida lo anotado", async () => {
    anotado();
    let veces = 0;
    const preguntar = vi.fn<PreguntarPorLaVenta>(() => {
      veces += 1;
      if (veces === 1) return Promise.reject(new Error("red cortada"));
      return Promise.resolve({ ok: true, dato: veces === 2 ? null : VENTA });
    });
    await render(<Pantalla preguntar={preguntar} />);
    await expect.element(page.getByText("ticket 7 vuelto 200.00")).toBeVisible();
    expect(preguntar).toHaveBeenCalledTimes(3);
  });

  it("sin nada anotado, o anotada otra cuenta, no pregunta", async () => {
    const preguntar = vi.fn<PreguntarPorLaVenta>();
    const vacio = await render(<Pantalla preguntar={preguntar} />);
    await expect.element(page.getByText("nada")).toBeVisible();
    await vacio.unmount();
    anotado();
    await render(<Pantalla preguntar={preguntar} soloLaCuenta="otra" />);
    await expect.element(page.getByText("nada")).toBeVisible();
    expect(preguntar).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(CLAVE)).not.toBeNull();
  });
});
