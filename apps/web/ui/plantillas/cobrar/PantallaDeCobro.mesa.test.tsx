import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import {
  errorDeCodigo,
  type Respuesta,
} from "../../../../../src/capacidades/experiencia/respuesta";
import {
  restaurarConexion,
  simularConexion,
  tocar,
  violacionesDeAccesibilidad,
} from "../../pruebas/ayudas";
import { ProveedorDelPermisoDeDevolver } from "../../patrones/PermisoDeDevolver.cliente";
import { PantallaDeCobro } from "./PantallaDeCobro.cliente";
import type {
  CobroPreparado,
  MedioParaCobrar,
  TicketAnulado,
  VentaCobrada,
} from "./modelo-de-cobro";
import { textosDeCobrar } from "./textos-de-cobrar";
import type { PreguntarPorLaVenta } from "./useCobroRegistrado.cliente";
import { ProveedorDeLaConsultaDeLaVenta } from "./useRevisarSiEntro.cliente";

/**
 * La hoja de cobro en modo «cuenta existente» (SAL-D, cobrar la mesa; DEC-1039: se reutiliza la de la venta rápida): el pedido lleva el id de la cuenta de la mesa y NO lleva líneas ni propina; la clave y el id del ejemplar
 * se fijan una vez por intento (un doble toque es un solo cobro y un reintento repite lo mismo); falta o sobra un centavo apaga «Cobrar»; tras cobrar se ofrece «Anular» con motivo obligatorio (SAL-C2) y el último botón es «Volver».
 */
const nada = { cupon: false, ultimos4: false, marca: false, cuotas: false, dni: false };
const MEDIOS: readonly MedioParaCobrar[] = [
  {
    id: "m-efectivo",
    tipo: "EFECTIVO",
    nombre: null,
    cuentas: [],
    datosQuePide: nada,
    datosQueSePiden: nada,
  },
  {
    id: "m-transf",
    tipo: "TRANSFERENCIA",
    nombre: null,
    cuentas: [],
    datosQuePide: nada,
    datosQueSePiden: nada,
  },
];
const LISTO: CobroPreparado = {
  estado: "LISTO",
  cajaId: "caja-1",
  opciones: { medios: MEDIOS, marcasDeTarjeta: [] },
};
const TOTAL = { moneda: "ARS", monto: "12345.67" };
const VENTA: VentaCobrada = {
  ticketId: "ticket-1",
  ejemplarId: "ejemplar-1",
  numero: 7,
  estado: "COBRADO",
  total: TOTAL,
  cobros: [
    {
      medioDePagoId: "m-efectivo",
      cuentaDeCobroId: null,
      importe: { moneda: "ARS", monto: "10000.00" },
    },
    {
      medioDePagoId: "m-transf",
      cuentaDeCobroId: null,
      importe: { moneda: "ARS", monto: "2345.67" },
    },
  ],
};

let contador = 0;
const nuevoId = () => `id-${String(++contador)}`;
type Cobrar = (pedido: unknown) => Promise<Respuesta<VentaCobrada>>;

async function hojaDeLaMesa(
  cobrar: Cobrar = () => Promise.resolve({ ok: true, dato: VENTA }),
  total: typeof TOTAL = TOTAL,
) {
  const alCobrar = vi.fn<Cobrar>(cobrar);
  const anular = vi.fn<(pedido: unknown) => Promise<Respuesta<TicketAnulado>>>();
  const alNuevaVenta = vi.fn();
  const alVolver = vi.fn();
  await render(
    <PantallaDeCobro
      cuenta={[]}
      total={total}
      preparado={LISTO}
      textos={textosDeCobrar()}
      cobrar={alCobrar}
      anular={anular}
      imprimir={vi.fn()}
      alVolver={alVolver}
      alNuevaVenta={alNuevaVenta}
      cuentaExistente={{ cuentaId: "cuenta-de-la-mesa" }}
      nuevoId={nuevoId}
      esperaEntreVerificacionesMs={10}
    />,
  );
  return { alCobrar, anular, alNuevaVenta, alVolver };
}

const boton = (nombre: string) => page.getByRole("button", { name: nombre, exact: true });
const importes = () => page.getByRole("textbox", { name: "Importe" });
const pedidoDe = (llamadas: { mock: { calls: unknown[][] } }, n: number) =>
  llamadas.mock.calls[n]?.[0] as Record<string, unknown>;

afterEach(() => {
  restaurarConexion();
});

describe("PantallaDeCobro: modo cuenta existente (cobrar la mesa)", () => {
  it("mesa en $ 0 (DEC-VEN-192): sin medios de pago; «Cobrar» avisa, «Confirmar» con doble toque cierra UNA vez y sin cobros", async () => {
    const { alCobrar } = await hojaDeLaMesa(undefined, { moneda: "ARS", monto: "0.00" });
    expect(importes().elements()).toHaveLength(0);
    expect(boton("Agregar otro medio").elements()).toHaveLength(0);
    await userEvent.click(boton("Cobrar"));
    await expect.element(page.getByRole("dialog")).toBeVisible();
    expect(alCobrar).not.toHaveBeenCalled();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    await userEvent.dblClick(boton("Confirmar"));
    await vi.waitFor(() => {
      expect(alCobrar).toHaveBeenCalledTimes(1);
    });
    expect(pedidoDe(alCobrar, 0)).toMatchObject({
      cuentaId: "cuenta-de-la-mesa",
      totalEsperado: { moneda: "ARS", monto: "0.00" },
      cobros: [],
      confirmaciones: ["VENTA_A_CERO"],
    });
  });

  it("mesa en $ 0 sin conexión: «Confirmar» del aviso queda apagado y no manda nada", async () => {
    const { alCobrar } = await hojaDeLaMesa(undefined, { moneda: "ARS", monto: "0.00" });
    await userEvent.click(boton("Cobrar"));
    simularConexion(false);
    await expect.element(boton("Confirmar")).toBeDisabled();
    expect(alCobrar).not.toHaveBeenCalled();
  });

  it("mesa en $ 0: «Cancelar» no manda nada", async () => {
    const { alCobrar } = await hojaDeLaMesa(undefined, { moneda: "ARS", monto: "0.00" });
    await userEvent.click(boton("Cobrar"));
    await userEvent.click(boton("Cancelar"));
    expect(alCobrar).not.toHaveBeenCalled();
  });

  it("el pedido lleva la cuenta de la mesa, el total que se vio y los cobros; NO lleva líneas ni propina; sin violaciones de accesibilidad", async () => {
    const { alCobrar } = await hojaDeLaMesa();
    expect(page.getByText("Propina").elements()).toHaveLength(0);
    // $ 10.000,00 en efectivo y $ 2.345,67 por transferencia.
    await userEvent.fill(importes().first(), "10000");
    await userEvent.click(boton("Agregar otro medio"));
    await userEvent.selectOptions(page.getByRole("combobox", { name: "Medio" }).nth(1), "m-transf");
    await expect.element(page.getByText("Cobro completo")).toBeVisible();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    await userEvent.click(boton("Cobrar"));
    await vi.waitFor(() => {
      expect(alCobrar).toHaveBeenCalledTimes(1);
    });
    const pedido = pedidoDe(alCobrar, 0);
    expect(pedido).toMatchObject({
      cuentaId: "cuenta-de-la-mesa",
      totalEsperado: { moneda: "ARS", monto: "12345.67" },
      cajaId: "caja-1",
    });
    expect(Object.keys(pedido)).not.toContain("lineas");
    expect(Object.keys(pedido).sort()).toEqual(
      ["cajaId", "claveIdempotencia", "cobros", "cuentaId", "ejemplarId", "totalEsperado"].sort(),
    );
    expect(
      (pedido["cobros"] as { importe: { monto: string } }[]).map((c) => c.importe.monto),
    ).toEqual(["10000.00", "2345.67"]);
  });

  it("DINERO: un centavo de menos dice «Falta cobrar $ 0,01» y apaga «Cobrar»; un centavo de más con otro medio es «Sobran» y tampoco cobra", async () => {
    const { alCobrar } = await hojaDeLaMesa();
    await userEvent.fill(importes().first(), "10000");
    await userEvent.click(boton("Agregar otro medio"));
    await userEvent.selectOptions(page.getByRole("combobox", { name: "Medio" }).nth(1), "m-transf");
    await userEvent.fill(importes().nth(1), "2345,66");
    await expect.element(page.getByText("Falta cobrar $ 0,01")).toBeVisible();
    await expect.element(boton("Cobrar")).toBeDisabled();
    // Con efectivo, de más es vuelto; con otro medio de más es «Sobran» y no se cobra.
    await userEvent.click(boton("Quitar"));
    await userEvent.selectOptions(
      page.getByRole("combobox", { name: "Medio" }).first(),
      "m-transf",
    );
    await userEvent.fill(importes().first(), "12345,68");
    await expect.element(page.getByText("Sobran $ 0,01")).toBeVisible();
    await expect.element(boton("Cobrar")).toBeDisabled();
    expect(alCobrar).not.toHaveBeenCalled();
  });

  it("IDEMPOTENCIA: un doble toque es UN solo cobro; tras un corte, repetir manda la MISMA clave y el MISMO ejemplar", async () => {
    let intento = 0;
    const { alCobrar } = await hojaDeLaMesa(() => {
      intento += 1;
      return intento === 1
        ? Promise.reject(new Error("sin red"))
        : Promise.resolve({ ok: true, dato: VENTA });
    });
    const cobrar = boton("Cobrar");
    tocar(cobrar);
    tocar(cobrar);
    await vi.waitFor(() => {
      expect(alCobrar.mock.calls.length).toBeGreaterThanOrEqual(1);
    });
    await expect.element(page.getByText("Cobrado")).toBeVisible();
    // Cualquiera haya sido la cantidad de reintentos automáticos, TODOS llevaron lo mismo.
    const claves = new Set(
      alCobrar.mock.calls.map((c) => (c[0] as Record<string, unknown>)["claveIdempotencia"]),
    );
    const ejemplares = new Set(
      alCobrar.mock.calls.map((c) => (c[0] as Record<string, unknown>)["ejemplarId"]),
    );
    expect(claves.size).toBe(1);
    expect(ejemplares.size).toBe(1);
    expect(alCobrar.mock.calls.length).toBeLessThanOrEqual(2);
  });

  it("tras cobrar: «Cobrado», el número del ticket, «Imprimir ticket» y «Anular» y «Volver» al salón; NO hay «Nueva venta»", async () => {
    const { alNuevaVenta, anular } = await hojaDeLaMesa();
    await userEvent.click(boton("Cobrar"));
    await expect.element(page.getByText("Cobrado")).toBeVisible();
    await expect.element(page.getByText("Ticket N.º 7")).toBeVisible();
    await expect.element(boton("Imprimir ticket")).toBeVisible();
    await expect.element(boton("Anular")).toBeVisible();
    expect(page.getByRole("button", { name: "Nueva venta", exact: true }).elements()).toHaveLength(
      0,
    );
    await userEvent.click(boton("Volver"));
    expect(alNuevaVenta).toHaveBeenCalledTimes(1);
    expect(anular).not.toHaveBeenCalled();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("ANULAR el cobro: pide motivo, manda el ejemplar del cobro, queda «Anulado» y sigue «Volver»", async () => {
    const { anular, alNuevaVenta } = await hojaDeLaMesa();
    anular.mockResolvedValue({
      ok: true,
      dato: {
        ticketId: "ticket-1",
        numero: 7,
        estado: "ANULADO",
      },
    });
    await userEvent.click(boton("Cobrar"));
    await expect.element(page.getByText("Cobrado")).toBeVisible();
    await userEvent.click(boton("Anular"));
    const delCuadro = (nombre: string) =>
      page.getByRole("dialog").getByRole("button", { name: nombre, exact: true });
    await userEvent.click(delCuadro("Anular y devolver el dinero"));
    await expect.element(page.getByText("Escribí el motivo")).toBeVisible();
    expect(anular).not.toHaveBeenCalled();
    await userEvent.fill(page.getByRole("textbox", { name: /Motivo/ }), "Se cobró de más");
    await userEvent.click(delCuadro("Anular y devolver el dinero"));
    await expect.element(page.getByText("Anulado", { exact: true }).first()).toBeVisible();
    expect(anular).toHaveBeenCalledTimes(1);
    expect(pedidoDe(anular, 0)).toMatchObject({
      ticketId: "ticket-1",
      ejemplarBaseId: "ejemplar-1",
      motivo: "Se cobró de más",
    });
    await userEvent.click(boton("Volver"));
    expect(alNuevaVenta).toHaveBeenCalledTimes(1);
  });

  it("un rechazo del servidor sale como el genérico y se puede volver al cobro sin cobrar nada más", async () => {
    const { alCobrar } = await hojaDeLaMesa(() =>
      Promise.resolve({ ok: false, error: errorDeCodigo("CAJA_ACCION_NO_PERMITIDA") }),
    );
    await userEvent.click(boton("Cobrar"));
    await expect.element(page.getByText("No se pudo cobrar. No se cobró nada.")).toBeVisible();
    expect(alCobrar).toHaveBeenCalledTimes(1);
  });
});

describe("tras cobrar, sin permiso para devolver (DEC-PAN-138)", () => {
  const MOTIVO =
    "No tenés permiso para hacer esto. Pedíselo a alguien con el permiso «Devolver dinero de un cobro».";

  it.each([390, 1280])(
    "a %i px: «Anular» sale apagado con el permiso a pedir a la vista",
    async (ancho) => {
      await page.viewport(ancho, 844);
      await render(
        <ProveedorDelPermisoDeDevolver permiso={{ permitida: false, motivo: MOTIVO }}>
          <PantallaDeCobro
            cuenta={[]}
            total={TOTAL}
            preparado={LISTO}
            textos={textosDeCobrar()}
            cobrar={() => Promise.resolve({ ok: true, dato: VENTA })}
            anular={vi.fn()}
            imprimir={vi.fn()}
            alVolver={vi.fn()}
            alNuevaVenta={vi.fn()}
            cuentaExistente={{ cuentaId: "cuenta-1" }}
            ventaCobrada={VENTA}
          />
        </ProveedorDelPermisoDeDevolver>,
      );
      await expect
        .element(page.getByRole("button", { name: "Anular", exact: true }))
        .toBeDisabled();
      await expect.element(page.getByText(MOTIVO)).toBeVisible();
      // Con la letra normal y con la grande, «Anular» y su motivo no tapan «Imprimir ticket».
      try {
        for (const letra of ["", "24px"]) {
          document.documentElement.style.fontSize = letra;
          const caja = (nombre: string) =>
            page.getByRole("button", { name: nombre, exact: true }).element();
          const imprimir = caja("Imprimir ticket").getBoundingClientRect();
          const anular = (caja("Anular").parentElement as HTMLElement).getBoundingClientRect();
          expect(anular.top).toBeGreaterThanOrEqual(imprimir.bottom);
          expect(anular.width).toBeCloseTo(imprimir.width, 0);
          expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(ancho);
        }
      } finally {
        document.documentElement.style.fontSize = "";
      }
    },
  );
});

describe("cobrar sin respuesta", () => {
  it("agotados los reintentos avisa que quedó sin confirmar y deja volver a tocar «Cobrar», con la misma clave", async () => {
    let cortada = true;
    const { alCobrar } = await hojaDeLaMesa(() =>
      cortada
        ? Promise.reject(new Error("red cortada"))
        : Promise.resolve({ ok: true, dato: VENTA }),
    );
    await userEvent.click(boton("Cobrar"));
    await expect
      .element(
        page.getByText(
          "Todavía no figura el cobro. Volvé a tocar “Cobrar”: si el anterior entró, no se cobra dos veces.",
        ),
      )
      .toBeVisible();
    await expect.element(boton("Cobrar")).toBeEnabled();
    const antes = alCobrar.mock.calls.length;
    cortada = false;
    await userEvent.click(boton("Cobrar"));
    await vi.waitFor(() => {
      expect(alCobrar.mock.calls.length).toBe(antes + 1);
    });
    // El nuevo toque lleva la MISMA clave y el mismo pedido: no entra dos veces.
    expect(new Set(alCobrar.mock.calls.map((c) => JSON.stringify(c[0]))).size).toBe(1);
  });
});

describe("lo que se recuerda del cobro", () => {
  it("un rechazo del servidor olvida el envío: al recargar no se muestra un vuelto que no es", async () => {
    const registro = { llave: "yo:mesa:m1", anotar: vi.fn(), visto: vi.fn(), olvidar: vi.fn() };
    const cobrar = vi.fn<Cobrar>(() =>
      Promise.resolve({ ok: false, error: errorDeCodigo("CAJA_ACCION_NO_PERMITIDA") }),
    );
    await render(
      <PantallaDeCobro
        cuenta={[]}
        total={TOTAL}
        preparado={LISTO}
        textos={textosDeCobrar()}
        cobrar={cobrar}
        anular={vi.fn()}
        imprimir={vi.fn()}
        alVolver={vi.fn()}
        alNuevaVenta={vi.fn()}
        nuevoId={nuevoId}
        registro={registro}
        cuentaExistente={{ cuentaId: "cuenta-de-la-mesa" }}
      />,
    );
    await userEvent.click(boton("Cobrar"));
    await vi.waitFor(() => {
      expect(registro.olvidar).toHaveBeenCalled();
    });
    expect(registro.anotar).toHaveBeenCalledWith("cuenta-de-la-mesa", expect.any(String), "0.00");
  });
});

describe("«Ver si entró» (DEC-VEN-170)", () => {
  const NO_FIGURA =
    "Todavía no figura el cobro. Volvé a tocar “Cobrar”: si el anterior entró, no se cobra dos veces.";
  const REGISTRADA = { ...VENTA, aCuenta: false, habitacion: null, mesa: null };
  const cortada = () => Promise.reject(new Error("red cortada"));

  async function sinRespuesta(preguntar: PreguntarPorLaVenta) {
    const alCobrar = vi.fn<Cobrar>(cortada);
    await render(
      <ProveedorDeLaConsultaDeLaVenta preguntar={preguntar}>
        <PantallaDeCobro
          cuenta={[]}
          total={TOTAL}
          preparado={LISTO}
          textos={textosDeCobrar()}
          cobrar={alCobrar}
          anular={vi.fn()}
          imprimir={vi.fn()}
          alVolver={vi.fn()}
          alNuevaVenta={vi.fn()}
          cuentaExistente={{ cuentaId: "cuenta-de-la-mesa" }}
          nuevoId={nuevoId}
          esperaEntreVerificacionesMs={10}
        />
      </ProveedorDeLaConsultaDeLaVenta>,
    );
    await userEvent.fill(importes().first(), TOTAL.monto);
    await userEvent.click(boton("Cobrar"));
    await expect.element(boton("Ver si entró")).toBeVisible();
    return alCobrar;
  }

  it("si no figura, repite el aviso con la hora; pregunta por la cuenta y no reenvía el cobro", async () => {
    const preguntar = vi.fn<PreguntarPorLaVenta>(() => Promise.resolve({ ok: true, dato: null }));
    const alCobrar = await sinRespuesta(preguntar);
    const antes = alCobrar.mock.calls.length;
    await userEvent.click(boton("Ver si entró"));
    await expect.element(page.getByText(/Revisado a las \d{2}:\d{2}\./)).toBeVisible();
    await expect.element(page.getByText(NO_FIGURA, { exact: false })).toBeVisible();
    expect(preguntar).toHaveBeenCalledWith({ cuentaId: "cuenta-de-la-mesa" });
    expect(alCobrar.mock.calls.length).toBe(antes);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("si la consulta no contesta, lo dice y no afirma que revisó", async () => {
    await sinRespuesta(cortada);
    await userEvent.click(boton("Ver si entró"));
    await expect
      .element(page.getByText("No se pudo revisar si entró. Probá de nuevo cuando haya conexión."))
      .toBeVisible();
    expect(page.getByText(/Revisado a las/).elements()).toHaveLength(0);
  });

  it("si figura, muestra el resultado sin mandar otro cobro", async () => {
    const alCobrar = await sinRespuesta(() => Promise.resolve({ ok: true, dato: REGISTRADA }));
    const antes = alCobrar.mock.calls.length;
    await userEvent.click(boton("Ver si entró"));
    await expect.element(page.getByText("Ticket N.º 7")).toBeVisible();
    await expect.element(boton("Cobrar")).not.toBeInTheDocument();
    expect(alCobrar.mock.calls.length).toBe(antes);
  });

  it("dos toques seguidos preguntan una sola vez", async () => {
    let contestar: () => void = () => undefined;
    const preguntar = vi.fn<PreguntarPorLaVenta>(
      () =>
        new Promise((listo) => {
          contestar = () => {
            listo({ ok: true, dato: null });
          };
        }),
    );
    await sinRespuesta(preguntar);
    const elemento = boton("Ver si entró").element() as HTMLButtonElement;
    elemento.click();
    elemento.click();
    contestar();
    await expect.element(page.getByText(/Revisado a las/)).toBeVisible();
    expect(preguntar).toHaveBeenCalledTimes(1);
  });
});

describe("cobrar sin respuesta en un teléfono", () => {
  it.each(["24px", "28px"])("a 360×640 con letra %s es accesible", async (letra) => {
    await page.viewport(360, 640);
    try {
      document.documentElement.style.fontSize = letra;
      await hojaDeLaMesa(() => Promise.reject(new Error("red cortada")));
      await userEvent.fill(importes().first(), TOTAL.monto);
      await userEvent.click(boton("Cobrar"));
      await expect
        .element(page.getByText("Todavía no figura el cobro.", { exact: false }))
        .toBeVisible();
      expect(await violacionesDeAccesibilidad()).toEqual([]);
    } finally {
      document.documentElement.style.fontSize = "";
      await page.viewport(1280, 720);
    }
  });
});
