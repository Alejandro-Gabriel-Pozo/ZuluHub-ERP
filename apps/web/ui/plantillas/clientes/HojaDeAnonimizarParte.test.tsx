import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { tocar, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { HojaDeAnonimizarParte } from "./HojaDeAnonimizarParte.cliente";
import type { ResultadoParaLaHoja } from "./modelo-de-anonimizar";
import { textosDeAnonimizar } from "./textos-de-anonimizar";

/**
 * La hoja de «Anonimizar» (DEC-CLI-001) en Chromium: pide el motivo (lista cerrada) y la casilla, avisa que no se deshace, un doble toque es UN solo envío, el rechazo muestra UN mensaje por
 * motivo sin ningún código interno y se puede reintentar, y al cerrar el foco vuelve al botón. La acción va simulada: lo que se prueba es la pantalla.
 */
const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

beforeEach(() => {
  router.refresh.mockReset();
});

const GENERICO = {
  codigo: "CLIENTES_ACCION_NO_PERMITIDA",
  clave: "clientes.error.sin_permiso",
  presentacion: "AVISO",
} as never;
type Accion = (previo: ResultadoParaLaHoja | null, datos: FormData) => Promise<ResultadoParaLaHoja>;
const MOTIVOS = ["PEDIDO_DEL_TITULAR", "BAJA_DE_EMPRESA"];

const hoja = (accion: Accion) => (
  <HojaDeAnonimizarParte
    accion={accion}
    motivos={MOTIVOS}
    textos={textosDeAnonimizar({})}
    etiquetaDeCerrar="Cerrar"
  />
);

/** Una acción que queda colgada hasta que se la libera: así se prueba lo que pasa MIENTRAS envía. */
function accionColgada(resultado: ResultadoParaLaHoja) {
  const liberar: { ahora: () => void } = { ahora: () => undefined };
  const accion = vi.fn<Accion>(async () => {
    await new Promise<void>((r) => {
      liberar.ahora = r;
    });
    return resultado;
  });
  return { accion, liberar };
}

const abrir = async () => {
  await userEvent.click(page.getByRole("button", { name: "Anonimizar" }));
  return page.getByRole("dialog");
};

describe("HojaDeAnonimizarParte", () => {
  it("abre con el aviso de que no se puede deshacer, los dos motivos y la casilla; accesible y sin ningún texto de más", async () => {
    await render(hoja(vi.fn<Accion>()));
    const dialogo = await abrir();
    await expect.element(dialogo).toBeVisible();
    await expect
      .element(
        dialogo.getByText(
          "Se vacían el nombre, el documento (incluido el CUIT o CUIL), el contacto y el domicilio. No se puede deshacer.",
        ),
      )
      .toBeVisible();
    const motivo = dialogo.getByLabelText("Motivo");
    await expect.element(motivo).toHaveValue("PEDIDO_DEL_TITULAR");
    expect(
      Array.from((motivo.element() as HTMLSelectElement).options).map((o) => o.textContent),
    ).toEqual(["Pedido del titular", "Baja de la empresa"]);
    await expect
      .element(dialogo.getByLabelText("El pedido quedó documentado fuera del sistema"))
      .not.toBeChecked();
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
  });

  it("manda el motivo elegido y la casilla marcada (y nada más: ni el texto de un pedido)", async () => {
    const accion = vi.fn<Accion>(() => Promise.resolve({ estado: "HECHA" }));
    await render(hoja(accion));
    const dialogo = await abrir();
    await userEvent.selectOptions(dialogo.getByLabelText("Motivo"), "BAJA_DE_EMPRESA");
    await userEvent.click(dialogo.getByLabelText("El pedido quedó documentado fuera del sistema"));
    tocar(dialogo.getByRole("button", { name: "Anonimizar" }));
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    const datos = accion.mock.calls[0]?.[1] as FormData;
    expect([...datos.keys()].filter((k) => !k.startsWith("$ACTION")).sort()).toEqual([
      "conReferenciaDelPedido",
      "motivo",
    ]);
    expect(datos.get("motivo")).toBe("BAJA_DE_EMPRESA");
    expect(datos.get("conReferenciaDelPedido")).toBe("on");
    await vi.waitFor(() => expect(router.refresh).toHaveBeenCalled());
  });

  it("REPETICIÓN: un doble y un triple toque en «Anonimizar» son UN solo envío", async () => {
    const { accion, liberar } = accionColgada({ estado: "HECHA" });
    await render(hoja(accion));
    const dialogo = await abrir();
    const confirmar = dialogo.getByRole("button", { name: "Anonimizar" });
    tocar(confirmar);
    await expect.element(confirmar).toHaveAttribute("aria-busy", "true");
    tocar(confirmar);
    tocar(confirmar);
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    liberar.ahora();
    await vi.waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(accion).toHaveBeenCalledTimes(1);
  });

  it("CONCURRENCIA: mientras envía no se puede cerrar la hoja (Escape no la cierra ni hay «Cerrar»)", async () => {
    const { accion, liberar } = accionColgada({ estado: "HECHA" });
    await render(hoja(accion));
    const dialogo = await abrir();
    tocar(dialogo.getByRole("button", { name: "Anonimizar" }));
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    await userEvent.keyboard("{Escape}");
    await expect.element(dialogo).toBeVisible();
    expect(dialogo.getByRole("button", { name: "Cerrar" }).elements()).toHaveLength(0);
    liberar.ahora();
    await vi.waitFor(() => expect(router.refresh).toHaveBeenCalled());
  });

  it("IMPEDIDA: un mensaje por motivo, sin repetir, sin códigos internos; «Volver» cierra y al reabrir se puede reintentar", async () => {
    const accion = vi
      .fn<Accion>()
      .mockResolvedValueOnce({
        estado: "IMPEDIDA",
        motivos: ["SALDO_DISTINTO_DE_CERO", "OPERACIONES_PENDIENTES", "OPERACIONES_PENDIENTES"],
      })
      .mockResolvedValue({ estado: "HECHA" });
    await render(hoja(accion));
    const dialogo = await abrir();
    tocar(dialogo.getByRole("button", { name: "Anonimizar" }));
    await expect.element(page.getByText("Tiene saldo distinto de cero.")).toBeVisible();
    await expect.element(page.getByText("Tiene operaciones pendientes.")).toBeVisible();
    await expect.element(page.getByText("Resolvé eso primero y volvé a intentar.")).toBeVisible();
    expect(page.getByText("Tiene operaciones pendientes.").elements()).toHaveLength(1);
    expect(document.body.textContent ?? "").not.toMatch(/SALDO_DISTINTO|OPERACIONES_PENDIENTES/);
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
    await userEvent.click(page.getByRole("button", { name: "Volver" }));
    await expect.element(dialogo).not.toBeInTheDocument();
    await vi.waitFor(() => expect(document.activeElement?.textContent).toBe("Anonimizar"));
    // Reabrir vuelve al formulario (el rechazo ya visto no se repite) y se puede reintentar.
    const otra = await abrir();
    await expect.element(otra.getByLabelText("Motivo")).toBeVisible();
    tocar(otra.getByRole("button", { name: "Anonimizar" }));
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(2));
  });

  it("si el servidor rechaza por otra cosa, el error queda en la hoja con el motivo elegido y la ficha de atrás se vuelve a leer", async () => {
    const accion = vi.fn<Accion>(() => Promise.resolve({ estado: "ERROR", error: GENERICO }));
    await render(hoja(accion));
    const dialogo = await abrir();
    await userEvent.selectOptions(dialogo.getByLabelText("Motivo"), "BAJA_DE_EMPRESA");
    tocar(dialogo.getByRole("button", { name: "Anonimizar" }));
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
    await expect.element(dialogo.getByLabelText("Motivo")).toHaveValue("BAJA_DE_EMPRESA");
    await vi.waitFor(() => expect(router.refresh).toHaveBeenCalled());
  });

  it("«Volver» cierra y el foco vuelve al botón que abrió la hoja", async () => {
    await render(hoja(vi.fn<Accion>()));
    const dialogo = await abrir();
    await userEvent.click(dialogo.getByRole("button", { name: "Volver" }));
    await expect.element(dialogo).not.toBeInTheDocument();
    await vi.waitFor(() => expect(document.activeElement?.textContent).toBe("Anonimizar"));
  });

  it("sin ningún motivo con texto no hay con qué enviar: la confirmación queda apagada", async () => {
    await render(
      <HojaDeAnonimizarParte
        accion={vi.fn<Accion>()}
        motivos={["OTRO"]}
        textos={textosDeAnonimizar({})}
        etiquetaDeCerrar="Cerrar"
      />,
    );
    const dialogo = await abrir();
    await expect.element(dialogo.getByRole("button", { name: "Anonimizar" })).toBeDisabled();
  });
});
