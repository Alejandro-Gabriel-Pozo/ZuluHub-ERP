import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { errorDeCodigo } from "../../../../../src/capacidades/experiencia/respuesta";
import { page, userEvent } from "vitest/browser";
import { tocar, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { GENERICO, INESPERADO } from "./ayudas-de-pruebas";
import { ProveedorDelPermisoDeDevolver } from "../../patrones/PermisoDeDevolver.cliente";
import type { IngresoListado } from "./modelo-de-ingreso-de-dinero";
import { importesAlLadoYALaDerecha } from "./renglones-con-letra-grande";
import { PantallaDeIngresoDeDinero } from "./PantallaDeIngresoDeDinero";

/**
 * «Ingreso de dinero» en Chromium: sin caja abierta el aviso; el pedido lleva su clave y SIN empresa ni sucursal; el doble toque es un ingreso; sin respuesta reintenta con la MISMA clave; sin quién
 * pagó muestra «Sin identificar» con «Confirmar» y «Cancelar»; registrado ofrece «Anular» con su motivo y queda «Anulado». Las acciones van simuladas.
 */
const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

beforeEach(() => {
  router.refresh.mockReset();
});

const MEDIOS = [
  { medioDePagoId: "m-ef", tipo: "EFECTIVO", nombre: null, cuentas: [] },
  {
    medioDePagoId: "m-tr",
    tipo: "TRANSFERENCIA",
    nombre: null,
    cuentas: [{ cuentaDeCobroId: "cu-1", nombre: "Banco" }],
  },
];
const CAJA = {
  cajaId: "caja-1",
  nombre: "Caja 1",
  ingresos: [] as IngresoListado[],
};
const listado = (cambios: Record<string, unknown> = {}) => ({
  id: "ing-9",
  importe: { monto: "800.00" },
  concepto: "Adelanto",
  quienPago: "Otra persona",
  anulado: false,
  devuelto: { monto: "0.00" },
  medios: [{ medioTipo: "TRANSFERENCIA", medioNombre: null, cuentaNombre: "Banco" }],
  ...cambios,
});
const HECHO = {
  ok: true,
  dato: { movimientoDeDineroId: "ing-1", yaExistia: false, sinIdentificar: false },
};
const PIDE_CONFIRMAR = { ok: false, error: errorDeCodigo("CAJA_INGRESO_SIN_IDENTIFICAR") };

function armar() {
  const registrar = vi.fn<(pedido: unknown) => Promise<unknown>>(() => Promise.resolve(HECHO));
  const anular = vi.fn<(pedido: unknown) => Promise<unknown>>(() =>
    Promise.resolve({ ok: true, dato: { yaExistia: false } }),
  );
  const devolver = vi.fn<(pedido: unknown) => Promise<unknown>>(() =>
    Promise.resolve({ ok: true, dato: { yaExistia: false } }),
  );
  const acciones = {
    devolver: devolver as unknown as (p: unknown) => Promise<never>,
    registrar: registrar as unknown as (p: unknown) => Promise<never>,
    anular: anular as unknown as (p: unknown) => Promise<never>,
  };
  return { registrar, anular, devolver, acciones };
}

const pantalla = (acciones: ReturnType<typeof armar>["acciones"], cajas = [CAJA]) => (
  <PantallaDeIngresoDeDinero cajas={cajas} medios={MEDIOS} acciones={acciones} />
);

async function cargar(quien = "Persona de ejemplo") {
  await userEvent.selectOptions(page.getByLabelText("Medio"), "m-tr");
  await userEvent.selectOptions(page.getByLabelText("Cuenta de cobro"), "cu-1");
  await userEvent.fill(page.getByLabelText("Importe"), "250,50");
  await userEvent.fill(page.getByLabelText("Por qué se cobró"), "Seña");
  if (quien !== "") await userEvent.fill(page.getByLabelText("Quién pagó"), quien);
}
/** La hoja se abre dentro de la lista: sus campos se buscan ahí (el formulario de arriba tiene los mismos nombres). */
const enLaLista = () => page.getByRole("list", { name: "Ingreso de dinero" });
const boton = (nombre: string) => page.getByRole("button", { name: nombre, exact: true });

/** ¿El navegador avisaría al salir ahora? (El aviso de datos sin guardar, DEC-PAN-141.) */
function avisaAlSalir(): boolean {
  const evento = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(evento);
  return evento.defaultPrevented;
}

describe("ingreso de dinero sin guardar", () => {
  it("vacío no avisa; con algo escrito avisa; «Cancelar» lo apaga", async () => {
    await render(pantalla(armar().acciones));
    expect(avisaAlSalir()).toBe(false);
    await cargar();
    await vi.waitFor(() => expect(avisaAlSalir()).toBe(true));
    await userEvent.click(boton("Cancelar"));
    await vi.waitFor(() => expect(avisaAlSalir()).toBe(false));
  });
});

describe("pantalla «Ingreso de dinero»", () => {
  it("sin caja abierta: «Abrí la caja para cobrar» y «Abrir caja»", async () => {
    await render(pantalla(armar().acciones, []));
    await expect.element(page.getByText("Abrí la caja para cobrar")).toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "Abrir caja" }))
      .toHaveAttribute("href", "/caja");
  });

  it("el botón apagado hasta tener medio e importe; el pedido lleva clave y ni empresa ni sucursal; doble toque = una llamada; es accesible", async () => {
    const a = armar();
    await render(pantalla(a.acciones));
    await expect.element(boton("Registrar ingreso")).toBeDisabled();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    await cargar();
    let liberar: () => void = () => undefined;
    a.registrar.mockImplementationOnce(
      () =>
        new Promise((resolver) => {
          liberar = () => {
            resolver(HECHO);
          };
        }),
    );
    const enviar = boton("Registrar ingreso");
    tocar(enviar);
    tocar(enviar);
    tocar(enviar);
    await vi.waitFor(() => {
      expect(a.registrar).toHaveBeenCalledTimes(1);
    });
    liberar();
    await expect.element(page.getByText("Ingreso registrado")).toBeVisible();
    expect(a.registrar).toHaveBeenCalledTimes(1);
    const pedido = a.registrar.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(pedido).toMatchObject({
      cajaId: "caja-1",
      medioDePagoId: "m-tr",
      cuentaDeCobroId: "cu-1",
      importe: "250.50",
      concepto: "Seña",
      quienPago: "Persona de ejemplo",
      confirmaSinIdentificar: false,
    });
    expect(String(pedido["claveDeIdempotencia"]).length).toBeGreaterThanOrEqual(16);
    expect(Object.keys(pedido)).not.toContain("sucursalId");
    expect(Object.keys(pedido)).not.toContain("empresaId");
    await expect.element(page.getByText("Transferencia · Banco")).toBeVisible();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("un resultado inesperado no se da por hecho: se reintenta con el mismo pedido y la misma clave", async () => {
    const a = armar();
    a.registrar.mockResolvedValueOnce(INESPERADO);
    await render(pantalla(a.acciones));
    await cargar();
    tocar(boton("Registrar ingreso"));
    await vi.waitFor(
      () => {
        expect(a.registrar).toHaveBeenCalledTimes(2);
      },
      { timeout: 6000 },
    );
    expect(a.registrar.mock.calls[1]?.[0]).toEqual(a.registrar.mock.calls[0]?.[0]);
  });

  it("un rechazo del servidor sale como el genérico", async () => {
    const a = armar();
    a.registrar.mockResolvedValueOnce(GENERICO);
    await render(pantalla(a.acciones));
    await cargar();
    tocar(boton("Registrar ingreso"));
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
  });

  it("sin quién pagó: «Sin identificar» y «Confirmar» manda el mismo pedido confirmado", async () => {
    const a = armar();
    a.registrar.mockResolvedValueOnce(PIDE_CONFIRMAR);
    a.registrar.mockResolvedValueOnce({
      ok: true,
      dato: { movimientoDeDineroId: "ing-2", yaExistia: false, sinIdentificar: true },
    });
    await render(pantalla(a.acciones));
    await cargar("");
    tocar(boton("Registrar ingreso"));
    await expect.element(page.getByText("Sin identificar")).toBeVisible();
    await expect.element(boton("Cancelar")).toBeVisible();
    tocar(boton("Confirmar"));
    await expect.element(page.getByText("Ingreso registrado")).toBeVisible();
    expect(a.registrar.mock.calls[1]?.[0]).toMatchObject({ confirmaSinIdentificar: true });
    await expect.element(page.getByText("Sin identificar")).toBeVisible();
  });

  it("sin quién pagó, «Cancelar» vacía el formulario y no manda nada más", async () => {
    const a = armar();
    a.registrar.mockResolvedValueOnce(PIDE_CONFIRMAR);
    await render(pantalla(a.acciones));
    await cargar("");
    tocar(boton("Registrar ingreso"));
    await expect.element(page.getByText("Sin identificar")).toBeVisible();
    tocar(boton("Cancelar"));
    await expect.element(boton("Registrar ingreso")).toBeDisabled();
    await expect.element(page.getByLabelText("Importe")).toHaveValue("");
    expect(a.registrar).toHaveBeenCalledTimes(1);
  });

  it("registrado: «Anular» pide motivo, un doble toque es una anulación y queda «Anulado»; después otro ingreso arranca vacío", async () => {
    const a = armar();
    await render(pantalla(a.acciones));
    await cargar();
    tocar(boton("Registrar ingreso"));
    await expect.element(page.getByText("Ingreso registrado")).toBeVisible();
    tocar(boton("Anular"));
    await expect.element(boton("Anular")).toBeDisabled();
    await userEvent.fill(page.getByLabelText("Motivo"), "Error de carga");
    let liberar: () => void = () => undefined;
    a.anular.mockImplementationOnce(
      () =>
        new Promise((resolver) => {
          liberar = () => {
            resolver({ ok: true, dato: { yaExistia: false } });
          };
        }),
    );
    const anular = boton("Anular");
    tocar(anular);
    tocar(anular);
    await vi.waitFor(() => {
      expect(a.anular).toHaveBeenCalledTimes(1);
    });
    liberar();
    await expect.element(page.getByText("Anulado", { exact: true })).toBeVisible();
    expect(a.anular).toHaveBeenCalledTimes(1);
    expect(a.anular.mock.calls[0]?.[0]).toMatchObject({
      movimientoDeDineroId: "ing-1",
      motivo: "Error de carga",
    });
    tocar(boton("Registrar ingreso"));
    await expect.element(page.getByLabelText("Importe")).toHaveValue("");
  });

  it("los ingresos de la sesión se listan con medio, concepto y quién; el anulado se marca y no se anula de nuevo; sin nombre dice «Sin identificar»; es accesible", async () => {
    await render(
      pantalla(armar().acciones, [
        {
          ...CAJA,
          ingresos: [
            listado(),
            listado({ id: "ing-8", importe: { monto: "90.00" }, quienPago: null, anulado: true }),
          ],
        },
      ] as never),
    );
    const lista = page.getByRole("list", { name: "Ingreso de dinero" });
    await expect.element(lista).toBeVisible();
    await expect.element(page.getByText("Adelanto · Otra persona")).toBeVisible();
    await expect.element(page.getByText("Transferencia · Banco").first()).toBeVisible();
    await expect.element(page.getByText("$ 800,00")).toBeVisible();
    await expect.element(page.getByText("Sin identificar")).toBeVisible();
    await expect.element(page.getByText("Anulado", { exact: true })).toBeVisible();
    expect(boton("Anular").elements()).toHaveLength(1);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it.each(["recién registrado", "de la lista"])(
    "la hoja «Anular» (%s) toma el foco en «Motivo»; al cancelar vuelve a «Anular» y al anular queda en la tarjeta",
    async (cual) => {
      const a = armar();
      const deLaLista = cual === "de la lista";
      await render(pantalla(a.acciones, deLaLista ? [{ ...CAJA, ingresos: [listado()] }] : [CAJA]));
      if (!deLaLista) {
        await cargar();
        tocar(boton("Registrar ingreso"));
        await expect.element(page.getByText("Ingreso registrado")).toBeVisible();
      }
      await boton("Anular").click();
      await expect.element(page.getByLabelText("Motivo").last()).toHaveFocus();
      // En la lista hay además el «Cancelar» del formulario: el de la hoja es el último.
      await page.getByRole("button", { name: "Cancelar", exact: true }).last().click();
      await expect.element(boton("Anular")).toHaveFocus();
      await userEvent.keyboard("{Enter}");
      await userEvent.fill(page.getByLabelText("Motivo").last(), "Era de otro día");
      await boton("Anular").click();
      await vi.waitFor(() => {
        expect(a.anular).toHaveBeenCalledTimes(1);
        expect(document.activeElement?.textContent).toContain(
          deLaLista ? "Anular" : "Ingreso registrado",
        );
        expect(document.activeElement).not.toBe(document.body);
      });
    },
  );

  it("la hoja «Devolver» toma el foco en «Medio»; al cancelar vuelve a «Devolver» y al devolver queda en la tarjeta", async () => {
    const a = armar();
    await render(pantalla(a.acciones, [{ ...CAJA, ingresos: [listado()] }] as never));
    await boton("Devolver").click();
    await expect.element(enLaLista().getByLabelText("Medio")).toHaveFocus();
    await enLaLista().getByRole("button", { name: "Cancelar", exact: true }).click();
    await expect.element(boton("Devolver")).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await userEvent.selectOptions(enLaLista().getByLabelText("Medio"), "m-tr");
    await userEvent.selectOptions(enLaLista().getByLabelText("Cuenta de cobro"), "cu-1");
    await userEvent.fill(enLaLista().getByLabelText("Importe"), "300");
    await userEvent.fill(enLaLista().getByLabelText("Motivo"), "Se arrepintió");
    await boton("Devolver").click();
    await vi.waitFor(() => {
      expect(router.refresh).toHaveBeenCalledTimes(1);
      expect(document.activeElement?.tagName).toBe("LI");
    });
  });

  it("desde la lista: «Anular» pide motivo, un doble toque es una anulación de ESE ingreso y vuelve a leer la pantalla", async () => {
    const a = armar();
    await render(pantalla(a.acciones, [{ ...CAJA, ingresos: [listado()] }] as never));
    tocar(boton("Anular"));
    await userEvent.fill(page.getByLabelText("Motivo"), "Era de otro día");
    let liberar: () => void = () => undefined;
    a.anular.mockImplementationOnce(
      () =>
        new Promise((resolver) => {
          liberar = () => {
            resolver({ ok: true, dato: { yaExistia: false } });
          };
        }),
    );
    const anular = boton("Anular");
    tocar(anular);
    tocar(anular);
    await vi.waitFor(() => {
      expect(a.anular).toHaveBeenCalledTimes(1);
    });
    expect(a.anular.mock.calls[0]?.[0]).toMatchObject({
      movimientoDeDineroId: "ing-9",
      motivo: "Era de otro día",
    });
    liberar();
    await vi.waitFor(() => {
      expect(router.refresh).toHaveBeenCalledTimes(1);
    });
  });

  it("«Devolver»: pide medio, importe y motivo; el doble toque es una sola devolución de ESE ingreso desde ESA caja, con clave y sin empresa; vuelve a leer; es accesible", async () => {
    const a = armar();
    await render(pantalla(a.acciones, [{ ...CAJA, ingresos: [listado()] }] as never));
    tocar(boton("Devolver"));
    await expect.element(boton("Devolver")).toBeDisabled();
    await userEvent.selectOptions(enLaLista().getByLabelText("Medio"), "m-tr");
    await userEvent.selectOptions(enLaLista().getByLabelText("Cuenta de cobro"), "cu-1");
    await userEvent.fill(enLaLista().getByLabelText("Importe"), "300");
    await expect.element(boton("Devolver")).toBeDisabled();
    await userEvent.fill(enLaLista().getByLabelText("Motivo"), "Canceló la visita");
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    let liberar: () => void = () => undefined;
    a.devolver.mockImplementationOnce(
      () =>
        new Promise((resolver) => {
          liberar = () => {
            resolver({ ok: true, dato: { yaExistia: false } });
          };
        }),
    );
    const devolver = boton("Devolver");
    tocar(devolver);
    tocar(devolver);
    await vi.waitFor(() => {
      expect(a.devolver).toHaveBeenCalledTimes(1);
    });
    const pedido = a.devolver.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(Object.keys(pedido).sort()).toEqual([
      "cajaId",
      "claveDeIdempotencia",
      "cuentaDeCobroId",
      "importe",
      "ingresoId",
      "medioDePagoId",
      "motivo",
    ]);
    expect(pedido).toMatchObject({
      cajaId: "caja-1",
      ingresoId: "ing-9",
      medioDePagoId: "m-tr",
      cuentaDeCobroId: "cu-1",
      importe: "300.00",
      motivo: "Canceló la visita",
    });
    liberar();
    await vi.waitFor(() => {
      expect(router.refresh).toHaveBeenCalledTimes(1);
    });
    await expect.element(enLaLista().getByLabelText("Motivo")).not.toBeInTheDocument();
    expect(a.anular).not.toHaveBeenCalled();
  });

  it("lo devuelto se muestra con «Devolución» y su importe; sin nada devuelto no aparece; el anulado no ofrece «Devolver»", async () => {
    await render(
      pantalla(armar().acciones, [
        {
          ...CAJA,
          ingresos: [
            listado({ devuelto: { monto: "300.00" } }),
            listado({ id: "ing-8", anulado: true }),
          ],
        },
      ] as never),
    );
    await expect.element(page.getByText("Devolución")).toBeVisible();
    await expect.element(page.getByText("$ 300,00")).toBeVisible();
    expect(page.getByText("Devolución").elements()).toHaveLength(1);
    expect(boton("Devolver").elements()).toHaveLength(1);
  });

  it("si el servidor rechaza la devolución, la hoja queda abierta con el aviso y no se vuelve a leer", async () => {
    const a = armar();
    a.devolver.mockImplementationOnce(() => Promise.resolve(GENERICO));
    await render(pantalla(a.acciones, [{ ...CAJA, ingresos: [listado()] }] as never));
    tocar(boton("Devolver"));
    await userEvent.selectOptions(enLaLista().getByLabelText("Medio"), "m-ef");
    await userEvent.fill(enLaLista().getByLabelText("Importe"), "900");
    await userEvent.fill(enLaLista().getByLabelText("Motivo"), "Todo");
    tocar(boton("Devolver"));
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
    await expect.element(enLaLista().getByLabelText("Motivo")).toHaveValue("Todo");
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it("el ingreso que está en el resultado de arriba no se repite en la lista", async () => {
    await render(
      pantalla(armar().acciones, [{ ...CAJA, ingresos: [listado({ id: "ing-1" })] }] as never),
    );
    await expect.element(page.getByRole("list", { name: "Ingreso de dinero" })).toBeVisible();
    await cargar();
    tocar(boton("Registrar ingreso"));
    await expect.element(page.getByText("Ingreso registrado")).toBeVisible();
    expect(page.getByRole("list", { name: "Ingreso de dinero" }).elements()).toHaveLength(0);
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });
});

describe("«Devolver» sin permiso en la pantalla entera (DEC-PAN-138)", () => {
  const MOTIVO =
    "No tenés permiso para hacer esto. Pedíselo a alguien con el permiso «Devolver dinero de un cobro».";

  it.each([390, 1280])(
    "a %i px: el motivo va en la tarjeta del primer ingreso, no entre «Registrar ingreso» y la lista",
    async (ancho) => {
      await page.viewport(ancho, 844);
      const ingresos = [listado({ id: "a", anulado: true }), listado(), listado({ id: "c" })];
      await render(
        <ProveedorDelPermisoDeDevolver permiso={{ permitida: false, motivo: MOTIVO }}>
          {pantalla(armar().acciones, [{ ...CAJA, ingresos }])}
        </ProveedorDelPermisoDeDevolver>,
      );
      await expect.element(page.getByText(MOTIVO)).toBeVisible();
      const motivo = page.getByText(MOTIVO).element();
      const tarjetas = enLaLista().element().querySelectorAll("li");
      expect(motivo.closest("li")).toBe(tarjetas[1]);
      expect(tarjetas[1]?.lastElementChild).toBe(motivo);
      for (const devolver of page.getByRole("button", { name: "Devolver" }).elements())
        await expect.element(devolver).toHaveAccessibleDescription(MOTIVO);
      expect(await violacionesDeAccesibilidad()).toEqual([]);
    },
  );
});

describe("«Anular» un ingreso en efectivo sin el permiso de devolver (DEC-CAJ-143)", () => {
  const MOTIVO =
    "No tenés permiso para hacer esto. Pedíselo a alguien con el permiso «Devolver dinero de un cobro».";
  const EFECTIVO = [{ medioTipo: "EFECTIVO", medioNombre: null, cuentaNombre: null }];
  const sinPermiso = (acciones: ReturnType<typeof armar>["acciones"], cajas = [CAJA]) => (
    <ProveedorDelPermisoDeDevolver permiso={{ permitida: false, motivo: MOTIVO }}>
      {pantalla(acciones, cajas)}
    </ProveedorDelPermisoDeDevolver>
  );
  const motivosVisibles = () =>
    page
      .getByText(MOTIVO)
      .elements()
      .filter((e) => e.getClientRects().length > 0);

  it.each([390, 1280])(
    "a %i px: en la lista, apagado el de efectivo (también mixto) y activo el de transferencia",
    async (ancho) => {
      await page.viewport(ancho, 844);
      const ingresos = [
        listado({ id: "efectivo", medios: EFECTIVO }),
        listado({ id: "mixto", medios: [...listado().medios, ...EFECTIVO] }),
        listado({ id: "transferencia" }),
      ];
      await render(sinPermiso(armar().acciones, [{ ...CAJA, ingresos }]));
      const anular = page.getByRole("button", { name: "Anular", exact: true }).elements();
      expect(anular.map((b) => (b as HTMLButtonElement).disabled)).toEqual([true, true, false]);
      await expect.element(anular[0] as HTMLElement).toHaveAccessibleDescription(MOTIVO);
      await expect.element(anular[2] as HTMLElement).not.toHaveAccessibleDescription(MOTIVO);
      expect(motivosVisibles()).toHaveLength(1);
      expect(await violacionesDeAccesibilidad()).toEqual([]);
    },
  );

  it("con la hoja «Anular» de una transferencia abierta, el motivo no queda pegado a ella: pasa a la tarjeta siguiente", async () => {
    const ingresos = [
      listado({ id: "transferencia" }),
      listado({ id: "efectivo", medios: EFECTIVO }),
    ];
    await render(sinPermiso(armar().acciones, [{ ...CAJA, ingresos }]));
    await userEvent.click(
      page.getByRole("button", { name: "Anular", exact: true }).elements()[0] as HTMLElement,
    );
    await expect.element(page.getByRole("button", { name: "Cancelar" }).last()).toBeVisible();
    const tarjetas = enLaLista().element().querySelectorAll("li");
    expect(motivosVisibles()).toHaveLength(1);
    expect(tarjetas[0]?.textContent).not.toContain(MOTIVO);
    expect(tarjetas[1]?.textContent).toContain(MOTIVO);
  });

  it("el propio de hoy se anula aunque sea en efectivo, recién registrado o en la lista; el de otro día u otra persona sigue apagado (DEC-CAJ-160)", async () => {
    const ingresos = [
      listado({ id: "propio", medios: EFECTIVO, propioDeHoy: true }),
      listado({ id: "otro", medios: EFECTIVO }),
    ];
    await render(sinPermiso(armar().acciones, [{ ...CAJA, ingresos }]));
    await userEvent.selectOptions(page.getByLabelText("Medio"), "m-ef");
    await userEvent.fill(page.getByLabelText("Importe"), "800");
    await userEvent.fill(page.getByLabelText("Por qué se cobró"), "Seña");
    await userEvent.fill(page.getByLabelText("Quién pagó"), "Persona de ejemplo");
    await userEvent.click(boton("Registrar ingreso"));
    await expect.element(page.getByText("Ingreso registrado")).toBeVisible();
    const anular = page.getByRole("button", { name: "Anular", exact: true }).elements();
    expect(anular.map((b) => (b as HTMLButtonElement).disabled)).toEqual([false, false, true]);
    await expect.element(anular[2] as HTMLElement).toHaveAccessibleDescription(MOTIVO);
    expect(motivosVisibles()).toHaveLength(1);
  });
});

describe("una seña de reserva en la lista de ingresos", () => {
  it("se muestra sin «Devolver» ni «Anular»; los demás ingresos los conservan", async () => {
    const ingresos = [
      listado({ id: "sena", concepto: "Seña de la estadía", deReserva: true }),
      listado({ id: "cuenta", concepto: "Cobranza", deCuentaCorriente: true }),
      listado({ id: "comun" }),
    ];
    await render(pantalla(armar().acciones, [{ ...CAJA, ingresos }]));
    await expect.element(page.getByText("Seña de la estadía", { exact: false })).toBeVisible();
    expect(page.getByRole("button", { name: "Anular", exact: true }).elements()).toHaveLength(1);
    expect(page.getByRole("button", { name: "Devolver", exact: true }).elements()).toHaveLength(1);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });
});

describe("el aviso de la hoja «Anular» según quién mira (DEC-CAJ-145)", () => {
  const abrirAnular = async (permitida: boolean) => {
    await render(
      <ProveedorDelPermisoDeDevolver permiso={{ permitida, motivo: permitida ? null : "x" }}>
        {pantalla(armar().acciones, [{ ...CAJA, ingresos: [listado()] }])}
      </ProveedorDelPermisoDeDevolver>,
    );
    await boton("Anular").click();
  };
  const PRIMERA = "Anular es solo si el dinero nunca entró o se registró mal.";

  it("quien puede devolver: que use «Devolver»", async () => {
    await abrirAnular(true);
    await expect
      .element(page.getByText(`${PRIMERA} Si le devolvés plata al cliente, usá «Devolver».`))
      .toBeVisible();
  });

  it("quien no puede: a quién pedírselo, con el nombre del permiso del catálogo", async () => {
    await abrirAnular(false);
    await expect
      .element(
        page.getByText(
          `${PRIMERA} Si hay que devolverle plata al cliente, pedíselo a alguien con el permiso «Devolver dinero de un cobro».`,
        ),
      )
      .toBeVisible();
    expect(document.body.textContent).not.toContain("usá «Devolver»");
  });
});

describe("«Ingreso de dinero» con letra grande", () => {
  it.each([360, 390])(
    "a %i px y 24 px: un importe largo recién registrado y la lista no corren la página de costado",
    async (ancho) => {
      await page.viewport(ancho, 844);
      document.documentElement.style.fontSize = "24px";
      try {
        const ingresos = [listado({ importe: { monto: "1234567.89" } })];
        await render(pantalla(armar().acciones, [{ ...CAJA, ingresos }]));
        await userEvent.selectOptions(page.getByLabelText("Medio"), "m-tr");
        await userEvent.selectOptions(page.getByLabelText("Cuenta de cobro"), "cu-1");
        await userEvent.fill(page.getByLabelText("Importe"), "1234567,89");
        await userEvent.fill(page.getByLabelText("Por qué se cobró"), "Seña");
        await userEvent.fill(page.getByLabelText("Quién pagó"), "Persona de ejemplo");
        await userEvent.click(boton("Registrar ingreso"));
        await expect.element(page.getByText("Ingreso registrado")).toBeVisible();
        expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(ancho);
      } finally {
        document.documentElement.style.fontSize = "";
      }
    },
  );
});

describe("la lista de ingresos: el importe queda a la derecha", () => {
  it("a 390 px con letra normal y un medio de nombre largo", async () => {
    await page.viewport(390, 1400);
    const medios = [
      {
        medioTipo: "TRANSFERENCIA",
        medioNombre: "Transferencia o depósito en la cuenta corriente",
        cuentaNombre: "Banco de la Provincia, sucursal centro",
      },
    ];
    await render(pantalla(armar().acciones, [{ ...CAJA, ingresos: [listado({ medios })] }]));
    importesAlLadoYALaDerecha();
  });
});
