import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import {
  errorDeCodigo,
  type ErrorPublico,
  type Respuesta,
} from "../../../../../src/capacidades/experiencia/respuesta";
import { armarLosTextosDeImprimir } from "../../patrones/papel/textos-de-imprimir";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { textosDeLaMesa, type PlatoArmado } from "./modelo-de-la-mesa";
import { useCerrarSinConsumo, type CierreHecho } from "./useCerrarSinConsumo.cliente";

/** «Cerrar cuenta sin consumo» en Chromium (DEC-SAL-021): el botón solo con permiso y platos; el motivo es obligatorio; manda los platos que se vieron; un toque de más no manda dos; los avisos salen de a uno. */
const platos = [{ id: "l1" }, { id: "l2" }] as unknown as readonly PlatoArmado[];
const compartidos = [{ id: "l1", compartida: true }] as unknown as readonly PlatoArmado[];
const cierre = (dato: CierreHecho) =>
  vi.fn<(pedido: unknown) => Promise<Respuesta<CierreHecho>>>(() =>
    Promise.resolve({ ok: true, dato }),
  );
const aviso = (n: number) => ({
  avisoId: `av-${String(n)}`,
  trabajoId: `tr-${String(n)}`,
  sinImpresora: true,
});

function Banco({
  accion,
  conPlatos = true,
  compartido = false,
  platos: propios,
  alRecargar = () => undefined,
  alAbrir = () => undefined,
  error = null,
}: Readonly<{
  accion: ReturnType<typeof cierre> | null;
  conPlatos?: boolean;
  compartido?: boolean;
  platos?: readonly PlatoArmado[];
  alRecargar?: () => void;
  alAbrir?: () => void;
  error?: ErrorPublico | null;
}>) {
  const nada = () => Promise.resolve({ ok: true as const, dato: {} as never });
  const c = useCerrarSinConsumo({
    accion,
    textos: textosDeLaMesa(),
    ocupado: false,
    error,
    olvidarElError: alAbrir,
    ejecutar: async (a, pedido, alTerminar) => {
      const r = await a(pedido);
      if (r.ok) alTerminar(r.dato);
    },
    recargar: alRecargar,
    impresion: {
      textos: armarLosTextosDeImprimir(),
      acciones: { imprimir: nada, reimprimir: nada, declarar: nada, papel: nada },
      deshabilitado: false,
      configurarImpresoras: null,
    },
  });
  return (
    <main>
      {c.boton("c1", propios ?? (conPlatos ? (compartido ? compartidos : platos) : []))}
      {c.hoja}
    </main>
  );
}

const abrir = () =>
  userEvent.click(page.getByRole("button", { name: "Cerrar cuenta sin consumo" }));

describe("Cerrar cuenta sin consumo", () => {
  it("sin permiso o sin platos no hay botón", async () => {
    await render(<Banco accion={null} />);
    expect(page.getByRole("button").elements()).toHaveLength(0);
    await render(<Banco accion={cierre({ avisos: [], yaExistia: false })} conPlatos={false} />);
    expect(page.getByRole("button").elements()).toHaveLength(0);
  });

  it("con la parte de un plato compartido se ofrece y avisa que esa parte no la paga nadie (DEC-SAL-022)", async () => {
    await render(<Banco accion={cierre({ avisos: [], yaExistia: false })} compartido />);
    await abrir();
    await expect
      .element(page.getByText("Esta parte queda sin cobrar: no la paga ninguna cuenta."))
      .toBeInTheDocument();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("sin platos compartidos no muestra ese aviso", async () => {
    await render(<Banco accion={cierre({ avisos: [], yaExistia: false })} />);
    await abrir();
    expect(page.getByText(/Esta parte queda sin cobrar/).elements()).toHaveLength(0);
  });

  it("avisa lo que pasa, exige el motivo y manda la cuenta con los platos que se vieron; axe", async () => {
    const accion = cierre({ avisos: [], yaExistia: false });
    const alRecargar = vi.fn();
    await render(<Banco accion={accion} alRecargar={alRecargar} />);
    await abrir();
    const hoja = page.getByRole("dialog");
    await expect
      .element(hoja.getByText("Se anulan los platos de esta cuenta y no se cobra nada."))
      .toBeVisible();
    const confirmar = hoja.getByRole("button", { name: "Cerrar sin cobrar" });
    await expect.element(confirmar).toBeDisabled();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    await userEvent.fill(hoja.getByLabelText("Motivo"), "  se fueron  ");
    await userEvent.click(confirmar);
    expect(accion).toHaveBeenCalledExactlyOnceWith({
      cuentaId: "c1",
      motivo: "se fueron",
      lineasVistas: ["l1", "l2"],
    });
    await expect.element(hoja).not.toBeInTheDocument();
    expect(alRecargar).toHaveBeenCalledTimes(1);
  });

  it("con platos que ya fueron a cocina pregunta qué pasó: sin elegir no se cierra, y manda lo elegido", async () => {
    const accion = cierre({ avisos: [], yaExistia: false });
    const enCocina = [
      { id: "l1", quitable: false, preguntarQuePaso: true },
    ] as unknown as readonly PlatoArmado[];
    await render(<Banco accion={accion} platos={enCocina} />);
    await abrir();
    const hoja = page.getByRole("dialog");
    await userEvent.fill(hoja.getByLabelText("Motivo"), "se fueron");
    const confirmar = hoja.getByRole("button", { name: "Cerrar sin cobrar" });
    await expect.element(confirmar).toBeDisabled();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    await userEvent.click(hoja.getByRole("radio", { name: "Se perdió o se consumió" }));
    await userEvent.click(confirmar);
    expect(accion).toHaveBeenCalledExactlyOnceWith({
      cuentaId: "c1",
      motivo: "se fueron",
      lineasVistas: ["l1"],
      destino: "SE_PERDIO",
    });
  });

  it("al abrir la confirmación se olvida lo que volvió mal de otra acción", async () => {
    const alAbrir = vi.fn();
    await render(<Banco accion={cierre({ avisos: [], yaExistia: false })} alAbrir={alAbrir} />);
    await abrir();
    expect(alAbrir).toHaveBeenCalledTimes(1);
  });

  it("otro rechazo no recarga: la confirmación sigue abierta y el motivo se lee adentro", async () => {
    const error = errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA");
    const accion = vi.fn<(pedido: unknown) => Promise<Respuesta<CierreHecho>>>(() =>
      Promise.resolve({ ok: false, error }),
    );
    const alRecargar = vi.fn();
    await render(<Banco accion={accion} alRecargar={alRecargar} error={error} />);
    await abrir();
    const hoja = page.getByRole("dialog");
    await userEvent.fill(hoja.getByLabelText("Motivo"), "se fueron");
    await userEvent.click(hoja.getByRole("button", { name: "Cerrar sin cobrar" }));
    await expect.poll(() => accion.mock.calls.length).toBe(1);
    expect(alRecargar).not.toHaveBeenCalled();
    await expect.element(hoja).toBeVisible();
    await expect.element(hoja.getByRole("alert")).toBeVisible();
  });

  it("sin impresora, los avisos a cocina quedan a la vista", async () => {
    await render(<Banco accion={cierre({ avisos: [aviso(1), aviso(2)], yaExistia: false })} />);
    await abrir();
    await userEvent.fill(page.getByRole("dialog").getByLabelText("Motivo"), "se fueron");
    await userEvent.click(page.getByRole("button", { name: "Cerrar sin cobrar" }));
    await expect
      .element(page.getByText("No hay impresora para la comanda de cocina").nth(1))
      .toBeVisible();
  });
});
