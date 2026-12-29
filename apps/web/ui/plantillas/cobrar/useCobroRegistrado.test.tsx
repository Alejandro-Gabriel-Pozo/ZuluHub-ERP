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
const VENTA = { numero: 7, habitacion: null, ejemplarId: "e1" } as unknown as VentaRegistrada;
const CLAVE = "pedernal:cobro-mandado:prueba";

function Pantalla({
  preguntar,
  soloLaCuenta,
  recarga = true,
}: Readonly<{ preguntar: PreguntarPorLaVenta; soloLaCuenta?: string; recarga?: boolean }>) {
  const { recuperado, buscando, noFigura, registro } = useCobroRegistrado("prueba", preguntar, {
    esperasMs: [0, 20, 20],
    soloLaCuenta,
    esRecarga: () => recarga,
  });
  useOlvidarAlSalirDelResultado(recuperado !== null, registro);
  return (
    <p>
      {recuperado === null
        ? buscando
          ? "buscando"
          : noFigura
            ? "no figura"
            : "nada"
        : `ticket ${String(recuperado.venta.numero)} vuelto ${recuperado.vuelto}`}
    </p>
  );
}

const anotado = (otro: Readonly<{ ejemplarId?: string; visto?: boolean }> = {}) =>
  sessionStorage.setItem(
    CLAVE,
    JSON.stringify({ cuentaId: "c1", ejemplarId: "e1", vuelto: "200.00", ...otro }),
  );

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

  it("VUELTO: si el cobro que quedó es de otro envío (otra pestaña), no se muestra el vuelto de este", async () => {
    anotado({ ejemplarId: "otro-envio" });
    await render(<Pantalla preguntar={() => Promise.resolve({ ok: true, dato: VENTA })} />);
    await expect.element(page.getByText("ticket 7 vuelto 0.00")).toBeVisible();
  });

  it("un resultado YA VISTO solo vuelve al recargar; entrando de nuevo por el menú, no, y se olvida", async () => {
    anotado({ visto: true });
    const preguntar = vi.fn<PreguntarPorLaVenta>(() => Promise.resolve({ ok: true, dato: VENTA }));
    await render(<Pantalla preguntar={preguntar} recarga={false} />);
    await expect.element(page.getByText("nada")).toBeVisible();
    expect(preguntar).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(CLAVE)).toBeNull();
  });

  it("un envío SIN respuesta se recupera siempre, también entrando por el menú", async () => {
    anotado();
    await render(
      <Pantalla preguntar={() => Promise.resolve({ ok: true, dato: VENTA })} recarga={false} />,
    );
    await expect.element(page.getByText("ticket 7 vuelto 200.00")).toBeVisible();
  });

  it("el pedido no llegó: queda dicho que no figura; si llega después, se muestra el ticket y ya no", async () => {
    anotado();
    await render(<Pantalla preguntar={() => Promise.resolve({ ok: true, dato: null })} />);
    await expect.element(page.getByText("no figura")).toBeVisible();
  });
});
