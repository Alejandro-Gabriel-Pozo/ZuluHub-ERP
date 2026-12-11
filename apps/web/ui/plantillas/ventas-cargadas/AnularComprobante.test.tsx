import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { tocar, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { PantallaDeAnularComprobante } from "./PantallaDeAnularComprobante";
import type { DetalleArmado } from "./modelo-de-comprobantes-cargados";
import { textosDeAnularComprobante } from "./textos-de-anular-comprobante";

/**
 * La pantalla «Anular» (CVC-3d-2a) en un navegador real: «Anular» apagado hasta escribir el motivo, lo que viaja, el doble toque en un solo envío, el rechazo del servidor con su aviso y el motivo que queda, y las notas
 * vigentes (dice por qué, las muestra, orienta y NO ofrece «Anular»; una nota anulada no cuenta). Sin violaciones de accesibilidad (axe).
 */
const textos = textosDeAnularComprobante();
const DETALLE: DetalleArmado = {
  titulo: "Factura A 00007-00000434",
  estado: null,
  anulacion: null,
  sobre: null,
  filas: [
    { rotulo: "Fecha", valor: "10/12/2026" },
    { rotulo: "Total", valor: "$ 1.210,00" },
  ],
  conceptos: null,
  notas: [],
  historia: [],
};
const ENVIAR = { error: null };
const CON_NOTAS: DetalleArmado = {
  ...DETALLE,
  notas: [
    {
      id: "n1",
      href: "/ventas-cargadas/n1",
      titulo: "Nota de crédito A 00007-00000001",
      importe: "-$ 121,00",
      vigente: true,
    },
    {
      id: "n2",
      href: "/ventas-cargadas/n2",
      titulo: "Nota de crédito A 00007-00000002",
      importe: "-$ 50,00",
      vigente: false,
    },
  ],
};
const GENERICO = {
  codigo: "FISCAL_VERSION_DESACTUALIZADA",
  clave: "error.fiscal_version_desactualizada",
  presentacion: "AVISO",
} as never;

describe("PantallaDeAnularComprobante", () => {
  it("«Anular» está apagado hasta escribir el motivo; sin violaciones de accesibilidad", async () => {
    await render(
      <PantallaDeAnularComprobante
        detalle={DETALLE}
        accion={() => Promise.resolve(ENVIAR)}
        textos={textos}
      />,
    );
    expect(page.getByRole("button", { name: "Anular" }).element()).toBeDisabled();
    await userEvent.fill(page.getByLabelText("Motivo"), "Error de carga");
    expect(page.getByRole("button", { name: "Anular" }).element()).toBeEnabled();
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
  });

  it("manda solo el motivo; el doble toque es un solo envío", async () => {
    let liberar: () => void = () => undefined;
    const accion = vi.fn<AccionDeFormulario>(async () => {
      await new Promise<void>((r) => {
        liberar = r;
      });
      return ENVIAR;
    });
    await render(<PantallaDeAnularComprobante detalle={DETALLE} accion={accion} textos={textos} />);
    await userEvent.fill(page.getByLabelText("Motivo"), "Error de carga");
    const anular = page.getByRole("button", { name: "Anular" });
    tocar(anular);
    await expect.element(anular).toHaveAttribute("aria-busy", "true");
    tocar(anular);
    tocar(anular);
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    liberar();
    const datos = accion.mock.calls[0]?.[1] as FormData;
    expect([...datos.keys()]).toEqual(["motivo"]);
    expect(datos.get("motivo")).toBe("Error de carga");
    expect(accion).toHaveBeenCalledTimes(1);
  });

  it("un rechazo (otra persona lo tocó) sale con el aviso de Fiscal y el motivo escrito queda", async () => {
    await render(
      <PantallaDeAnularComprobante
        detalle={DETALLE}
        accion={() => Promise.resolve({ error: GENERICO })}
        textos={textos}
      />,
    );
    await userEvent.fill(page.getByLabelText("Motivo"), "Error de carga");
    tocar(page.getByRole("button", { name: "Anular" }));
    await expect
      .element(page.getByText("Los datos cambiaron mientras los mirabas", { exact: false }))
      .toBeVisible();
    await expect.element(page.getByLabelText("Motivo")).toHaveValue("Error de carga");
  });

  it("con notas vigentes dice por qué, las muestra, orienta y no ofrece «Anular»; una nota anulada no cuenta", async () => {
    await render(
      <PantallaDeAnularComprobante
        detalle={CON_NOTAS}
        accion={() => Promise.resolve(ENVIAR)}
        textos={textos}
      />,
    );
    await expect.element(page.getByText("No se puede anular: tiene notas vigentes.")).toBeVisible();
    await expect.element(page.getByText("Primero se anula la nota.")).toBeVisible();
    await expect.element(page.getByText("Nota de crédito A 00007-00000001")).toBeVisible();
    expect(page.getByText("Nota de crédito A 00007-00000002").elements()).toHaveLength(0);
    expect(page.getByRole("button", { name: "Anular" }).elements()).toHaveLength(0);
    expect(page.getByLabelText("Motivo").elements()).toHaveLength(0);
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
  });

  it("con todas las notas anuladas se puede anular", async () => {
    const anuladas: DetalleArmado = {
      ...CON_NOTAS,
      notas: CON_NOTAS.notas.map((n) => ({ ...n, vigente: false })),
    };
    await render(
      <PantallaDeAnularComprobante
        detalle={anuladas}
        accion={() => Promise.resolve(ENVIAR)}
        textos={textos}
      />,
    );
    await expect.element(page.getByLabelText("Motivo")).toBeVisible();
  });
});
