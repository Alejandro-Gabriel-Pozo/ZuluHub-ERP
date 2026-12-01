import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { Campo } from "../componentes/Campo";
import { conReinicio, tocar, violacionesDeAccesibilidad } from "../pruebas/ayudas";
import { HojaDeAccionConMotivo, type ResultadoDeHoja } from "./HojaDeAccionConMotivo.cliente";

/**
 * La hoja con motivo (anular una compra, un pago, una recepción; cancelar una orden) en Chromium: el motivo es obligatorio, un doble toque es UN solo envío, dos envíos que se pisan no
 * mandan nada de más, el error del servidor queda en la hoja con el motivo escrito y la ficha de atrás se vuelve a leer, y al cerrar el foco vuelve al botón. La acción va simulada; el servidor decide de verdad.
 */
const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

beforeEach(() => {
  router.refresh.mockReset();
});

const GENERICO = {
  codigo: "COMPRAS_ACCION_NO_PERMITIDA",
  clave: "compras.error.sin_permiso",
  presentacion: "AVISO",
} as never;
const INICIAL: ResultadoDeHoja = { estado: "INICIAL" };
type Accion = (previo: ResultadoDeHoja, datos: FormData) => Promise<ResultadoDeHoja>;
const textos = { cancelar: "Cancelar", cerrar: "Cerrar" };

function hoja(accion: Accion, extra: { sinConexion?: string; conEnlace?: boolean } = {}) {
  return (
    <HojaDeAccionConMotivo
      accion={accion}
      inicial={INICIAL}
      botonDeAbrir="Anular"
      botonDeConfirmar="Confirmar anulación"
      titulo="Anular la compra"
      textos={textos}
      sinConexion={extra.sinConexion}
      accionDelError={extra.conEnlace === true ? () => <a href="/corregir">Corregir</a> : undefined}
      campo={({ valor, alCambiar }) => (
        <Campo
          dato="motivo-de-orden-de-produccion"
          etiqueta="Motivo"
          nombre="motivo"
          valor={valor}
          alCambiar={alCambiar}
        />
      )}
    />
  );
}

/** Una acción que queda colgada hasta que se la libera: así se prueba lo que pasa MIENTRAS envía. */
function accionColgada(resultado: ResultadoDeHoja) {
  const liberar: { ahora: () => void } = { ahora: () => undefined };
  const accion = vi.fn<Accion>(async () => {
    await new Promise<void>((r) => {
      liberar.ahora = r;
    });
    return resultado;
  });
  return { accion, liberar };
}

async function abrirYEscribir(motivo: string) {
  await userEvent.click(page.getByRole("button", { name: "Anular" }));
  const dialogo = page.getByRole("dialog");
  await userEvent.fill(dialogo.getByLabelText("Motivo"), motivo);
  return dialogo;
}

describe("HojaDeAccionConMotivo", () => {
  it("el motivo es obligatorio: sin él la confirmación queda apagada y con él se enciende", async () => {
    await render(hoja(vi.fn<Accion>()));
    await userEvent.click(page.getByRole("button", { name: "Anular" }));
    const dialogo = page.getByRole("dialog");
    await expect.element(dialogo).toBeVisible();
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
    const confirmar = dialogo.getByRole("button", { name: "Confirmar anulación" });
    await expect.element(confirmar).toBeDisabled();
    await userEvent.fill(dialogo.getByLabelText("Motivo"), "   ");
    await expect.element(confirmar).toBeDisabled();
    await userEvent.fill(dialogo.getByLabelText("Motivo"), "Se cargó dos veces");
    await expect.element(confirmar).toBeEnabled();
  });

  it("REPETICIÓN: un doble y un triple toque son UN solo envío, con el motivo", async () => {
    const { accion, liberar } = accionColgada({ estado: "ERROR", error: GENERICO });
    await render(hoja(accion));
    const dialogo = await abrirYEscribir("Se cargó dos veces");
    const confirmar = dialogo.getByRole("button", { name: "Confirmar anulación" });
    tocar(confirmar);
    await expect.element(confirmar).toHaveAttribute("aria-busy", "true");
    tocar(confirmar);
    tocar(confirmar);
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    expect((accion.mock.calls[0]?.[1] as FormData).get("motivo")).toBe("Se cargó dos veces");
    liberar.ahora();
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
    expect(accion).toHaveBeenCalledTimes(1);
  });

  it("CONCURRENCIA: mientras un envío corre no se puede cerrar la hoja (Escape ni «Cancelar» lo pisan) ni se manda otro", async () => {
    const { accion, liberar } = accionColgada({ estado: "ERROR", error: GENERICO });
    await render(hoja(accion));
    const dialogo = await abrirYEscribir("Ya la anuló otra persona");
    tocar(dialogo.getByRole("button", { name: "Confirmar anulación" }));
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    await userEvent.keyboard("{Escape}");
    await expect.element(dialogo).toBeVisible();
    expect(dialogo.getByRole("button", { name: "Cerrar" }).elements()).toHaveLength(0);
    // Otro toque en «Confirmar» desde otro dedo o pestaña de la misma pantalla no abre un segundo envío.
    tocar(dialogo.getByRole("button", { name: "Confirmar anulación" }));
    liberar.ahora();
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
    expect(accion).toHaveBeenCalledTimes(1);
  });

  it("si el servidor rechaza (otra persona actuó antes) el error queda en la hoja, el motivo se conserva tras el reinicio y la ficha de atrás se vuelve a leer", async () => {
    const accion = vi.fn<Accion>(() => Promise.resolve({ estado: "ERROR", error: GENERICO }));
    await render(hoja(accion));
    const dialogo = await abrirYEscribir("Se cargó dos veces");
    const cancelado = await conReinicio(() => {
      tocar(dialogo.getByRole("button", { name: "Confirmar anulación" }));
    });
    expect(cancelado).toBe(true);
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
    await expect.element(dialogo.getByLabelText("Motivo")).toHaveValue("Se cargó dos veces");
    await vi.waitFor(() => expect(router.refresh).toHaveBeenCalled());
    // Reintentar después del error es un envío nuevo, no un duplicado del anterior.
    tocar(dialogo.getByRole("button", { name: "Confirmar anulación" }));
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(2));
  });

  it("el error puede traer una acción al lado (p. ej. «Corregir»)", async () => {
    const accion = vi.fn<Accion>(() => Promise.resolve({ estado: "ERROR", error: GENERICO }));
    await render(hoja(accion, { conEnlace: true }));
    const dialogo = await abrirYEscribir("Ya se consumió");
    tocar(dialogo.getByRole("button", { name: "Confirmar anulación" }));
    await expect.element(page.getByRole("link", { name: "Corregir" })).toBeVisible();
  });

  it("«Cancelar» cierra, borra el motivo y el foco vuelve al botón que abrió la hoja", async () => {
    const accion = vi.fn<Accion>();
    await render(hoja(accion));
    const dialogo = await abrirYEscribir("Lo pensé mejor");
    await userEvent.click(dialogo.getByRole("button", { name: "Cancelar" }));
    await expect.element(dialogo).not.toBeInTheDocument();
    await vi.waitFor(() => expect(document.activeElement?.textContent).toBe("Anular"));
    await userEvent.click(page.getByRole("button", { name: "Anular" }));
    await expect.element(page.getByRole("dialog").getByLabelText("Motivo")).toHaveValue("");
    expect(accion).not.toHaveBeenCalled();
  });

  it("sin conexión la confirmación sale apagada y lo dice; con conexión de nuevo se enciende", async () => {
    const enLinea = vi.spyOn(navigator, "onLine", "get");
    try {
      enLinea.mockReturnValue(false);
      await render(hoja(vi.fn<Accion>(), { sinConexion: "Sin conexión: volvé a intentar." }));
      const dialogo = await abrirYEscribir("Se cargó dos veces");
      window.dispatchEvent(new Event("offline"));
      await expect.element(page.getByText("Sin conexión: volvé a intentar.")).toBeVisible();
      await expect
        .element(dialogo.getByRole("button", { name: "Confirmar anulación" }))
        .toBeDisabled();
      enLinea.mockReturnValue(true);
      window.dispatchEvent(new Event("online"));
      await expect
        .element(dialogo.getByRole("button", { name: "Confirmar anulación" }))
        .toBeEnabled();
    } finally {
      enLinea.mockRestore();
    }
  });
});
