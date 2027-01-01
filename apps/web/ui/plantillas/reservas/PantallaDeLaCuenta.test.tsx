import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import {
  ANCHOS_Y_LETRAS,
  conAnchoYLetra,
  dentroDelArmazon,
  salidaTocableConFoco,
  sinDesborde,
  sinFallasDeAccesibilidad,
} from "../../pruebas/anchos-de-avisos";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import "../../tokens.css";
import { armarLaCuenta, type CuentaLeida } from "./modelo-de-la-cuenta";
import { PantallaDeLaCuenta } from "./PantallaDeLaCuenta";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => undefined, push: () => undefined }),
  usePathname: () => "/reservas",
}));

/** «Cuenta de la estadía» en Chromium real (DEC-RES-115). Previene: un pase mandado dos veces, un aviso que frena o un botón apagado que no dice qué pedir. */
const CUENTA: CuentaLeida = {
  habitacion: "101",
  titular: "Ana Pérez",
  entrada: "2026-12-26",
  salida: "2026-12-28",
  parteId: "c-1",
  delCliente: null,
  abierta: true,
  nochesSinPrecio: [],
  admitePrecio: true,
  opcionesDePrecio: null,
  entro: true,
  saldo: "1100.00",
  cargos: [
    {
      id: "a",
      fecha: "2026-12-26",
      concepto: "Alojamiento",
      ticket: null,
      esConsumo: false,
      importe: "1000.00",
      anulado: false,
    },
    {
      id: "b",
      fecha: "2026-12-26",
      concepto: null,
      ticket: 14,
      ticketId: "t14",
      esConsumo: true,
      importe: "100.00",
      anulado: false,
    },
  ],
  noches: [
    {
      renglonId: "r2",
      noche: "2026-12-27",
      concepto: "Alojamiento",
      importe: "1000.00",
      desde: "2026-12-28",
    },
  ],
  paraPasar: ["r1"],
};
const FALTA = "Falta el documento del cliente. Puede hacer falta para facturar.";
const SI = { permitida: true, motivo: null };
const boton = () => page.getByRole("button", { name: "Pasar las noches a la cuenta" });

describe("PantallaDeLaCuenta", () => {
  it("muestra cargos, saldo y las noches sin pasar con desde cuándo; un doble toque manda una sola vez", async () => {
    const accion = vi.fn<AccionDeFormulario>(() => new Promise(() => undefined));
    await render(
      <PantallaDeLaCuenta cuenta={armarLaCuenta(CUENTA, "res")} pasar={{ accion, motivo: null }} />,
    );
    await expect.element(page.getByText("Ticket N.º 14")).toBeVisible();
    await expect.element(page.getByText("Habitación 101 · Ana Pérez")).toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "Volver" }))
      .toHaveAttribute("href", "/reservas/reserva?id=res");
    // Un solo «Saldo», con el número que manda el servidor, y ningún «Total» mientras no haya cobros.
    expect(page.getByText("Saldo").all()).toHaveLength(1);
    await expect.element(page.getByText(/Total/)).not.toBeInTheDocument();
    await expect.element(page.getByText("Se puede pasar desde el 28/12/2026.")).toBeVisible();
    await expect.element(page.getByText(FALTA)).not.toBeInTheDocument();
    await userEvent.dblClick(boton());
    await vi.waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("sin documento avisa con acceso a la ficha y el botón sigue; sin permiso dice cuál pedir", async () => {
    await render(
      <PantallaDeLaCuenta
        cuenta={armarLaCuenta({ ...CUENTA, delCliente: "SIN_DOCUMENTO", cargos: [] }, "res")}
        pasar={{ accion: undefined, motivo: "Pedilo a quien pasa noches." }}
      />,
    );
    await expect
      .element(page.getByRole("link", { name: FALTA }))
      .toHaveAttribute("href", "/clientes/c-1");
    // Con noches pendientes la lista no está vacía: no se dice que no hay cargos.
    await expect.element(page.getByText(/Todavía no hay cargos/)).not.toBeInTheDocument();
    await expect.element(boton()).toBeDisabled();
    await expect.element(page.getByText("Pedilo a quien pasa noches.")).toBeVisible();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  const NO = { permitida: false, motivo: "Pedíselo a quien puede." };
  const pintar = (cuenta: CuentaLeida, ofertas: Parameters<typeof armarLaCuenta>[2]) =>
    render(<PantallaDeLaCuenta cuenta={armarLaCuenta(cuenta, "res", ofertas)} />);
  const SIN_CLIENTE: CuentaLeida = {
    ...CUENTA,
    delCliente: "SIN_CLIENTE",
    parteId: null,
    abierta: false,
  };

  it("el consumo con número abre la ficha de su ticket; lo demás no es un enlace", async () => {
    await pintar(CUENTA, { vincular: SI, entrada: SI, ajustarPrecio: SI });
    await expect
      .element(page.getByRole("link", { name: /14/ }))
      .toHaveAttribute("href", "/ventas/tickets-del-dia/t14");
    // Se toca con el dedo: el piso de la operación.
    const enlace = page.getByRole("link", { name: /14/ }).element();
    expect(enlace.getBoundingClientRect().height).toBeGreaterThanOrEqual(48);
    await expect.element(page.getByRole("link", { name: "Alojamiento" })).not.toBeInTheDocument();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("sin cliente: el botón apagado dice que primero se vincule uno, con su acceso", async () => {
    await pintar(
      { ...SIN_CLIENTE, entro: false },
      { vincular: SI, entrada: SI, ajustarPrecio: SI },
    );
    await expect.element(boton()).toBeDisabled();
    await expect
      .element(page.getByText("Para pasar las noches, primero vinculá un cliente."))
      .toBeVisible();
    // Una traba por vez: la de la entrada aparece después.
    await expect.element(page.getByText(/primero registrá la entrada/)).not.toBeInTheDocument();
    await expect
      .element(page.getByRole("link", { name: "Vincular cliente" }))
      .toHaveAttribute("href", "/reservas/reserva?id=res");
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("sin cliente y sin permiso: dice a quién pedírselo y no ofrece el enlace", async () => {
    await pintar(SIN_CLIENTE, { vincular: NO, entrada: SI, ajustarPrecio: SI });
    await expect.element(boton()).toBeDisabled();
    await expect.element(page.getByText("Pedíselo a quien puede.")).toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "Vincular cliente" }))
      .not.toBeInTheDocument();
  });

  it("sin la entrada registrada: lo dice una sola vez, con acceso a la reserva, sin «Se puede pasar desde el»", async () => {
    await pintar({ ...CUENTA, entro: false }, { vincular: SI, entrada: SI, ajustarPrecio: SI });
    await expect.element(boton()).toBeDisabled();
    expect(
      page.getByText("Para pasar las noches, primero registrá la entrada del huésped.").all(),
    ).toHaveLength(1);
    await expect.element(page.getByText(/Se puede pasar desde el/)).not.toBeInTheDocument();
    await expect
      .element(page.getByRole("link", { name: "Ver reserva" }))
      .toHaveAttribute("href", "/reservas/reserva?id=res");
  });

  it("con la lista vacía entera lo dice, sin título de noches ni botón", async () => {
    await render(
      <PantallaDeLaCuenta cuenta={armarLaCuenta({ ...CUENTA, cargos: [], noches: [] }, "res")} />,
    );
    await expect.element(page.getByText("Todavía no hay cargos en esta cuenta.")).toBeVisible();
    await expect.element(page.getByText("Noches sin pasar a la cuenta")).not.toBeInTheDocument();
    await expect.element(boton()).not.toBeInTheDocument();
  });

  it("con una noche sin precio lo dice sobre el saldo, ofrece «Poner precio» y no traba el pase", async () => {
    const accion = vi.fn<AccionDeFormulario>(() => new Promise(() => undefined));
    const cuenta = armarLaCuenta(
      {
        ...CUENTA,
        nochesSinPrecio: ["2026-12-28"],
        opcionesDePrecio: { faltaParaLasTarifas: null, tarifas: [], hayConcepto: true },
      },
      "res",
      { vincular: SI, entrada: SI, ajustarPrecio: SI },
    );
    await render(<PantallaDeLaCuenta cuenta={cuenta} pasar={{ accion, motivo: null }} />);
    await expect.element(page.getByText("El saldo no incluye 1 noche sin precio.")).toBeVisible();
    await expect.element(page.getByText("Sin precio", { exact: true })).toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "Poner precio" }))
      .toHaveAttribute("href", "/reservas/reserva?id=res");
    await expect.element(boton()).toBeEnabled();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("sin permiso para registrar la entrada: dice a quién pedírselo y no ofrece el enlace", async () => {
    await pintar({ ...CUENTA, entro: false }, { vincular: SI, entrada: NO, ajustarPrecio: SI });
    await expect.element(boton()).toBeDisabled();
    await expect.element(page.getByText("Pedíselo a quien puede.")).toBeVisible();
    await expect.element(page.getByRole("link", { name: "Ver reserva" })).not.toBeInTheDocument();
  });

  it("con una tarifa que sirve pero sin «ajustar el precio» y sin noche escrita a mano, «Poner precio» igual lleva a la ficha: ahí se elige la tarifa", async () => {
    await pintar(
      {
        ...CUENTA,
        nochesSinPrecio: ["2026-12-28"],
        opcionesDePrecio: {
          faltaParaLasTarifas: null,
          tarifas: [{ tarifaId: "t1", nombre: "Rack", noches: [], total: "1.00" }],
          hayConcepto: true,
        },
      },
      { vincular: SI, entrada: SI, ajustarPrecio: NO },
    );
    await expect
      .element(page.getByRole("link", { name: "Poner precio" }))
      .toHaveAttribute("href", "/reservas/reserva?id=res");
  });

  it("el botón va pegado a las noches que pasa: antes de las que todavía no se pueden", async () => {
    const accion = vi.fn<AccionDeFormulario>(() => new Promise(() => undefined));
    const cuenta: CuentaLeida = {
      ...CUENTA,
      noches: [
        {
          renglonId: "r1",
          noche: "2026-12-26",
          concepto: "Noche de hoy",
          importe: "10.00",
          desde: null,
        },
        ...CUENTA.noches,
      ],
    };
    await render(
      <PantallaDeLaCuenta cuenta={armarLaCuenta(cuenta, "res")} pasar={{ accion, motivo: null }} />,
    );
    const despuesDe = (a: Element, b: Element) =>
      (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    const hoy = page.getByText("Noche de hoy").element();
    const futura = page.getByText("Se puede pasar desde el 28/12/2026.").element();
    expect(despuesDe(hoy, boton().element())).toBe(true);
    expect(despuesDe(boton().element(), futura)).toBe(true);
    expect(despuesDe(futura, page.getByText("Saldo").element())).toBe(true);
  });

  it("a 360 px la fecha queda a la izquierda y el importe a la derecha; con letra grande baja sin salirse", async () => {
    await page.viewport(360, 700);
    await pintar(
      {
        ...CUENTA,
        noches: [],
        cargos: [
          {
            id: "a",
            fecha: "2026-12-26",
            concepto: "Habitación doble matrimonial con vista al río y con desayuno incluido",
            ticket: null,
            esConsumo: false,
            importe: "1234567.00",
            anulado: true,
          },
        ],
      },
      { vincular: SI, entrada: SI, ajustarPrecio: SI },
    );
    const caja = (t: string | RegExp) => page.getByText(t).element().getBoundingClientRect();
    expect(caja("26/12/2026").right).toBeLessThanOrEqual(caja("$ 1.234.567,00").left);
    expect(caja(/Habitación doble matrimonial.*Anulado/).top).toBeGreaterThanOrEqual(
      caja("26/12/2026").bottom - 1,
    );
    document.documentElement.style.fontSize = "28px";
    try {
      expect(caja("$ 1.234.567,00").right).toBeLessThanOrEqual(360);
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(360);
    } finally {
      document.documentElement.style.fontSize = "";
    }
  });

  describe.each(["system-ui", '"DejaVu Sans", Verdana, sans-serif'])(
    "los cobros a 360 px con %s",
    (letra) => {
      it.each([16, 24, 28])(
        "con letra de %i px los millones del cobro y del saldo no se parten ni se salen",
        async (tamano) => {
          await page.viewport(360, 740);
          document.documentElement.style.fontSize = `${String(tamano)}px`;
          document.body.style.fontFamily = letra;
          try {
            await pintar(
              {
                ...CUENTA,
                noches: [],
                cargos: [],
                cobros: [{ id: "p", fecha: "2026-12-26", importe: "98765432.10" }],
                saldo: "-98765432.10",
              },
              { vincular: SI, entrada: SI, ajustarPrecio: SI },
            );
            await expect.element(page.getByRole("heading", { name: "Cobros" })).toBeVisible();
            expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(360);
            const importes = [...document.querySelectorAll("span, strong")].filter(
              (e) => e.children.length === 0 && e.textContent.includes("98.765.432,10"),
            );
            expect(importes.length).toBeGreaterThanOrEqual(2);
            for (const importe of importes) {
              const rango = document.createRange();
              rango.selectNodeContents(importe);
              expect(rango.getClientRects()).toHaveLength(1);
              expect(importe.getBoundingClientRect().right).toBeLessThanOrEqual(360);
            }
          } finally {
            document.documentElement.style.fontSize = "";
            document.body.style.fontFamily = "";
          }
        },
      );
    },
  );
});

describe("los cobros anulados", () => {
  it("un cobro anulado lo dice y no ofrece «Anular»; el vigente sí", async () => {
    const cuenta = armarLaCuenta(
      {
        ...CUENTA,
        cobros: [
          { id: "p1", fecha: "2026-12-26", importe: "80.00", anulado: true, sePuedeAnular: false },
          { id: "p2", fecha: "2026-12-26", importe: "90.00", anulado: false, sePuedeAnular: true },
          // Vigente, pero con la caja cerrada o ya facturada: el servidor dice que no se ofrece.
          { id: "p3", fecha: "2026-12-26", importe: "70.00", anulado: false, sePuedeAnular: false },
        ],
      },
      "r-1",
      { vincular: SI, entrada: SI, ajustarPrecio: SI },
    );
    expect(cuenta.cobros?.anulables).toEqual(["p2"]);
    await render(
      <PantallaDeLaCuenta
        cuenta={cuenta}
        anular={(id) =>
          cuenta.cobros?.anulables.includes(id) === true ? <button>Anular</button> : null
        }
      />,
    );
    await expect.element(page.getByText("Anulado")).toBeVisible();
    expect(page.getByRole("button", { name: "Anular" }).elements()).toHaveLength(1);
  });
});

describe("PantallaDeLaCuenta: sin tarifa, en un celular", () => {
  const pintar = (crearTarifa: boolean) =>
    render(
      dentroDelArmazon(
        <PantallaDeLaCuenta
          cuenta={armarLaCuenta(
            {
              ...CUENTA,
              nochesSinPrecio: ["2026-12-28"],
              opcionesDePrecio: { faltaParaLasTarifas: null, tarifas: [], hayConcepto: false },
            },
            "res",
            {
              vincular: { permitida: true, motivo: null },
              entrada: { permitida: true, motivo: null },
              ajustarPrecio: { permitida: false, motivo: null },
              crearTarifa,
            },
          )}
        />,
      ),
    );

  it.each(ANCHOS_Y_LETRAS)(
    "a %i px con letra %i: con permiso entra y el enlace a «Tarifas» se toca y muestra el foco",
    async (ancho, letra) => {
      await conAnchoYLetra(ancho, letra, async () => {
        await pintar(true);
        const salida = page.getByRole("link", { name: "Tarifas" });
        await expect.element(salida).toHaveAttribute("href", "/reservas/tarifas");
        sinDesborde(ancho);
        await salidaTocableConFoco(salida.element());
        await sinFallasDeAccesibilidad();
      });
    },
  );

  it.each(ANCHOS_Y_LETRAS)(
    "a %i px con letra %i: sin permiso entra, dice a quién pedírselo y «Poner precio» queda apagado",
    async (ancho, letra) => {
      await conAnchoYLetra(ancho, letra, async () => {
        await pintar(false);
        const poner = page.getByRole("button", { name: "Poner precio" });
        await expect.element(poner).toBeDisabled();
        expect(poner.element().getBoundingClientRect().height).toBeGreaterThanOrEqual(48);
        await expect.element(page.getByText(/Pedile a alguien con el permiso/)).toBeVisible();
        await expect.element(page.getByRole("link", { name: "Tarifas" })).not.toBeInTheDocument();
        sinDesborde(ancho);
        await sinFallasDeAccesibilidad();
      });
    },
  );
});
