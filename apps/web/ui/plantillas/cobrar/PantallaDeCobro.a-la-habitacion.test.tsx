import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import {
  errorDeCodigo,
  type Respuesta,
} from "../../../../../src/capacidades/experiencia/respuesta";
import { restaurarConexion, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { PantallaDeCobro } from "./PantallaDeCobro.cliente";
import type { HabitacionParaElegir } from "./modelo-de-cargar-a-la-habitacion";
import type { CobroPreparado } from "./modelo-de-cobro";
import type { VentaACuenta } from "./modelo-de-vender-a-cuenta";
import { textosDeCargarALaHabitacion } from "./textos-de-cargar-a-la-habitacion";
import { textosDeCobrar } from "./textos-de-cobrar";
import { ProveedorDeCargaALaHabitacion } from "./useVentaSinCobro.cliente";

/**
 * «Cargar a la habitación» desde el cobro (DEC-RES-101): habitación y titular a la vista antes de confirmar; la que no permite se ve apagada con su aviso; un doble toque es UN envío con la cuenta y el ejemplar del intento
 * de cobro; si el huésped salió mientras tanto se dice con el número de la habitación; el resultado es el ticket sin «Cobrado» y el pedido no lleva caja ni cobros.
 */
const LISTO: CobroPreparado = {
  estado: "LISTO",
  cajaId: "caja-1",
  opciones: { medios: [], marcasDeTarjeta: [] },
};
const TOTAL = { moneda: "ARS", monto: "1500.00" };
const HABITACIONES: readonly HabitacionParaElegir[] = [
  { estadiaId: "e-12", habitacion: "12", titular: "Ana Pérez", puedeCargar: true },
  { estadiaId: "e-14", habitacion: "14", titular: "Agencia Cóndor", puedeCargar: false },
];
const CARGADA: VentaACuenta = {
  ticketId: "ticket-1",
  ejemplarId: "ejemplar-1",
  numero: 9,
  estado: "EMITIDO",
  fechaNegocio: "2026-12-25",
  total: TOTAL,
  yaExistia: false,
};
const textos = textosDeCargarALaHabitacion();

let contador = 0;
const nuevoId = () => `id-${String(++contador)}`;
type Confirmar = (pedido: unknown) => Promise<Respuesta<VentaACuenta>>;

async function cobro(
  o: Readonly<{
    total?: Readonly<{ moneda: string; monto: string }>;
    confirmar?: Confirmar;
    habitaciones?: readonly HabitacionParaElegir[] | null;
  }> = {},
) {
  const confirmar = vi.fn<Confirmar>(
    o.confirmar ?? (() => Promise.resolve({ ok: true, dato: CARGADA })),
  );
  await render(
    <ProveedorDeCargaALaHabitacion
      carga={
        o.habitaciones === null
          ? undefined
          : { habitaciones: o.habitaciones ?? HABITACIONES, confirmar, textos }
      }
    >
      <PantallaDeCobro
        cuenta={[]}
        total={o.total ?? TOTAL}
        preparado={LISTO}
        textos={textosDeCobrar()}
        cobrar={vi.fn()}
        anular={vi.fn()}
        imprimir={vi.fn()}
        alVolver={vi.fn()}
        alNuevaVenta={vi.fn()}
        nuevoId={nuevoId}
        esperaEntreVerificacionesMs={10}
        cuentaExistente={{ cuentaId: "cuenta-de-la-mesa" }}
      />
    </ProveedorDeCargaALaHabitacion>,
  );
  return { confirmar };
}

const abrir = () => page.getByRole("button", { name: "Cargar a la habitación" }).click();
const habitacion = (nombre: RegExp) => page.getByRole("button", { name: nombre });
const confirmarCarga = () => page.getByRole("button", { name: "Cargar a la habitación" });

afterEach(restaurarConexion);

describe("Cargar a la habitación", () => {
  it("sin la carga declarada no se ofrece", async () => {
    await cobro({ habitaciones: null });
    await expect
      .element(page.getByRole("button", { name: "Cargar a la habitación" }))
      .not.toBeInTheDocument();
  });

  it("muestra habitación y titular, y la que no permite queda apagada con su aviso", async () => {
    await cobro();
    await abrir();
    await expect.element(page.getByRole("heading", { name: "Elegí la habitación" })).toBeVisible();
    await expect.element(habitacion(/12 · Ana Pérez/)).toBeEnabled();
    await expect.element(habitacion(/14 · Agencia Cóndor/)).toBeDisabled();
    await expect
      .element(
        page.getByText(
          "Esta habitación no permite cargar consumos. Cobralo en el momento o avisá a Recepción.",
        ),
      )
      .toBeVisible();
    await expect.element(confirmarCarga()).toBeDisabled();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("sin huéspedes lo dice", async () => {
    await cobro({ habitaciones: [] });
    await abrir();
    await expect.element(page.getByText("No hay huéspedes alojados.")).toBeVisible();
    await expect.element(confirmarCarga()).toBeDisabled();
  });

  it("un doble toque al confirmar es un solo envío, sin caja ni cobros, y el resultado nombra la habitación", async () => {
    let soltar: (r: Respuesta<VentaACuenta>) => void = () => undefined;
    const { confirmar } = await cobro({
      confirmar: () =>
        new Promise((resolver) => {
          soltar = resolver;
        }),
    });
    await abrir();
    await habitacion(/12 · Ana Pérez/).click();
    await userEvent.dblClick(confirmarCarga());
    expect(confirmar).toHaveBeenCalledTimes(1);
    const pedido = confirmar.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(pedido).toMatchObject({
      cuentaId: "cuenta-de-la-mesa",
      estadiaId: "e-12",
      totalEsperado: TOTAL,
    });
    expect(Object.keys(pedido).sort()).toEqual([
      "claveIdempotencia",
      "cuentaId",
      "ejemplarId",
      "estadiaId",
      "totalEsperado",
    ]);
    soltar({ ok: true, dato: CARGADA });
    await expect.element(page.getByText("Cargado a la habitación 12.")).toBeVisible();
    await expect.element(page.getByText("Cobrado")).not.toBeInTheDocument();
  });

  it("si el huésped salió mientras tanto, lo dice con el número de la habitación y no muestra un ticket", async () => {
    await cobro({
      confirmar: () =>
        Promise.resolve({ ok: false, error: errorDeCodigo("VENTAS_HABITACION_YA_SALIO") }),
    });
    await abrir();
    await habitacion(/12 · Ana Pérez/).click();
    await confirmarCarga().click();
    await expect
      .element(
        page.getByText("La habitación 12 ya registró la salida. Cobrá este consumo en el momento."),
      )
      .toBeVisible();
    await expect.element(page.getByText("Cargado a la habitación 12.")).not.toBeInTheDocument();
  });

  it("el rechazo nombra la habitación que se mandó, aunque después se elija otra", async () => {
    await cobro({
      habitaciones: [
        ...HABITACIONES,
        { estadiaId: "e-15", habitacion: "15", titular: "Luz Gómez", puedeCargar: true },
      ],
      confirmar: () =>
        Promise.resolve({ ok: false, error: errorDeCodigo("VENTAS_HABITACION_YA_SALIO") }),
    });
    await abrir();
    await habitacion(/12 · Ana Pérez/).click();
    await confirmarCarga().click();
    const aviso = page.getByText(
      "La habitación 12 ya registró la salida. Cobrá este consumo en el momento.",
    );
    await expect.element(aviso).toBeVisible();
    await habitacion(/15 · Luz Gómez/).click();
    await expect.element(aviso).toBeVisible();
  });

  it.each([
    [360, 640],
    [1280, 800],
  ])(
    "con muchas habitaciones el rechazo se ve sin desplazarse y no tapa la última (%i px)",
    async (ancho, alto) => {
      await page.viewport(ancho, alto);
      await cobro({
        habitaciones: Array.from({ length: 30 }, (_, i) => ({
          estadiaId: `e-${String(i)}`,
          habitacion: String(100 + i),
          titular: "Ana Pérez",
          puedeCargar: true,
        })),
        confirmar: () =>
          Promise.resolve({ ok: false, error: errorDeCodigo("VENTAS_HABITACION_YA_SALIO") }),
      });
      await abrir();
      await habitacion(/100 · Ana Pérez/).click();
      await confirmarCarga().click();
      const aviso = page.getByText(
        "La habitación 100 ya registró la salida. Cobrá este consumo en el momento.",
      );
      await expect.element(aviso).toBeInViewport();
      const ultima = habitacion(/129 · Ana Pérez/).element();
      ultima.scrollIntoView({ block: "end" });
      window.scrollTo(0, document.documentElement.scrollHeight);
      await expect
        .poll(
          () =>
            ultima.getBoundingClientRect().bottom <=
            confirmarCarga().element().getBoundingClientRect().top,
        )
        .toBe(true);
      expect(ultima.getBoundingClientRect().bottom).toBeLessThanOrEqual(
        aviso.element().getBoundingClientRect().top,
      );
      expect(await violacionesDeAccesibilidad()).toEqual([]);
    },
  );

  it("«Volver» devuelve el foco al botón que abrió la hoja", async () => {
    await cobro();
    await abrir();
    await page.getByRole("button", { name: /Volver al cobro/ }).click();
    await expect.element(confirmarCarga()).toHaveFocus();
  });

  it("con total cero no se ofrece cargar a la habitación", async () => {
    await cobro({ total: { moneda: "ARS", monto: "0.00" } });
    await expect.element(confirmarCarga()).not.toBeInTheDocument();
  });

  it("con letra grande en celular el pie no pasa de media pantalla y ocupa el ancho de la lista", async () => {
    await page.viewport(360, 740);
    document.documentElement.style.fontSize = "28px";
    try {
      await cobro({
        confirmar: () =>
          Promise.resolve({ ok: false, error: errorDeCodigo("VENTAS_HABITACION_YA_SALIO") }),
      });
      await abrir();
      await habitacion(/12 · Ana Pérez/).click();
      await confirmarCarga().click();
      await expect.element(page.getByText(/ya registró la salida/)).toBeVisible();
      const pie = confirmarCarga().element().closest("div") as HTMLElement;
      const contenedor = pie.closest("section")?.lastElementChild as HTMLElement;
      expect(contenedor.getBoundingClientRect().height).toBeLessThanOrEqual(740 / 2 + 1);
      expect(confirmarCarga().element().getBoundingClientRect().width).toBeCloseTo(
        habitacion(/12 · Ana Pérez/)
          .element()
          .getBoundingClientRect().width,
        0,
      );
      expect(await violacionesDeAccesibilidad()).toEqual([]);
    } finally {
      document.documentElement.style.fontSize = "";
    }
  });
});

describe("cargar a la habitación sin respuesta", () => {
  it("avisa que quedó sin confirmar y deja volver a confirmar, con la misma clave", async () => {
    let cortada = true;
    const { confirmar } = await cobro({
      confirmar: () =>
        cortada
          ? Promise.reject(new Error("red cortada"))
          : Promise.resolve({ ok: true, dato: CARGADA }),
    });
    await abrir();
    await habitacion(/12 · Ana Pérez/).click();
    await userEvent.click(confirmarCarga());
    await expect
      .element(
        page.getByText(
          "Sin conexión. Lo último que enviaste está sin confirmar. Cuando vuelva, revisá si entró antes de hacerlo de nuevo por otro lado.",
        ),
      )
      .toBeVisible();
    await expect.element(confirmarCarga()).toBeEnabled();
    const antes = confirmar.mock.calls.length;
    cortada = false;
    await userEvent.click(confirmarCarga());
    await vi.waitFor(() => {
      expect(confirmar.mock.calls.length).toBe(antes + 1);
    });
    // El nuevo toque lleva la MISMA clave y el mismo pedido: no entra dos veces.
    expect(new Set(confirmar.mock.calls.map((c) => JSON.stringify(c[0]))).size).toBe(1);
  });
});
