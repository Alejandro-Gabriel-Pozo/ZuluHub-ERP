import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import {
  errorInesperado,
  type Respuesta,
} from "../../../../../src/capacidades/experiencia/respuesta";
import { errorDeCodigo } from "../../../../../src/capacidades/experiencia/respuesta";
import { textosDeCobrar } from "../cobrar/textos-de-cobrar";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import {
  HojaDelCobroDeLaEstadia,
  type PropsDeHojaDelCobro,
} from "./HojaDelCobroDeLaEstadia.cliente";

/**
 * «Registrar cobro» en Chromium real. Previene: cobrar dos veces con un doble toque o tras un corte, un botón apagado que no dice qué pedir, una caja cerrada sin salida y un importe partido entre
 * sus cifras en un celular angosto con letra grande.
 */
const ir = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: ir, refresh: vi.fn() }) }));

afterEach(async () => {
  ir.mockClear();
  document.documentElement.style.fontSize = "";
  document.body.style.fontFamily = "";
  await page.viewport(390, 844);
});

const MEDIOS = {
  medios: [
    {
      id: "efectivo",
      tipo: "EFECTIVO",
      nombre: null,
      cuentaObligatoria: false,
      cuentas: [],
      datosQuePide: { cupon: false, ultimos4: false, marca: false, cuotas: false, dni: false },
      datosQueSePiden: { cupon: false, ultimos4: false, marca: false, cuotas: false, dni: false },
    },
  ],
  marcasDeTarjeta: [],
};
type Cobrar = PropsDeHojaDelCobro["cobrar"];
type Preguntar = PropsDeHojaDelCobro["preguntar"];
const HECHO: Awaited<ReturnType<Cobrar>> = { ok: true, dato: { yaEstaba: false } };

const hoja = (cambios: Partial<PropsDeHojaDelCobro> = {}) => (
  <HojaDelCobroDeLaEstadia
    quien="Habitación 101 · Ana Pérez"
    saldo="200.00"
    conCliente
    cajas={[
      { cajaId: "caja-1", etiqueta: "Caja 1 · Centro · sesión abierta hoy", fecha: "29/12/2026" },
    ]}
    opciones={MEDIOS}
    textos={{
      saldo: "Saldo",
      caja: "Caja donde entra el cobro",
      sinElegirCaja: "Elegí",
      sinCaja: "Sin caja abierta hoy no se puede cobrar: abrí una caja.",
      verificando: "Verificando el cobro. Todavía no se sabe si entró.",
      vincular: "Vincular cliente",
      verCuenta: "Ver cuenta",
      fichasParecidas: "Hay fichas parecidas",
      fichaNueva: "Crear una ficha nueva",
      elegirUna: "Elegí una opción",
    }}
    textosDeCobrar={textosDeCobrar()}
    motivoSinPermiso={null}
    reserva="/reservas/reserva?id=r"
    cuenta="/reservas/cuenta?estadia=e&reserva=r"
    cobrar={vi.fn<Cobrar>(() => Promise.resolve(HECHO))}
    preguntar={vi.fn<Preguntar>(() => Promise.resolve({ ok: true, dato: { entro: false } }))}
    nuevoId={() => "clave-1"}
    {...cambios}
  />
);
const boton = () => page.getByRole("button", { name: /^Cobrar/ });
const importe = () => page.getByLabelText("Importe", { exact: true });

describe("HojaDelCobroDeLaEstadia", () => {
  it("arranca con el saldo, se puede cobrar una parte y un doble toque manda un solo cobro", async () => {
    const cobrar = vi.fn<Cobrar>(() => new Promise(() => undefined));
    await render(hoja({ cobrar }));
    await expect.element(importe()).toHaveValue("200,00");
    await importe().fill("80");
    await userEvent.dblClick(boton());
    await vi.waitFor(() => expect(cobrar).toHaveBeenCalled());
    expect(cobrar).toHaveBeenCalledTimes(1);
    expect(cobrar.mock.calls[0]?.[0]).toEqual({
      cajaId: "caja-1",
      cobros: [
        {
          medioDePagoId: "efectivo",
          cuentaDeCobroId: null,
          importe: { moneda: "ARS", monto: "80.00" },
        },
      ],
      claveIdempotencia: "clave-1",
    });
  });

  it("al cobrar va a la cuenta", async () => {
    await render(hoja());
    await userEvent.click(boton());
    await vi.waitFor(() => expect(ir).toHaveBeenCalledWith("/reservas/cuenta?estadia=e&reserva=r"));
  });

  it("de más en efectivo es vuelto y se cobra el saldo; de más sin vuelto o sin importe, no se puede", async () => {
    const cobrar = vi.fn<Cobrar>(() => Promise.resolve(HECHO));
    await render(hoja({ cobrar }));
    await importe().fill("");
    await expect.element(boton()).toBeDisabled();
    await importe().fill("250");
    await userEvent.click(boton());
    await vi.waitFor(() => expect(cobrar).toHaveBeenCalledTimes(1));
    expect(cobrar.mock.calls[0]?.[0]).toMatchObject({
      cobros: [{ importe: { monto: "200.00" } }],
    });
  });

  it("tras un corte no cambia la clave, deja preguntar «Ver si entró» y, si entró, no vuelve a cobrar", async () => {
    const cobrar = vi.fn<Cobrar>(() =>
      Promise.resolve({ ok: false, error: errorInesperado("PD-00000000", false) }),
    );
    const preguntar = vi.fn<Preguntar>(() => Promise.resolve({ ok: true, dato: { entro: true } }));
    await render(hoja({ cobrar, preguntar, esperaEntreVerificacionesMs: 5 }));
    await userEvent.click(boton());
    await userEvent.click(page.getByRole("button", { name: "Ver si entró" }));
    await vi.waitFor(() =>
      expect(preguntar).toHaveBeenCalledWith({ claveIdempotencia: "clave-1" }),
    );
    await vi.waitFor(() => expect(ir).toHaveBeenCalled());
    const claves = new Set(
      cobrar.mock.calls.map((c) => (c[0] as { claveIdempotencia: string }).claveIdempotencia),
    );
    expect([...claves]).toEqual(["clave-1"]);
  });

  it("un rechazo se muestra con su mensaje y no navega", async () => {
    const respuesta: Respuesta<never> = { ok: false, error: errorDeCodigo("VENTAS_CAJA_CERRADA") };
    await render(hoja({ cobrar: () => Promise.resolve(respuesta) }));
    await userEvent.click(boton());
    await expect.element(page.getByRole("alert")).toBeVisible();
    expect(ir).not.toHaveBeenCalled();
  });

  it("sin permiso sale apagado y dice cuál pedir; sin caja abierta dice qué hacer y ofrece abrirla", async () => {
    const motivo =
      "No tenés permiso para hacer esto. Pedíselo a alguien con el permiso (Registrar cobros de reservas).";
    const sinPermiso = await render(hoja({ motivoSinPermiso: motivo }));
    await expect.element(boton()).toBeDisabled();
    await expect.element(page.getByText(motivo)).toBeVisible();
    await sinPermiso.unmount();
    await render(hoja({ cajas: [] }));
    await expect.element(boton()).toBeDisabled();
    await expect.element(page.getByText(/abrí una caja/)).toBeVisible();
    await expect.element(page.getByRole("link", { name: "Abrir caja" })).toBeVisible();
  });

  it("con dos cajas no elige sola; sin cliente ofrece vincularlo sin trabar el cobro; y no tiene violaciones de accesibilidad", async () => {
    await render(
      hoja({
        conCliente: false,
        cajas: [
          { cajaId: "a", etiqueta: "Caja 1", fecha: "29/12/2026" },
          { cajaId: "b", etiqueta: "Caja 2", fecha: "29/12/2026" },
        ],
      }),
    );
    await expect.element(boton()).toBeDisabled();
    await expect.element(page.getByRole("link", { name: "Vincular cliente" })).toBeVisible();
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
  });

  it("sin conexión «Cobrar» queda apagado, dice por qué y no manda nada", async () => {
    const conexion = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    try {
      const cobrar = vi.fn<Cobrar>(() => Promise.resolve(HECHO));
      await render(hoja({ cobrar }));
      window.dispatchEvent(new Event("offline"));
      await expect.element(boton()).toBeDisabled();
      await expect.element(page.getByText(textosDeCobrar().noSePuedeEnviar)).toBeVisible();
      expect(cobrar).not.toHaveBeenCalled();
    } finally {
      conexion.mockRestore();
    }
  });

  it("con saldo cero se lee el saldo, no se propone un importe y no hay nada para cobrar", async () => {
    await render(hoja({ saldo: "0.00" }));
    await expect.element(page.getByLabelText("Importe", { exact: true })).toHaveValue("");
    await expect.element(page.getByText("$ 0,00", { exact: true }).first()).toBeVisible();
    await expect.element(boton()).toBeDisabled();
  });

  describe.each(["system-ui", '"DejaVu Sans", Verdana, sans-serif'])("a 360 px con %s", (letra) => {
    it.each([16, 24, 28])(
      "con letra de %i px los millones no se parten ni corren la pantalla",
      async (tamano) => {
        await page.viewport(360, 740);
        document.documentElement.style.fontSize = `${String(tamano)}px`;
        document.body.style.fontFamily = letra;
        const { container } = await render(hoja({ saldo: "98765432.10" }));
        await expect.element(boton()).toBeVisible();
        expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(360);
        const saldo = [...container.querySelectorAll("strong")].find((s) =>
          s.textContent.includes("98.765.432,10"),
        );
        // Una sola caja de línea: el importe no quedó cortado entre sus cifras.
        const rango = document.createRange();
        rango.selectNodeContents(saldo as HTMLElement);
        expect(rango.getClientRects()).toHaveLength(1);
        const cobrar = boton().element();
        expect(cobrar.scrollWidth).toBeLessThanOrEqual(cobrar.clientWidth + 1);
      },
    );
  });

  it("con fichas parecidas no elige sola: «Cobrar» espera la elección, que viaja en el pedido; axe", async () => {
    const cobrar = vi.fn<Cobrar>(() => Promise.resolve(HECHO));
    const parecidas = [{ parteId: "parte-1", nombre: "Ana Pérez", coincide: "mismo teléfono" }];
    await render(hoja({ cobrar, conCliente: false, parecidas }));
    await expect.element(boton()).toBeDisabled();
    await expect.element(page.getByText("Elegí una opción")).toBeVisible();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    await page.getByRole("radio", { name: /Ana Pérez/ }).click();
    await userEvent.click(boton());
    await vi.waitFor(() => expect(cobrar).toHaveBeenCalledTimes(1));
    expect(cobrar.mock.calls[0]?.[0]).toMatchObject({ ficha: "parte-1" });
  });

  it("si la ficha elegida deja de ofrecerse, vuelve a pedir la elección; «Crear una ficha nueva» manda NUEVA", async () => {
    const cobrar = vi.fn<Cobrar>(() => Promise.resolve(HECHO));
    const una = { parteId: "parte-1", nombre: "Ana Pérez", coincide: "mismo teléfono" };
    const otra = { parteId: "parte-2", nombre: "Ana Pérez", coincide: "mismo nombre" };
    const pantalla = await render(hoja({ cobrar, conCliente: false, parecidas: [una] }));
    await page.getByRole("radio", { name: /Ana Pérez/ }).click();
    await pantalla.rerender(hoja({ cobrar, conCliente: false, parecidas: [otra] }));
    await expect.element(boton()).toBeDisabled();
    await page.getByRole("radio", { name: "Crear una ficha nueva" }).click();
    await userEvent.click(boton());
    await vi.waitFor(() => expect(cobrar).toHaveBeenCalledTimes(1));
    expect(cobrar.mock.calls[0]?.[0]).toMatchObject({ ficha: "NUEVA" });
  });

  it("con fichas parecidas entra en 360 con letra grande sin desplazarse al costado", async () => {
    await page.viewport(360, 844);
    document.documentElement.style.fontSize = "28px";
    await render(
      hoja({
        conCliente: false,
        parecidas: [
          {
            parteId: "parte-1",
            nombre: "María de los Ángeles Fernández Etcheverry",
            coincide: "mismo teléfono, mismo email, a.largo.de.verdad.para.probar@ejemplo.test",
          },
        ],
      }),
    );
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(360);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("dos que no se pueden distinguir no se eligen: quedan «Vincular cliente» y la ficha nueva", async () => {
    const igual = { nombre: "Juan Pérez", coincide: "mismo nombre", indistinguible: true };
    await render(
      hoja({
        conCliente: false,
        parecidas: [
          { parteId: "parte-1", ...igual },
          { parteId: "parte-2", ...igual },
        ],
      }),
    );
    for (const opcion of page.getByRole("radio", { name: /Juan Pérez/ }).all()) {
      await expect.element(opcion).toBeDisabled();
    }
    await expect.element(page.getByRole("radio", { name: "Crear una ficha nueva" })).toBeEnabled();
    await expect.element(page.getByRole("link", { name: "Vincular cliente" })).toBeVisible();
    await expect.element(boton()).toBeDisabled();
  });
});
