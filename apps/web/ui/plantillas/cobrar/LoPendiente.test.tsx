import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import {
  restaurarConexion,
  simularConexion,
  violacionesDeAccesibilidad,
} from "../../pruebas/ayudas";
import { FranjaSinConexion } from "../../patrones/FranjaSinConexion.cliente";
import { declararDuenio } from "../../patrones/pendientes-de-confirmar";
import { AnularElTicket } from "./AnularElTicket.cliente";
import { ConLoPendiente } from "./LoPendiente.cliente";
import { PantallaDeCobro } from "./PantallaDeCobro.cliente";
import { textosDeCargarALaHabitacion } from "./textos-de-cargar-a-la-habitacion";
import type { VentaACuenta } from "./modelo-de-vender-a-cuenta";
import { textosDeVenderACuenta } from "./textos-de-vender-a-cuenta";
import { ProveedorDeLaConsultaDeLaVenta } from "./useRevisarSiEntro.cliente";
import { ProveedorDeCargaALaHabitacion } from "./useVentaSinCobro.cliente";
import type { CobroPreparado, TicketAnulado, VentaCobrada } from "./modelo-de-cobro";
import { textosDeCobrar } from "./textos-de-cobrar";
import { useCobroRegistrado, type PreguntarPorLaVenta } from "./useCobroRegistrado.cliente";

/**
 * Salir de un cobro sin confirmar y volver (DEC-VEN-171). Previene: perder la clave al salir (cobrar dos veces), poder armar otro cobro mientras tanto y que «Sin confirmar» quede colgado.
 */
const TOTAL = { moneda: "ARS", monto: "800.00" };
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
  total: TOTAL,
  cobros: [],
};
const LLAVE = "yo:mostrador";
type Cobrar = (pedido: unknown) => Promise<Respuesta<VentaCobrada>>;
const cortada = () => Promise.reject(new Error("red cortada"));
const boton = (nombre: string) => page.getByRole("button", { name: nombre, exact: true });
let contador = 0;
const nuevoId = () => `id-${String(++contador)}`;

function Mostrador({
  cobrar,
  preguntar,
  alEntrar,
  sacarLaHoja,
  volverALaMesa,
}: Readonly<{
  cobrar: Cobrar;
  preguntar: PreguntarPorLaVenta;
  alEntrar: () => void;
  sacarLaHoja?: boolean;
  volverALaMesa?: () => void;
}>) {
  const [cobrando, setCobrando] = useState(true);
  const { registro } = useCobroRegistrado(LLAVE, undefined);
  const textos = textosDeCobrar();
  return (
    <ConLoPendiente
      llave={LLAVE}
      textos={textos}
      preguntar={preguntar}
      alEntrar={alEntrar}
      volverALaMesa={volverALaMesa}
    >
      {cobrando && sacarLaHoja !== true ? (
        <PantallaDeCobro
          cuenta={[]}
          total={TOTAL}
          preparado={LISTO}
          textos={textos}
          cobrar={cobrar}
          anular={vi.fn()}
          imprimir={vi.fn()}
          alVolver={() => {
            setCobrando(false);
          }}
          alNuevaVenta={vi.fn()}
          cuentaExistente={{ cuentaId: "cuenta-1" }}
          nuevoId={nuevoId}
          registro={registro}
          esperaEntreVerificacionesMs={10}
        />
      ) : (
        <p>Mostrador</p>
      )}
    </ConLoPendiente>
  );
}

const noFigura: PreguntarPorLaVenta = () => Promise.resolve({ ok: true, dato: null });

async function cobrarSinRespuestaYSalir(
  cobrar: Cobrar,
  preguntar: PreguntarPorLaVenta = noFigura,
  alEntrar: () => void = vi.fn(),
) {
  const alCobrar = vi.fn<Cobrar>(cobrar);
  await render(<Mostrador cobrar={alCobrar} preguntar={preguntar} alEntrar={alEntrar} />);
  await userEvent.fill(page.getByRole("textbox", { name: "Importe" }).first(), TOTAL.monto);
  await userEvent.click(boton("Cobrar"));
  await expect.element(boton("Volver a la cuenta")).toBeEnabled();
  await userEvent.click(boton("Volver a la cuenta"));
  await expect.element(boton("Sin confirmar")).toBeVisible();
  return alCobrar;
}

let persona = 0;
afterEach(async () => {
  await cleanup();
  declararDuenio(`otra-${String(++persona)}`);
  sessionStorage.clear();
});

describe("salir de un cobro sin confirmar", () => {
  it("deja «Sin confirmar» en lugar de la venta, sin otro «Cobrar»; volver a la hoja reenvía la misma clave y el mismo pedido", async () => {
    let hayRed = false;
    const alEntrar = vi.fn();
    const alCobrar = await cobrarSinRespuestaYSalir(
      () => (hayRed ? Promise.resolve({ ok: true, dato: VENTA }) : cortada()),
      noFigura,
      alEntrar,
    );
    await expect.element(boton("Cobrar")).not.toBeInTheDocument();
    await expect.element(page.getByText("Mostrador")).not.toBeVisible();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    await userEvent.dblClick(boton("Sin confirmar"));
    await expect.element(boton("Ver si entró")).toBeVisible();
    hayRed = true;
    await userEvent.click(boton("Cobrar"));
    await expect.element(boton("Sin confirmar")).not.toBeInTheDocument();
    await expect.element(page.getByText("Mostrador")).toBeVisible();
    expect(alEntrar).toHaveBeenCalledTimes(1);
    expect(new Set(alCobrar.mock.calls.map((c) => JSON.stringify(c[0]))).size).toBe(1);
  });

  it("sin internet, con la venta dejada en «Sin confirmar», la franja no dice que no se envió nada", async () => {
    await cobrarSinRespuestaYSalir(cortada);
    await render(<FranjaSinConexion texto="No se envió nada." />);
    simularConexion(false);
    try {
      await expect
        .element(page.getByText("Lo último que enviaste está sin confirmar.", { exact: false }))
        .toBeVisible();
      await expect.element(page.getByText("No se envió nada.")).not.toBeInTheDocument();
    } finally {
      restaurarConexion();
    }
  });

  it("«Volver» desde la hoja la deja otra vez en «Sin confirmar», sin mandar nada", async () => {
    const alCobrar = await cobrarSinRespuestaYSalir(cortada);
    const antes = alCobrar.mock.calls.length;
    await userEvent.click(boton("Sin confirmar"));
    await userEvent.dblClick(boton("Volver"));
    await expect.element(boton("Sin confirmar")).toBeVisible();
    expect(alCobrar.mock.calls.length).toBe(antes);
  });

  it("sobrevive a que la pantalla se vuelva a montar sin recargar la página; otra persona no lo ve", async () => {
    await cobrarSinRespuestaYSalir(cortada);
    await cleanup();
    const otra = () => (
      <Mostrador cobrar={cortada} preguntar={noFigura} alEntrar={vi.fn()} sacarLaHoja />
    );
    await render(otra());
    await expect.element(boton("Sin confirmar")).toBeVisible();
    declararDuenio("empresa:otra-persona");
    await expect.element(boton("Sin confirmar")).not.toBeInTheDocument();
  });

  it("«Ver si entró» que lo encuentra quita «Sin confirmar» sin reenviar", async () => {
    const alEntrar = vi.fn();
    const alCobrar = await cobrarSinRespuestaYSalir(
      cortada,
      () =>
        Promise.resolve({
          ok: true,
          dato: { ...VENTA, aCuenta: false, habitacion: null, mesa: null },
        }),
      alEntrar,
    );
    const antes = alCobrar.mock.calls.length;
    await userEvent.click(boton("Sin confirmar"));
    await userEvent.click(boton("Ver si entró"));
    await expect.element(boton("Sin confirmar")).not.toBeInTheDocument();
    await expect.element(page.getByText("Mostrador")).toBeVisible();
    expect(alEntrar).toHaveBeenCalledTimes(1);
    expect(alCobrar.mock.calls.length).toBe(antes);
  });

  it("si la respuesta llega sola después de irse, «Sin confirmar» desaparece", async () => {
    let contestar: () => void = () => undefined;
    const alEntrar = vi.fn();
    const cobrar: Cobrar = () =>
      new Promise((listo) => {
        contestar = () => {
          listo({ ok: true, dato: VENTA });
        };
      });
    const pantalla = await render(
      <Mostrador cobrar={cobrar} preguntar={noFigura} alEntrar={alEntrar} />,
    );
    await userEvent.fill(page.getByRole("textbox", { name: "Importe" }).first(), TOTAL.monto);
    await userEvent.click(boton("Cobrar"));
    await pantalla.rerender(
      <Mostrador cobrar={cobrar} preguntar={noFigura} alEntrar={alEntrar} sacarLaHoja />,
    );
    await expect.element(boton("Sin confirmar")).toBeVisible();
    contestar();
    await expect.element(boton("Sin confirmar")).not.toBeInTheDocument();
    expect(alEntrar).toHaveBeenCalledTimes(1);
  });
});

describe("anular un ticket sin confirmar", () => {
  it("se puede «Volver» y al reabrir conserva el motivo, la clave y el pedido", async () => {
    const anular = vi.fn<(pedido: unknown) => Promise<Respuesta<TicketAnulado>>>(cortada);
    const alCancelar = vi.fn();
    const dibujar = () =>
      render(
        <AnularElTicket
          venta={{ ticketId: "t-anular", ejemplarId: "e1", numero: 7 }}
          textos={textosDeCobrar()}
          anular={anular}
          alCancelar={alCancelar}
          alAnulado={vi.fn()}
          nuevoId={nuevoId}
          esperaEntreVerificacionesMs={10}
        />,
      );
    await dibujar();
    await userEvent.fill(page.getByRole("textbox", { name: "Motivo" }), "se equivocó");
    await userEvent.click(boton("Anular"));
    await expect.element(boton("Volver")).toBeEnabled();
    await userEvent.click(boton("Volver"));
    expect(alCancelar).toHaveBeenCalledTimes(1);
    const antes = anular.mock.calls.length;
    await cleanup();
    await dibujar();
    await expect.element(page.getByRole("textbox", { name: "Motivo" })).toHaveValue("se equivocó");
    await userEvent.click(boton("Anular"));
    // Vuelve a mandar y, sin respuesta, reintenta solo: cuántas veces depende del reloj; que sea siempre lo mismo, no.
    await vi.waitFor(() => {
      expect(anular.mock.calls.length).toBeGreaterThan(antes);
    });
    expect(new Set(anular.mock.calls.map((c) => JSON.stringify(c[0]))).size).toBe(1);
  });
});

describe("«Ver si entró» en las hojas que mandan su propio envío", () => {
  const REGISTRADA = { ...VENTA, aCuenta: true, habitacion: null, mesa: null };
  /** La venta con su contenedor real: lo que quedara suelto taparía el resultado. */
  function Venta({ confirmar }: Readonly<{ confirmar: () => Promise<Respuesta<VentaACuenta>> }>) {
    const { registro } = useCobroRegistrado(LLAVE, undefined);
    const textos = textosDeCobrar();
    const preguntar: PreguntarPorLaVenta = () => Promise.resolve({ ok: true, dato: REGISTRADA });
    return (
      <ConLoPendiente llave={LLAVE} textos={textos} preguntar={preguntar} alEntrar={vi.fn()}>
        <ProveedorDeLaConsultaDeLaVenta preguntar={preguntar}>
          <ProveedorDeCargaALaHabitacion
            carga={{
              habitaciones: [
                { estadiaId: "es-1", habitacion: "12", titular: "Ana Pérez", puedeCargar: true },
              ],
              confirmar,
              textos: textosDeCargarALaHabitacion(),
            }}
          >
            <PantallaDeCobro
              cuenta={[]}
              total={TOTAL}
              preparado={LISTO}
              textos={textos}
              cobrar={vi.fn()}
              anular={vi.fn()}
              imprimir={vi.fn()}
              alVolver={vi.fn()}
              alNuevaVenta={vi.fn()}
              cuentaExistente={{ cuentaId: "cuenta-1" }}
              nuevoId={nuevoId}
              registro={registro}
              esperaEntreVerificacionesMs={10}
              aCuenta={{
                clientes: [
                  {
                    parteId: "c1",
                    nombre: "Agencia Cóndor",
                    cuit: null,
                    plazoDias: 30,
                    estado: "HABILITADA",
                  },
                ],
                verCliente: () =>
                  Promise.resolve({
                    ok: true,
                    dato: {
                      nombre: "Agencia Cóndor",
                      cuit: null,
                      estado: "HABILITADA",
                      saldo: TOTAL,
                      disponible: TOTAL,
                      excedido: false,
                      puedeAprobarElExceso: false,
                      pideAprobacion: true,
                      saldoDespues: TOTAL,
                      excedeEn: { moneda: "ARS", monto: "0.00" },
                    },
                  }),
                confirmar,
                textos: textosDeVenderACuenta(),
              }}
            />
          </ProveedorDeCargaALaHabitacion>
        </ProveedorDeLaConsultaDeLaVenta>
      </ConLoPendiente>
    );
  }

  const revisarYVerElResultado = async () => {
    await userEvent.click(boton("Ver si entró"));
    await expect.element(page.getByText("Ticket N.º 7")).toBeVisible();
    await expect.element(boton("Sin confirmar")).not.toBeInTheDocument();
  };

  it("vender a cuenta: muestra el resultado, sin «Sin confirmar» encima", async () => {
    await render(<Venta confirmar={cortada} />);
    await userEvent.click(boton("Vender a cuenta corriente"));
    await userEvent.selectOptions(page.getByRole("combobox", { name: "Cliente" }), "c1");
    await userEvent.click(boton("Confirmar venta a cuenta"));
    await revisarYVerElResultado();
  });

  it("cargar a la habitación: muestra el resultado, sin «Sin confirmar» encima", async () => {
    await render(<Venta confirmar={cortada} />);
    await userEvent.click(boton("Cargar a la habitación"));
    await userEvent.click(page.getByRole("button", { name: /12 · Ana Pérez/ }));
    await userEvent.click(boton("Cargar a la habitación"));
    await revisarYVerElResultado();
  });
});

describe("en la mesa", () => {
  it("sin conexión no se puede «Volver» (ni desde el cobro ni desde la hoja), y la hoja se abre directo", async () => {
    const volverALaMesa = vi.fn();
    const alCobrar = vi.fn<Cobrar>(cortada);
    await render(<Mostrador cobrar={alCobrar} preguntar={noFigura} alEntrar={vi.fn()} />);
    await userEvent.fill(page.getByRole("textbox", { name: "Importe" }).first(), TOTAL.monto);
    await userEvent.click(boton("Cobrar"));
    await expect.element(boton("Volver a la cuenta")).toBeEnabled();
    simularConexion(false);
    await expect.element(boton("Volver a la cuenta")).toBeDisabled();
    simularConexion(true);
    // Se vuelve a la mesa: la página del cobro se desmonta y, al entrar de nuevo, abre directo la hoja.
    await cleanup();
    await render(
      <Mostrador
        cobrar={alCobrar}
        preguntar={noFigura}
        alEntrar={vi.fn()}
        volverALaMesa={volverALaMesa}
        sacarLaHoja
      />,
    );
    await expect.element(boton("Ver si entró")).toBeVisible();
    await expect.element(boton("Sin confirmar")).not.toBeInTheDocument();
    simularConexion(false);
    await expect.element(boton("Volver")).toBeDisabled();
    simularConexion(true);
    await userEvent.click(boton("Volver"));
    expect(volverALaMesa).toHaveBeenCalledTimes(1);
    restaurarConexion();
  });
});
