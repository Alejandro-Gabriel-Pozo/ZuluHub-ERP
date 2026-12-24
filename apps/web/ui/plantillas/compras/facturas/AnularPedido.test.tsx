import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { restaurarConexion, tocar, violacionesDeAccesibilidad } from "../../../pruebas/ayudas";
import type { AccionDeAnularPedido } from "../pedidos-de-pago/HojaDeAnularPedido.cliente";
import { HistorialDeLaFactura } from "./HistorialDeLaFactura";
import { HojaDeAnularFactura } from "./HojaDeAnularFactura.cliente";
import { textosDeFacturas } from "./textos-de-facturas";
import type { RastroParaLaPantalla } from "./modelo-del-historial";
import { textosDelHistorial } from "./textos-del-historial";

/** «Anular» un pedido de pago cuyo correo no salió, desde el historial de la factura: solo con pedido anulable y permiso, con el motivo, y un doble toque es UN pedido. */
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const PEDIDO = "5d5d5d5d-1111-4222-8333-444444444444";
const rastro = (pedidoParaAnular: string | null): RastroParaLaPantalla => ({
  hechos: [
    {
      tipo: "PEDIDO_DE_PAGO",
      cuando: "2026-12-22T15:00:00.000Z",
      persona: "gerente@hotel.test",
      fechaDePago: null,
      numeroDelPedido: 1,
      pedidoParaAnular,
    },
  ],
});
const TEXTOS = { anular: "Anular", motivo: "Motivo", cancelar: "Cancelar", cerrar: "Cerrar" };
const boton = () => page.getByRole("button", { name: "Anular un pedido de pago", exact: true });
const pantalla = (pedido: string | null, accion?: AccionDeAnularPedido) =>
  render(
    <HistorialDeLaFactura
      rastro={rastro(pedido)}
      textos={textosDelHistorial()}
      {...(accion === undefined ? {} : { anular: { accion: () => accion, textos: TEXTOS } })}
    />,
  );

afterEach(async () => {
  restaurarConexion();
  await page.viewport(390, 844);
});

describe("«Anular» un pedido de pago que no salió", () => {
  const nada: AccionDeAnularPedido = () => Promise.resolve({ estado: "INICIAL" });

  it("sin permiso o sin pedido para anular no hay botón", async () => {
    await pantalla(PEDIDO);
    expect(boton().query()).toBeNull();
    await pantalla(null, nada);
    expect(boton().query()).toBeNull();
  });

  it("abre la hoja con el motivo y un doble toque manda UN solo pedido", async () => {
    const accion = vi.fn<AccionDeAnularPedido>(() => new Promise(() => undefined));
    const vista = await pantalla(PEDIDO, accion);
    tocar(boton());
    await page.getByRole("textbox", { name: "Motivo" }).fill("No salió el correo");
    const confirmar = page.getByRole("dialog").getByRole("button", { name: "Anular", exact: true });
    const elemento = confirmar.element() as HTMLButtonElement;
    elemento.click();
    elemento.click();
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    expect((accion.mock.calls[0]?.[1] as FormData).get("motivo")).toBe("No salió el correo");
    expect(await violacionesDeAccesibilidad(vista.container)).toEqual([]);
  });

  it("en la misma ficha, el botón del pedido y el de la factura dicen qué anula cada uno", async () => {
    await render(
      <>
        <HistorialDeLaFactura
          rastro={rastro(PEDIDO)}
          textos={textosDelHistorial()}
          anular={{ accion: () => nada, textos: TEXTOS }}
        />
        <HojaDeAnularFactura
          accion={() => Promise.resolve({ estado: "INICIAL" })}
          textos={{ ...TEXTOS, titulo: textosDeFacturas().tituloDeAnularFactura }}
        />
      </>,
    );
    await expect.element(boton()).toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Anular una factura de proveedor", exact: true }))
      .toBeVisible();
    expect(page.getByRole("button", { name: "Anular", exact: true }).query()).toBeNull();
  });

  it("al anular la factura se avisa qué productos conservan su costo; sin ninguno, la hoja no avisa nada", async () => {
    const textos = textosDeFacturas();
    const hoja = (productos: readonly string[]) => (
      <HojaDeAnularFactura
        accion={() => Promise.resolve({ estado: "INICIAL" })}
        textos={{ ...TEXTOS, titulo: textos.tituloDeAnularFactura }}
        aviso={textos.avisoDeCostoAlAnular(productos)}
      />
    );
    const abrir = page.getByRole("button", { name: textos.tituloDeAnularFactura, exact: true });
    const vista = await render(hoja(["Harina 000", "Azúcar"]));
    tocar(abrir);
    await expect
      .element(
        page.getByText(
          "El costo del stock no cambia. Tomaron el costo de esta factura: Harina 000, Azúcar",
        ),
      )
      .toBeVisible();
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
    await vista.unmount();
    await render(hoja([]));
    tocar(abrir);
    await expect.element(page.getByRole("dialog")).toBeVisible();
    expect(page.getByText("El costo del stock no cambia", { exact: false }).query()).toBeNull();
  });
});
