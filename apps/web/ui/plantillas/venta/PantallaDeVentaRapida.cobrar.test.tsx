import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { violacionesDeAccesibilidad, tocar } from "../../pruebas/ayudas";
import {
  type CobroPreparado,
  type TicketAnulado,
  type VentaCobrada,
} from "../cobrar/modelo-de-cobro";
import { textosDeCargarALaHabitacion } from "../cobrar/textos-de-cargar-a-la-habitacion";
import { ProveedorDeCargaALaHabitacion } from "../cobrar/useVentaSinCobro.cliente";
import { textosDeCobrar } from "../cobrar/textos-de-cobrar";
import { PantallaDeVentaRapida } from "./PantallaDeVentaRapida.cliente";
import type { CotizacionDeLaVenta } from "./modelo-de-la-cuenta";
import { textosDeLaVenta, type ProductoDeLaVenta } from "./modelo-de-venta-rapida";
import { ESPERA_AL_ABRIR_EL_COBRO_MS } from "./useAperturaDelCobro.cliente";
import { frenarElReloj, hasta, pasar } from "../../pruebas/reloj-falso";

/**
 * La unión entre armar la cuenta y cobrarla: «Cobrar» solo existe si la página lo declara, se apaga sin cuenta o con total en cero, abre la hoja con el total que cotizó el servidor para ESTA cuenta y, al
 * terminar la venta (cobrada), la cuenta queda vacía. Lo demás de la hoja se prueba en `../cobrar/PantallaDeCobro.test.tsx`.
 */

const medialuna: ProductoDeLaVenta = {
  id: "medialuna",
  nombre: "Medialuna",
  seccionId: "comer",
  unidadDeVentaId: "UNIDAD",
  codigo: null,
  codigoDeBarras: null,
  pasoMinimo: "1.0000",
  porcionesOfrecidas: [],
  variante: null,
  grupos: [],
  familia: null,
  nombreEnLaFamilia: null,
  posicionEnLaFamilia: null,
  precio: { tipo: "BASE", importe: "800.00" },
};
const secciones = [{ id: "comer", nombre: "Para comer" }] as const;
const cotizacion = (monto: string): CotizacionDeLaVenta => ({
  total: { moneda: "ARS", monto },
  lineas: [{ precioUnitario: { moneda: "ARS", monto }, importe: { moneda: "ARS", monto } }],
});
const LISTO: CobroPreparado = {
  estado: "LISTO",
  cajaId: "caja-1",
  opciones: {
    medios: [
      {
        id: "m-efectivo",
        tipo: "EFECTIVO",
        nombre: null,
        cuentas: [],
        datosQuePide: { cupon: false, ultimos4: false, marca: false, cuotas: false, dni: false },
        datosQueSePiden: { cupon: false, ultimos4: false, marca: false, cuotas: false, dni: false },
      },
    ],
    marcasDeTarjeta: [],
  },
};
const VENTA: VentaCobrada = {
  ticketId: "t1",
  ejemplarId: "e1",
  numero: 7,
  estado: "COBRADO",
  total: { moneda: "ARS", monto: "800.00" },
  cobros: [
    {
      medioDePagoId: "m-efectivo",
      cuentaDeCobroId: null,
      importe: { moneda: "ARS", monto: "800.00" },
    },
  ],
};

async function pantalla(
  opciones: {
    /** Lo que responde el servidor cada vez que la pantalla vuelve a pedir el estado. */
    alReleer?: readonly CobroPreparado[];
    conCobro?: boolean;
    total?: string;
    preparado?: CobroPreparado;
    rutaParaAbrirLaCaja?: string | null;
    conHabitaciones?: boolean;
  } = {},
) {
  const cobrar = vi.fn<(p: unknown) => Promise<Respuesta<VentaCobrada>>>(() =>
    Promise.resolve({ ok: true, dato: VENTA }),
  );
  const anular = vi.fn<(p: unknown) => Promise<Respuesta<TicketAnulado>>>();
  const carga = opciones.conHabitaciones
    ? { habitaciones: [], confirmar: vi.fn(), textos: textosDeCargarALaHabitacion() }
    : undefined;
  const lecturas = [...(opciones.alReleer ?? [])];
  const releer = vi.fn<() => Promise<Respuesta<CobroPreparado>>>(() => {
    const leido = lecturas.shift();
    return leido === undefined
      ? Promise.reject(new TypeError("Failed to fetch"))
      : Promise.resolve({ ok: true, dato: leido });
  });
  await render(
    <ProveedorDeCargaALaHabitacion carga={carga}>
      <PantallaDeVentaRapida
        secciones={secciones}
        productos={[medialuna]}
        textos={textosDeLaVenta()}
        cotizar={() => Promise.resolve({ ok: true, dato: cotizacion(opciones.total ?? "800.00") })}
        cobro={
          opciones.conCobro === false
            ? undefined
            : {
                preparado: opciones.preparado ?? LISTO,
                releer,
                textos: textosDeCobrar(),
                cobrar,
                anular,
                imprimir: vi.fn(),
                rutaParaAbrirLaCaja: opciones.rutaParaAbrirLaCaja ?? null,
              }
        }
      />
    </ProveedorDeCargaALaHabitacion>,
  );
  return { cobrar, releer };
}

// Un producto simple se suma con un toque (DEC-VEN-111).
const agregarUna = async () => {
  await userEvent.click(page.getByRole("button", { name: /Medialuna/ }));
};
const cobrarBoton = () => page.getByRole("button", { name: "Cobrar", exact: true });

describe("VentaRapida con cobro", () => {
  it("sin que la página lo declare, no hay «Cobrar»", async () => {
    await pantalla({ conCobro: false });
    await agregarUna();
    expect(cobrarBoton().elements()).toHaveLength(0);
  });

  it("«Cobrar» está apagado sin cuenta y se enciende cuando el servidor cotizó la cuenta", async () => {
    await pantalla();
    await expect.element(cobrarBoton()).toBeDisabled();
    await agregarUna();
    await expect.element(cobrarBoton()).toBeEnabled();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("con total cero «Cobrar» pide la confirmación de la venta a $ 0 (PR-6; se prueba en `PantallaDeVentaRapida.cero.test.tsx`)", async () => {
    await pantalla({ total: "0.00" });
    await agregarUna();
    await expect.poll(() => document.querySelector("[data-total]")?.textContent).toBe("$ 0,00");
    await expect.element(cobrarBoton()).toBeEnabled();
  });

  it("el cobro es una vista: «Cobro» con «Volver a la cuenta», sin la venta debajo; volver deja la cuenta como estaba y el foco en «Cobrar»; cobrada, «Nueva venta» la deja vacía", async () => {
    const { cobrar } = await pantalla();
    await agregarUna();
    await userEvent.click(cobrarBoton());
    expect(document.querySelector("[data-total-del-cobro]")?.textContent).toBe("$ 800,00");
    await expect.element(page.getByRole("heading", { name: "Cobro", level: 2 })).toHaveFocus();
    expect(page.getByRole("button", { name: "Volver", exact: true }).elements()).toHaveLength(0);
    expect(page.getByRole("button", { name: /Medialuna/ }).elements()).toHaveLength(0);
    await userEvent.click(page.getByRole("button", { name: "Volver a la cuenta", exact: true }));
    expect(document.querySelector("[data-total]")?.textContent).toBe("$ 800,00");
    await expect.element(cobrarBoton()).toHaveFocus();
    await userEvent.click(cobrarBoton());
    // Pasada la espera de apertura, «Cobrar» de la vista cobra.
    await new Promise((r) => setTimeout(r, ESPERA_AL_ABRIR_EL_COBRO_MS + 100));
    await userEvent.click(cobrarBoton());
    await expect.element(page.getByText("Ticket N.º 7")).toBeVisible();
    await expect.element(page.getByRole("heading", { name: "Resultado", level: 2 })).toBeVisible();
    expect(cobrar).toHaveBeenCalledTimes(1);
    await userEvent.click(page.getByRole("button", { name: "Nueva venta", exact: true }));
    await expect.element(cobrarBoton()).toBeDisabled();
    expect(document.querySelector("[data-total]")?.textContent).toBe("$ 0,00");
  });

  it("DOBLE TOQUE en «Cobrar» de la venta: abre el cobro y NO cobra solo (el segundo toque dentro de la espera se ignora)", async () => {
    const { cobrar } = await pantalla();
    await agregarUna();
    const deLaBarra = cobrarBoton().element();
    frenarElReloj();
    tocar(cobrarBoton());
    await hasta(() => {
      const deLaHoja = cobrarBoton().query();
      return (
        deLaHoja !== null && deLaHoja !== deLaBarra && !(deLaHoja as HTMLButtonElement).disabled
      );
    });
    tocar(cobrarBoton());
    await hasta();
    expect(cobrar).not.toHaveBeenCalled();
    await pasar(ESPERA_AL_ABRIR_EL_COBRO_MS - 1);
    tocar(cobrarBoton());
    await hasta();
    expect(cobrar).not.toHaveBeenCalled();
    await pasar(1);
    vi.useRealTimers();
    await userEvent.click(cobrarBoton());
    await expect.element(page.getByText("Ticket N.º 7")).toBeVisible();
    expect(cobrar).toHaveBeenCalledTimes(1);
  });

  it("sin caja abierta la venta avisa «Abrí la caja para cobrar», ofrece «Abrir caja» a quien puede y «Cobrar» queda apagado", async () => {
    await pantalla({ preparado: { estado: "ABRIR_LA_CAJA" }, rutaParaAbrirLaCaja: "/caja" });
    await agregarUna();
    await expect.element(page.getByText("Abrí la caja para cobrar")).toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "Abrir caja" }))
      .toHaveAttribute("href", "/caja");
    await expect.element(cobrarBoton()).toBeDisabled();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it.each(["ABRIR_LA_CAJA", "SIN_CAJA_CREADA"] as const)(
    "%s: con total cero no hay nada que cargar y «Cobrar» queda apagado",
    async (estado) => {
      await pantalla({ preparado: { estado }, conHabitaciones: true, total: "0.00" });
      await agregarUna();
      await expect.poll(() => document.querySelector("[data-total]")?.textContent).toBe("$ 0,00");
      await expect.element(cobrarBoton()).toBeDisabled();
    },
  );

  it.each(["ABRIR_LA_CAJA", "SIN_CAJA_CREADA"] as const)(
    "%s: en un hotel se puede cargar a la habitación y cobrar sigue pidiendo la caja",
    async (estado) => {
      await pantalla({
        preparado: { estado },
        rutaParaAbrirLaCaja: "/caja",
        conHabitaciones: true,
      });
      await agregarUna();
      await userEvent.click(cobrarBoton());
      await expect
        .element(page.getByRole("button", { name: "Cargar a la habitación" }))
        .toBeEnabled();
      // En la vista de cobro, «Cobrar» sigue apagado y se dice por qué.
      await expect.element(page.getByRole("button", { name: /^Cobrar/ })).toBeDisabled();
      await expect
        .element(
          page.getByText(
            estado === "ABRIR_LA_CAJA"
              ? "Abrí la caja para cobrar"
              : "Todavía no hay una caja en esta sucursal.",
          ),
        )
        .toBeVisible();
      expect(await violacionesDeAccesibilidad()).toEqual([]);
    },
  );

  it("sin caja abierta y sin permiso para abrirla: el aviso va sin botón", async () => {
    await pantalla({ preparado: { estado: "ABRIR_LA_CAJA" }, rutaParaAbrirLaCaja: null });
    await expect.element(page.getByText("Abrí la caja para cobrar")).toBeVisible();
    expect(page.getByRole("link", { name: "Abrir caja" }).elements()).toHaveLength(0);
  });

  it("sin ninguna caja creada la venta lo dice con el texto aprobado (no el genérico), se puede armar la cuenta y «Cobrar» queda apagado", async () => {
    await pantalla({ preparado: { estado: "SIN_CAJA_CREADA" } });
    await agregarUna();
    await expect.element(page.getByText("Todavía no hay una caja en esta sucursal.")).toBeVisible();
    expect(document.body.textContent).not.toContain("Esta acción no está permitida");
    await expect.element(cobrarBoton()).toBeDisabled();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("no permitido sin motivo que decir: el genérico y «Cobrar» apagado, pero se puede armar la cuenta", async () => {
    await pantalla({ preparado: { estado: "NO_PERMITIDO" } });
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
    await page.getByRole("button", { name: /Medialuna/ }).click();
    await expect.element(cobrarBoton()).toBeDisabled();
  });

  it("con el día en cierre: dice cómo salir, «Cobrar» vuelve a preguntar y, cancelado el cierre, cobra la MISMA cuenta una sola vez (DEC-VEN-190)", async () => {
    const { cobrar } = await pantalla({
      preparado: { estado: "NO_PERMITIDO", motivo: "DIA_EN_CIERRE" },
      alReleer: [LISTO],
    });
    await expect
      .element(page.getByText("El día está en cierre. Cancelá el cierre para seguir"))
      .toBeVisible();
    await agregarUna();
    await userEvent.dblClick(cobrarBoton());
    await expect.element(page.getByRole("heading", { name: "Cobro", level: 2 })).toBeVisible();
    expect(document.querySelector("[data-total-del-cobro]")?.textContent).toBe("$ 800,00");
    expect(cobrar).not.toHaveBeenCalled();
    await new Promise((listo) => setTimeout(listo, ESPERA_AL_ABRIR_EL_COBRO_MS + 100));
    await userEvent.dblClick(cobrarBoton());
    await expect.element(page.getByText("Ticket N.º 7")).toBeVisible();
    expect(cobrar).toHaveBeenCalledTimes(1);
  });

  it("si al tocar «Cobrar» sigue en cierre, queda el motivo y la cuenta no se pierde", async () => {
    const sigue: CobroPreparado = { estado: "NO_PERMITIDO", motivo: "CAJA_EN_CIERRE" };
    const { cobrar, releer } = await pantalla({ preparado: sigue, alReleer: [sigue] });
    await agregarUna();
    await userEvent.click(cobrarBoton());
    expect(releer).toHaveBeenCalledTimes(1);
    await expect
      .element(page.getByText("La caja está en cierre. Cancelá el cierre para seguir vendiendo."))
      .toBeVisible();
    await expect.element(cobrarBoton()).toBeEnabled();
    expect(document.querySelector("[data-total]")?.textContent).toBe("$ 800,00");
    expect(cobrar).not.toHaveBeenCalled();
  });

  it("al volver a la pestaña vuelve a preguntar solo si está en cierre", async () => {
    const { releer } = await pantalla({
      preparado: { estado: "NO_PERMITIDO", motivo: "DIA_EN_CIERRE" },
      alReleer: [LISTO],
    });
    document.dispatchEvent(new Event("visibilitychange"));
    await expect
      .element(page.getByText("El día está en cierre. Cancelá el cierre para seguir"))
      .not.toBeInTheDocument();
    document.dispatchEvent(new Event("visibilitychange"));
    expect(releer).toHaveBeenCalledTimes(1);
  });

  it("SIN RED: tocar «Cobrar» y volver a la pestaña no pierden la cuenta ni el motivo", async () => {
    const { cobrar, releer } = await pantalla({
      preparado: { estado: "NO_PERMITIDO", motivo: "DIA_EN_CIERRE" },
    });
    await agregarUna();
    await userEvent.click(cobrarBoton());
    await vi.waitFor(() => {
      expect(releer).toHaveBeenCalledTimes(1);
    });
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.waitFor(() => {
      expect(releer).toHaveBeenCalledTimes(2);
    });
    await expect
      .element(page.getByText("El día está en cierre. Cancelá el cierre para seguir"))
      .toBeVisible();
    await expect.element(cobrarBoton()).toBeEnabled();
    expect(document.querySelector("[data-total]")?.textContent).toBe("$ 800,00");
    expect(cobrar).not.toHaveBeenCalled();
  });

  it("con el día cerrado dice por qué y las tarjetas de producto quedan apagadas", async () => {
    await pantalla({ preparado: { estado: "NO_PERMITIDO", motivo: "DIA_CERRADO" } });
    await expect.element(page.getByText("El día ya está cerrado")).toBeVisible();
    await expect.element(page.getByRole("button", { name: /Medialuna/ })).toBeDisabled();
    await expect.element(cobrarBoton()).toBeDisabled();
  });
});

describe("la barra de la venta en el celular", () => {
  const caja = (e: Element | null | undefined) => {
    if (!e) throw new Error("no está en la pantalla");
    return e.getBoundingClientRect();
  };

  afterEach(() => {
    document.documentElement.style.removeProperty("--tipo-familia-cuerpo");
  });

  // La app usa la letra del equipo: se prueba con la que haya y con una ancha (la del corredor de CI), que es la que desbordaba.
  const LETRAS = ["system-ui", '"DejaVu Sans", Verdana, sans-serif'];

  it.each(
    LETRAS.flatMap((letra) => ["800.00", "9999999.00", "999999999.00"].map((m) => [m, letra])),
  )(
    "con un total de %s y letra %s, el total se ve entero en el mismo renglón que «Ver cuenta» y «Cobrar», sin pisarlos",
    async (monto, letra) => {
      document.documentElement.style.setProperty("--tipo-familia-cuerpo", letra);
      await pantalla({ total: monto });
      await agregarUna();
      await expect.element(cobrarBoton()).toBeEnabled();
      const total = document.querySelector("[data-total]");
      const verCuenta = caja(document.querySelector('[aria-controls="cuenta-de-la-venta"]'));
      const cobrar = caja(cobrarBoton().element());
      const importe = caja(total);
      expect(total?.scrollWidth).toBeLessThanOrEqual(total?.clientWidth ?? 0);
      expect(importe.left).toBeGreaterThanOrEqual(verCuenta.right);
      expect(importe.right).toBeLessThanOrEqual(cobrar.left);
      // Un solo renglón (DEC-VEN-111): los tres se cruzan en la vertical.
      expect(verCuenta.bottom).toBeGreaterThan(importe.top);
      expect(cobrar.bottom).toBeGreaterThan(importe.top);
      expect(cobrar.right).toBeLessThanOrEqual(window.innerWidth);
    },
  );
});
