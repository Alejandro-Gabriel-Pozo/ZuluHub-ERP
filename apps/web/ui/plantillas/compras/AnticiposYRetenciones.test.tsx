import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { tocar, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { HojaDeAplicarAnticipo } from "./cuenta/HojaDeAplicarAnticipo.cliente";
import { HojaDeCompletarDatos } from "./cuenta/HojaDeCompletarDatos.cliente";
import { PantallaDeRetencionesIncompletas } from "./cuenta/PantallaDeRetencionesIncompletas";
import { SeccionDeAnticiposDelComprobante } from "./cuenta/SeccionDeAnticiposDelComprobante";
import { CUENTA_INICIAL, type ResultadoDeCuenta } from "./cuenta/resultado-de-cuenta";
import { textosDeCuenta } from "./cuenta/textos-de-cuenta";

/**
 * Aplicar y deshacer anticipos y completar datos de retenciones (Compras CP-2c-2) en un navegador real: el importe se sugiere con el menor entre lo del anticipo y lo que falta (centavos exactos), un doble toque es UNA llamada, lo
 * repetido se ve como éxito, completar lo que faltaba no pide motivo y pisar un dato informado sí, el listado dice «Falta» donde falta, y el operador no ve nada. Sin violaciones de accesibilidad (axe).
 */
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const GENERICO = {
  codigo: "COMPRAS_ACCION_NO_PERMITIDA",
  clave: "compras.error.sin_permiso",
  presentacion: "AVISO",
} as never;
type Accion = (previo: ResultadoDeCuenta, datos: FormData) => Promise<ResultadoDeCuenta>;
const textos = textosDeCuenta();
const ok = () => vi.fn<Accion>(() => Promise.resolve(CUENTA_INICIAL));
const colgada = () => {
  let liberar: () => void = () => undefined;
  const accion = vi.fn<Accion>(async () => {
    await new Promise<void>((r) => {
      liberar = r;
    });
    return { estado: "ERROR", error: GENERICO };
  });
  return { accion, liberar: () => liberar() };
};
const A = "a1a1a1a1-1111-4222-8333-444444444444";
const B = "b2b2b2b2-1111-4222-8333-444444444444";

describe("HojaDeAplicarAnticipo", () => {
  it("desde un comprobante: elige el anticipo, sugiere el MENOR entre lo del anticipo y lo que falta, y manda el pago y el importe; sin violaciones de accesibilidad", async () => {
    const accion = ok();
    await render(
      <HojaDeAplicarAnticipo
        accion={accion}
        elegir="ANTICIPO"
        opciones={[
          { valor: A, etiqueta: "01/12/2026 · $ 1.000,00", disponible: "1000.00" },
          { valor: B, etiqueta: "03/12/2026 · $ 100,10", disponible: "100.10" },
        ]}
        tope="250.55"
        pedidos={[]}
        textos={textos}
      />,
    );
    await userEvent.click(page.getByRole("button", { name: "Aplicar anticipo" }));
    const dialogo = page.getByRole("dialog");
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
    await expect.element(dialogo.getByLabelText("Importe")).toHaveValue("250,55");
    await userEvent.selectOptions(dialogo.getByLabelText("Anticipos sin factura aplicada"), B);
    await expect.element(dialogo.getByLabelText("Importe")).toHaveValue("100,10");
    tocar(dialogo.getByRole("button", { name: "Aplicar anticipo" }));
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    const datos = accion.mock.calls[0]?.[1] as FormData;
    expect(datos.get("pagoId")).toBe(B);
    expect(datos.get("importe")).toBe("100.10");
    expect(datos.get("comprobanteId")).toBeNull();
  });

  it("desde un anticipo: elige la factura y manda el comprobante; el botón espera un importe mayor que cero", async () => {
    const accion = ok();
    await render(
      <HojaDeAplicarAnticipo
        accion={accion}
        elegir="FACTURA"
        opciones={[
          { valor: A, etiqueta: "Factura A 0001-00000123 · $ 500,00", disponible: "500.00" },
        ]}
        tope="1000.00"
        pedidos={[]}
        textos={textos}
      />,
    );
    await userEvent.click(page.getByRole("button", { name: "Aplicar anticipo" }));
    const dialogo = page.getByRole("dialog");
    const aplicar = dialogo.getByRole("button", { name: "Aplicar anticipo" });
    await userEvent.fill(dialogo.getByLabelText("Importe"), "0");
    await expect.element(aplicar).toBeDisabled();
    await userEvent.fill(dialogo.getByLabelText("Importe"), "120,5");
    await expect.element(aplicar).toBeEnabled();
    tocar(aplicar);
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    const datos = accion.mock.calls[0]?.[1] as FormData;
    expect(datos.get("comprobanteId")).toBe(A);
    expect(datos.get("importe")).toBe("120.50");
    expect(datos.get("pagoId")).toBeNull();
  });

  it("si la factura elegida está en un pedido, pregunta y no aplica sin contestar; la respuesta viaja", async () => {
    const accion = ok();
    await render(
      <HojaDeAplicarAnticipo
        accion={accion}
        elegir="FACTURA"
        opciones={[
          { valor: A, etiqueta: "Factura A 0001-00000123 · $ 500,00", disponible: "500.00" },
          { valor: B, etiqueta: "Factura A 0001-00000124 · $ 90,00", disponible: "90.00" },
        ]}
        tope="1000.00"
        pedidos={[{ pedidoId: "P1", etiqueta: "(PP-0001)", comprobanteIds: [B] }]}
        textos={textos}
      />,
    );
    await userEvent.click(page.getByRole("button", { name: "Aplicar anticipo" }));
    const dialogo = page.getByRole("dialog");
    const aplicar = dialogo.getByRole("button", { name: "Aplicar anticipo" });
    // La primera factura no está en ningún pedido: no se pregunta.
    expect(dialogo.getByLabelText(/es el del pedido/).elements()).toHaveLength(0);
    await userEvent.selectOptions(dialogo.getByLabelText("Factura"), B);
    await expect.element(aplicar).toBeDisabled();
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
    await userEvent.selectOptions(dialogo.getByLabelText(/es el del pedido/), "NO");
    await expect.element(aplicar).toBeEnabled();
    tocar(aplicar);
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    expect((accion.mock.calls[0]?.[1] as FormData).get("pedido:P1")).toBe("NO");
  });

  it("doble toque = UNA llamada y el error con el genérico", async () => {
    const { accion, liberar } = colgada();
    await render(
      <HojaDeAplicarAnticipo
        accion={accion}
        elegir="ANTICIPO"
        opciones={[{ valor: A, etiqueta: "01/12/2026 · $ 10,00", disponible: "10.00" }]}
        tope="50.00"
        pedidos={[]}
        textos={textos}
      />,
    );
    await userEvent.click(page.getByRole("button", { name: "Aplicar anticipo" }));
    const aplicar = page.getByRole("dialog").getByRole("button", { name: "Aplicar anticipo" });
    tocar(aplicar);
    await expect.element(aplicar).toHaveAttribute("aria-busy", "true");
    tocar(aplicar);
    tocar(aplicar);
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    liberar();
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
    expect(accion).toHaveBeenCalledTimes(1);
  });
});

describe("SeccionDeAnticiposDelComprobante", () => {
  const props = {
    pendiente: "800.00",
    aplicaciones: [{ pagoId: A, fechaDePago: "2026-12-01", aplicado: "200.00" }],
    anticipos: [{ pagoId: B, fechaDePago: "2026-12-03", pendiente: "300.00" }],
    pedidos: [],
    acciones: { aplicar: ok(), deshacer: () => ok() },
    textos,
  };
  it("el gerente ve «Aplicar anticipo», lo aplicado y «Deshacer aplicación»; deshacer pide el motivo", async () => {
    await render(
      <SeccionDeAnticiposDelComprobante {...props} permisos={{ pagar: true, anularPago: true }} />,
    );
    await expect.element(page.getByRole("button", { name: "Aplicar anticipo" })).toBeVisible();
    await expect.element(page.getByText("$ 200,00")).toBeVisible();
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
    await userEvent.click(page.getByRole("button", { name: "Deshacer aplicación" }));
    const dialogo = page.getByRole("dialog");
    const confirmar = dialogo.getByRole("button", { name: "Deshacer aplicación" });
    await expect.element(confirmar).toBeDisabled();
    await userEvent.fill(dialogo.getByLabelText("Motivo"), "Factura equivocada");
    await expect.element(confirmar).toBeEnabled();
  });

  it("sin nada pendiente en el comprobante no se ofrece aplicar; sin permiso de anular no se ofrece deshacer; el operador no ve nada", async () => {
    const { unmount } = await render(
      <SeccionDeAnticiposDelComprobante
        {...props}
        pendiente="0.00"
        permisos={{ pagar: true, anularPago: false }}
      />,
    );
    expect(page.getByRole("button", { name: "Aplicar anticipo" }).elements()).toHaveLength(0);
    expect(page.getByRole("button", { name: "Deshacer aplicación" }).elements()).toHaveLength(0);
    await unmount();
    await render(
      <SeccionDeAnticiposDelComprobante
        {...props}
        permisos={{ pagar: false, anularPago: false }}
      />,
    );
    expect(page.getByRole("button").elements()).toHaveLength(0);
  });
});

describe("HojaDeCompletarDatos", () => {
  const actual = {
    numero: "A-1",
    fecha: "",
    regimen: "",
    base: "100.00",
    alicuota: "",
    referencia: "",
  };
  const hoja = (accion: Accion) => (
    <HojaDeCompletarDatos
      accion={accion}
      resumen="SUSS · $ 80,00"
      actual={actual}
      hoy="2026-12-04"
      textos={textos}
    />
  );
  it("completar lo que faltaba no pide motivo y manda lo escrito; sin violaciones de accesibilidad", async () => {
    const accion = ok();
    await render(hoja(accion));
    await userEvent.click(page.getByRole("button", { name: "Completar datos" }));
    const dialogo = page.getByRole("dialog");
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
    await expect.element(dialogo.getByLabelText("Número de certificado")).toHaveValue("A-1");
    expect(dialogo.getByLabelText("Motivo").elements()).toHaveLength(0);
    await userEvent.fill(dialogo.getByLabelText("Régimen"), "830");
    const guardar = dialogo.getByRole("button", { name: "Guardar" });
    await expect.element(guardar).toBeEnabled();
    tocar(guardar);
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    const datos = accion.mock.calls[0]?.[1] as FormData;
    expect(datos.get("regimen")).toBe("830");
    expect(datos.get("numero")).toBe("A-1");
    expect(datos.get("motivo")).toBeNull();
  });

  it("pisar un dato ya informado pide el motivo y «Guardar» espera; volver al valor de antes lo saca", async () => {
    const accion = ok();
    await render(hoja(accion));
    await userEvent.click(page.getByRole("button", { name: "Completar datos" }));
    const dialogo = page.getByRole("dialog");
    await userEvent.fill(dialogo.getByLabelText("Número de certificado"), "A-2");
    const guardar = dialogo.getByRole("button", { name: "Guardar" });
    await expect.element(dialogo.getByLabelText("Motivo")).toBeVisible();
    await expect.element(guardar).toBeDisabled();
    await userEvent.fill(dialogo.getByLabelText("Motivo"), "Estaba mal");
    await expect.element(guardar).toBeEnabled();
    await userEvent.fill(dialogo.getByLabelText("Número de certificado"), "A-1");
    expect(dialogo.getByLabelText("Motivo").elements()).toHaveLength(0);
  });

  it("doble toque en «Guardar» = UNA llamada", async () => {
    const { accion, liberar } = colgada();
    await render(hoja(accion));
    await userEvent.click(page.getByRole("button", { name: "Completar datos" }));
    const dialogo = page.getByRole("dialog");
    await userEvent.fill(dialogo.getByLabelText("Régimen"), "830");
    const guardar = dialogo.getByRole("button", { name: "Guardar" });
    tocar(guardar);
    await expect.element(guardar).toHaveAttribute("aria-busy", "true");
    tocar(guardar);
    tocar(guardar);
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    liberar();
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
    expect(accion).toHaveBeenCalledTimes(1);
  });
});

describe("PantallaDeRetencionesIncompletas", () => {
  const pagina = {
    periodo: { desde: "2026-12-01", hasta: "2026-12-31" },
    resumen: { incompletas: 1, sumaIncompleta: "250.00" },
    siguiente: "c",
    filas: [
      {
        retencionId: A,
        fechaDePago: "2026-12-02",
        proveedorNombre: "Frigorífico Los Andes",
        proveedorCuit: null,
        tipo: "INGRESOS_BRUTOS",
        descripcion: null,
        importe: "250.00",
        versionDeLosDatos: 0,
        datos: {
          numeroDeCertificado: null,
          fechaDelCertificado: null,
          regimenOCodigo: "830",
          base: null,
          alicuota: null,
          referencia: null,
        },
      },
    ],
  };
  it("dice «Falta» donde falta, el valor donde está, cuántas son, «Completar datos» y la página siguiente con el período", async () => {
    const completar = vi.fn(() => ok());
    await render(
      <PantallaDeRetencionesIncompletas
        pagina={pagina}
        hoy="2026-12-04"
        completar={completar}
        textos={textos}
      />,
    );
    await expect.element(page.getByText("Frigorífico Los Andes")).toBeVisible();
    expect(page.getByText("Falta", { exact: true }).elements()).toHaveLength(4);
    await expect.element(page.getByText("830")).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Completar datos" })).toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "Página siguiente" }))
      .toHaveAttribute(
        "href",
        "/compras/retenciones-incompletas?desde=2026-12-01&hasta=2026-12-31&despues=c",
      );
    expect(completar).toHaveBeenCalledWith(A, 0);
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
  });

  it("sin filas dice «Sin resultados» y no ofrece nada", async () => {
    await render(
      <PantallaDeRetencionesIncompletas
        pagina={{
          ...pagina,
          filas: [],
          siguiente: null,
          resumen: { incompletas: 0, sumaIncompleta: "0.00" },
        }}
        hoy="2026-12-04"
        completar={() => ok()}
        textos={textos}
      />,
    );
    await expect.element(page.getByText("Sin resultados")).toBeVisible();
    expect(page.getByRole("button", { name: "Completar datos" }).elements()).toHaveLength(0);
  });
});
