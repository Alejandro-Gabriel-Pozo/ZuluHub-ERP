import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import type { CotizacionDeLaVenta, LineaDeLaVenta } from "../venta/modelo-de-la-cuenta";
import type { ProductoDeLaVenta } from "../venta/modelo-de-venta-rapida";
import { PantallaDeCobro } from "./PantallaDeCobro.cliente";
import type { CobroPreparado } from "./modelo-de-cobro";
import type { VentaACuenta } from "./modelo-de-vender-a-cuenta";
import { textosDeCargarALaHabitacion } from "./textos-de-cargar-a-la-habitacion";
import { textosDeCobrar } from "./textos-de-cobrar";
import { ProveedorDeCargaALaHabitacion } from "./useVentaSinCobro.cliente";

/**
 * Cambiar el importe al cargar a la habitación (DEC-VEN-196): un campo por producto, solo para quien puede; el total lo dice el servidor con lo escrito; sin un total vigente no se carga; viaja solo lo que difiere de
 * la lista; al volver al cobro se descarta; con el envío sin confirmar queda congelado.
 */
const LISTO: CobroPreparado = {
  estado: "LISTO",
  cajaId: "caja-1",
  opciones: { medios: [], marcasDeTarjeta: [] },
};
const ars = (monto: string) => ({ moneda: "ARS", monto });
const MEDIALUNA: ProductoDeLaVenta = {
  id: "medialuna",
  nombre: "Medialuna",
  unidadDeVentaId: "UNIDAD",
  pasoMinimo: "1",
  porcionesOfrecidas: [],
  precio: { tipo: "BASE", importe: "800.00" },
  variante: null,
  grupos: [],
  seccionId: "comer",
  codigo: null,
  codigoDeBarras: null,
  familia: null,
  nombreEnLaFamilia: null,
  posicionEnLaFamilia: null,
};
const CUENTA: readonly LineaDeLaVenta[] = [
  {
    clave: "c1",
    productoId: "medialuna",
    varianteId: null,
    opcionIds: [],
    cantidad: 20000,
    revision: 0,
  },
];
const CARGADA: VentaACuenta = {
  ticketId: "ticket-1",
  ejemplarId: "ejemplar-1",
  numero: 9,
  estado: "EMITIDO",
  fechaNegocio: "2027-01-01",
  total: ars("1301.00"),
  yaExistia: false,
};

/** Como el servidor: dos unidades al precio de lista o al escrito. */
const cotizar = (pedido: unknown): Promise<Respuesta<CotizacionDeLaVenta>> => {
  const [linea] = (pedido as { lineas: { importeCambiado?: string }[] }).lineas;
  const unidad = linea?.importeCambiado ?? "800.00";
  const total = (Number(unidad) * 2).toFixed(2);
  return Promise.resolve({
    ok: true,
    dato: {
      total: ars(total),
      lineas: [{ precioUnitario: ars(`${unidad}0000`), importe: ars(total) }],
    },
  });
};

type Confirmar = (pedido: unknown) => Promise<Respuesta<VentaACuenta>>;
let contador = 0;

async function hoja(
  o: Readonly<{
    sinPermiso?: boolean;
    confirmar?: Confirmar;
    cotizar?: typeof cotizar;
    cuenta?: readonly LineaDeLaVenta[];
    productos?: readonly ProductoDeLaVenta[];
  }> = {},
) {
  const confirmar = vi.fn<Confirmar>(
    o.confirmar ?? (() => Promise.resolve({ ok: true, dato: CARGADA })),
  );
  await render(
    <ProveedorDeCargaALaHabitacion
      carga={{
        habitaciones: [
          { estadiaId: "e-12", habitacion: "12", titular: "Ana Pérez", puedeCargar: true },
        ],
        confirmar,
        textos: textosDeCargarALaHabitacion(),
        cambioDeImporte: o.sinPermiso
          ? undefined
          : { cotizar: o.cotizar ?? cotizar, productos: o.productos ?? [MEDIALUNA] },
      }}
    >
      <PantallaDeCobro
        cuenta={o.cuenta ?? CUENTA}
        total={ars("1600.00")}
        preparado={LISTO}
        textos={textosDeCobrar()}
        cobrar={vi.fn()}
        anular={vi.fn()}
        imprimir={vi.fn()}
        alVolver={vi.fn()}
        alNuevaVenta={vi.fn()}
        nuevoId={() => `id-${String(++contador)}`}
        esperaEntreVerificacionesMs={10}
      />
    </ProveedorDeCargaALaHabitacion>,
  );
  await abrir();
  await page.getByRole("button", { name: /12 · Ana Pérez/ }).click();
  return { confirmar };
}

const abrir = () => page.getByRole("button", { name: "Cargar a la habitación" }).click();
const cargar = () => page.getByRole("button", { name: "Cargar a la habitación" });
const campo = () => page.getByRole("textbox", { name: /Medialuna/ });
const pedidoDe = (confirmar: ReturnType<typeof vi.fn<Confirmar>>) =>
  confirmar.mock.calls[0]?.[0] as Readonly<{
    lineas: readonly Readonly<Record<string, unknown>>[];
    totalEsperado: unknown;
  }>;

describe("cambiar el importe al cargar a la habitación", () => {
  it("sin el permiso no hay ningún campo y se carga a precio de lista", async () => {
    const { confirmar } = await hoja({ sinPermiso: true });
    await expect.element(campo()).not.toBeInTheDocument();
    await cargar().click();
    expect(pedidoDe(confirmar).lineas[0]).not.toHaveProperty("importeCambiado");
    expect(pedidoDe(confirmar).totalEsperado).toEqual(ars("1600.00"));
  });

  it("el campo trae la lista; lo escrito cambia el total (del servidor) y viaja con ese total", async () => {
    let soltar: (r: Respuesta<VentaACuenta>) => void = () => undefined;
    const { confirmar } = await hoja({
      confirmar: () =>
        new Promise((resolver) => {
          soltar = resolver;
        }),
    });
    await expect.element(campo()).toHaveValue("800,00");
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    await userEvent.fill(campo(), "650,50");
    await expect.element(page.getByText("$ 1.301,00")).toBeVisible();
    await userEvent.dblClick(cargar());
    expect(confirmar).toHaveBeenCalledTimes(1);
    expect(pedidoDe(confirmar).lineas[0]).toMatchObject({ importeCambiado: "650.50" });
    expect(pedidoDe(confirmar).totalEsperado).toEqual(ars("1301.00"));
    soltar({ ok: true, dato: CARGADA });
    await expect.element(page.getByText("Cargado a la habitación 12.")).toBeVisible();
  });

  it.each(["", "0"])("con «%s» no se puede cargar y se dice que no vale", async (escrito) => {
    const { confirmar } = await hoja();
    await expect.element(campo()).toHaveValue("800,00");
    await userEvent.fill(campo(), escrito);
    await expect.element(page.getByText("Importe no válido")).toBeVisible();
    await expect.element(cargar()).toBeDisabled();
    expect(confirmar).not.toHaveBeenCalled();
  });

  it("al volver al cobro lo escrito se descarta", async () => {
    await hoja();
    await expect.element(campo()).toHaveValue("800,00");
    await userEvent.fill(campo(), "650,50");
    await page.getByRole("button", { name: /Volver al cobro/ }).click();
    await abrir();
    await expect.element(campo()).toHaveValue("800,00");
  });

  it("sin confirmar, el importe queda congelado y el reintento manda lo mismo", async () => {
    let cortada = true;
    const { confirmar } = await hoja({
      confirmar: () =>
        cortada
          ? Promise.reject(new Error("red cortada"))
          : Promise.resolve({ ok: true, dato: CARGADA }),
    });
    await expect.element(campo()).toHaveValue("800,00");
    await userEvent.fill(campo(), "650,50");
    await expect.element(page.getByText("$ 1.301,00")).toBeVisible();
    await cargar().click();
    await expect.element(page.getByText(/Todavía no figura el cargo/)).toBeVisible();
    await expect.element(campo()).toBeDisabled();
    cortada = false;
    await cargar().click();
    await expect.element(page.getByText("Cargado a la habitación 12.")).toBeVisible();
    expect(new Set(confirmar.mock.calls.map((c) => JSON.stringify(c[0]))).size).toBe(1);
  });

  it("un producto a $ 0 no tiene campo ni sale en rojo, y la carga sigue disponible", async () => {
    const agua: ProductoDeLaVenta = { ...MEDIALUNA, id: "agua", nombre: "Agua de cortesía" };
    await hoja({
      productos: [MEDIALUNA, agua],
      cuenta: [...CUENTA, { ...CUENTA[0]!, clave: "c2", productoId: "agua" }],
      cotizar: () =>
        Promise.resolve({
          ok: true,
          dato: {
            total: ars("1600.00"),
            lineas: [
              { precioUnitario: ars("800.000000"), importe: ars("1600.00") },
              { precioUnitario: ars("0.000000"), importe: ars("0.00") },
            ],
          },
        }),
    });
    await expect.element(campo()).toHaveValue("800,00");
    await expect
      .element(page.getByRole("textbox", { name: /Agua de cortesía/ }))
      .not.toBeInTheDocument();
    await expect.element(page.getByText("Importe no válido")).not.toBeInTheDocument();
    await expect.element(cargar()).toBeEnabled();
  });

  it("un importe de más de 9 cifras enteras no vale", async () => {
    await hoja();
    await expect.element(campo()).toHaveValue("800,00");
    await userEvent.fill(campo(), "1234567890");
    await expect.element(page.getByText("Importe no válido")).toBeVisible();
    await expect.element(cargar()).toBeDisabled();
  });

  it.each(["vuelve la conexión", "pasa la espera"])(
    "si se corta al cotizar no dice que no está permitido, y cuando %s vuelve a pedir lo escrito",
    async (como) => {
      let sinRed = false;
      await hoja({
        cotizar: (pedido) =>
          sinRed ? Promise.reject(new TypeError("Failed to fetch")) : cotizar(pedido),
      });
      await expect.element(campo()).toHaveValue("800,00");
      sinRed = true;
      await userEvent.fill(campo(), "555");
      await expect.element(cargar()).toBeDisabled();
      await expect.element(page.getByText("Esta acción no está permitida")).not.toBeInTheDocument();
      // Se dice qué pasa y que no se envió nada (DEC-PAN-138).
      await expect
        .element(page.getByText("Sin conexión. Cuando vuelva, podés seguir: no se envió nada."))
        .toBeVisible();
      sinRed = false;
      if (como === "vuelve la conexión") window.dispatchEvent(new Event("online"));
      await expect.element(page.getByText("$ 1.110,00"), { timeout: 5000 }).toBeVisible();
      await expect.element(cargar()).toBeEnabled();
      await expect.element(page.getByText(/^Sin conexión\./)).not.toBeInTheDocument();
    },
  );
});
