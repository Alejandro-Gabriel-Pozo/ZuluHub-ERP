import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import {
  errorDeCodigo,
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
  alRecargar = () => undefined,
  alAbrir = () => undefined,
}: Readonly<{
  accion: ReturnType<typeof cierre> | null;
  conPlatos?: boolean;
  compartido?: boolean;
  alRecargar?: () => void;
  alAbrir?: () => void;
}>) {
  const nada = () => Promise.resolve({ ok: true as const, dato: {} as never });
  const c = useCerrarSinConsumo({
    accion,
    textos: textosDeLaMesa(),
    ocupado: false,
    error: null,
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
      {c.boton("c1", conPlatos ? (compartido ? compartidos : platos) : [])}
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

  it("con la parte de un plato compartido no hay botón", async () => {
    await render(<Banco accion={cierre({ avisos: [], yaExistia: false })} compartido />);
    expect(page.getByRole("button").elements()).toHaveLength(0);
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

  it("al abrir la confirmación se olvida lo que volvió mal de otra acción", async () => {
    const alAbrir = vi.fn();
    await render(<Banco accion={cierre({ avisos: [], yaExistia: false })} alAbrir={alAbrir} />);
    await abrir();
    expect(alAbrir).toHaveBeenCalledTimes(1);
  });

  it("si la cuenta cambió, se recarga y la confirmación sigue abierta; otro rechazo no recarga", async () => {
    for (const [codigo, veces] of [
      ["SALON_CUENTA_CAMBIO", 1],
      ["CATALOGO_ACCION_NO_PERMITIDA", 0],
    ] as const) {
      const accion = vi.fn<(pedido: unknown) => Promise<Respuesta<CierreHecho>>>(() =>
        Promise.resolve({ ok: false, error: errorDeCodigo(codigo) }),
      );
      const alRecargar = vi.fn();
      const vista = await render(<Banco accion={accion} alRecargar={alRecargar} />);
      await abrir();
      await userEvent.fill(page.getByRole("dialog").getByLabelText("Motivo"), "se fueron");
      await userEvent.click(page.getByRole("button", { name: "Cerrar sin cobrar" }));
      await expect.poll(() => accion.mock.calls.length).toBe(1);
      expect(alRecargar).toHaveBeenCalledTimes(veces);
      await expect.element(page.getByRole("dialog")).toBeVisible();
      await vista.unmount();
    }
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
