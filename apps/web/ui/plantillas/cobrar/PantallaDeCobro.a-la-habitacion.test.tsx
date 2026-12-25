import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import {
  errorDeCodigo,
  type Respuesta,
} from "../../../../../src/capacidades/experiencia/respuesta";
import { restaurarConexion, tocar, violacionesDeAccesibilidad } from "../../pruebas/ayudas";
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
        total={TOTAL}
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

const abrir = () => tocar(page.getByRole("button", { name: "Cargar a la habitación" }));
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
      .element(page.getByText("Esta habitación no permite cargar consumos. Cobralo en el momento."))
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
    await tocar(habitacion(/12 · Ana Pérez/));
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
    await tocar(habitacion(/12 · Ana Pérez/));
    await tocar(confirmarCarga());
    await expect
      .element(
        page.getByText("La habitación 12 ya registró la salida. Cobrá este consumo en el momento."),
      )
      .toBeVisible();
    await expect.element(page.getByText("Cargado a la habitación 12.")).not.toBeInTheDocument();
  });
});
