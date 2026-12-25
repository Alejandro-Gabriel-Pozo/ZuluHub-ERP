import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import {
  errorDeCodigo,
  type Respuesta,
} from "../../../../../src/capacidades/experiencia/respuesta";
import { legibleYTocable } from "../../pruebas/ayudas-de-emision";
import { MEDIDAS_DE_PRUEBA } from "../../pruebas/ayudas-de-mesas";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { EditorDelSalon } from "./EditorDelSalon.cliente";
import type { PlanoParaElEditor } from "./modelo-del-editor";
import { olvidarLaOrientacionDeEstaVisita } from "./orientacion-guardada";
import { armarLosTextosDelEditor } from "./textos-del-editor";

/**
 * «Armar el salón» en Chromium (etapa 2 del plano vivo): la paleta de ocho figuras, la figura elegida con sus botones (apagados sin selección), agregar y guardar con el id de lo nuevo (un doble toque y un reintento son
 * un solo guardado), la mesa con cuenta abierta inmóvil y con su aviso, lo que se pisa y los números repetidos marcados con «Guardar» apagado, el teclado, descartar, la vista del mozo con sus cuatro lados y axe en 390 y 1280 px.
 */
const router = { refresh: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const PLANO: PlanoParaElEditor = {
  mesas: [
    {
      id: ID(1),
      numero: 1,
      forma: "REDONDA",
      tamano: "CHICA",
      columna: 1,
      fila: 1,
      version: 3,
      estado: "LIBRE",
      conCuenta: false,
    },
    {
      id: ID(2),
      numero: 2,
      forma: "CUADRADA",
      tamano: "CHICA",
      columna: 4,
      fila: 1,
      version: 1,
      estado: "OCUPADA",
      conCuenta: true,
    },
    {
      id: ID(3),
      numero: 3,
      forma: "LARGA",
      tamano: "MEDIANA",
      columna: 8,
      fila: 1,
      version: 1,
      estado: "EN_PEDIDO",
      conCuenta: false,
    },
  ],
  figuras: [
    { id: ID(10), tipo: "BARRA", columna: 1, fila: 8, ancho: 5, alto: 2, version: 2 },
    { id: ID(11), tipo: "COCINA", columna: 11, fila: 6, ancho: 4, alto: 3, version: 1 },
  ],
};
const textos = armarLosTextosDelEditor({});
const ok = (pedido?: unknown): Promise<Respuesta<unknown>> => {
  void pedido;
  return Promise.resolve({ ok: true, dato: {} });
};

const montar = (guardar: (pedido: unknown) => Promise<Respuesta<unknown>> = ok) =>
  render(
    <EditorDelSalon plano={PLANO} medidas={MEDIDAS_DE_PRUEBA} textos={textos} guardar={guardar} />,
  );
const enPaleta = (nombre: string) =>
  page.getByRole("listitem").getByRole("button", { name: nombre, exact: true });
const enPlano = (nombre: string | RegExp) =>
  page.getByRole("group", { name: "Plano" }).getByRole("button", { name: nombre });
/** Toca una figura del plano como lo haría un puntero (la figura es un grupo SVG: se le manda el toque en su centro). */
const tocar = (nombre: string | RegExp) => {
  const g = enPlano(nombre).element();
  const r = g.getBoundingClientRect();
  const dato = {
    bubbles: true,
    clientX: r.left + r.width / 2,
    clientY: r.top + r.height / 2,
    pointerId: 1,
  };
  g.dispatchEvent(new PointerEvent("pointerdown", dato));
  g.dispatchEvent(new PointerEvent("pointerup", dato));
};
const guardarBoton = () => page.getByRole("button", { name: "Guardar", exact: true });

beforeEach(() => {
  olvidarLaOrientacionDeEstaVisita();
  localStorage.clear();
  router.refresh.mockClear();
});
afterEach(async () => {
  await page.viewport(390, 844);
});

describe("EditorDelSalon", () => {
  it("la paleta de ocho figuras, el plano y la vista del mozo; sin selección los botones de la figura están apagados; sin cambios «Guardar» y «Descartar» también; axe en 390 y 1280 px", async () => {
    for (const [ancho, alto] of [
      [390, 900],
      [1280, 800],
    ] as const) {
      await page.viewport(ancho, alto);
      const { unmount } = await montar();
      for (const nombre of [
        "Mesa redonda",
        "Mesa cuadrada",
        "Mesa larga",
        "Barra",
        "Pared",
        "Puerta",
        "Columna",
        "Cocina",
      ]) {
        await expect.element(enPaleta(nombre)).toBeVisible();
      }
      await expect.element(page.getByRole("group", { name: "Plano" })).toBeVisible();
      await expect.element(page.getByRole("heading", { name: "Así lo ve el mozo" })).toBeVisible();
      for (const nombre of ["Girar", "Más largo", "Más corto", "Quitar"]) {
        await expect
          .element(page.getByRole("button", { name: nombre, exact: true }))
          .toBeDisabled();
      }
      await expect.element(guardarBoton()).toBeDisabled();
      await expect.element(page.getByRole("button", { name: "Descartar" })).toBeDisabled();
      expect(await violacionesDeAccesibilidad()).toEqual([]);
      legibleYTocable();
      await unmount();
    }
  });

  it("agregar una figura la elige y habilita «Guardar»; guardar manda el id de lo nuevo, un doble toque es un solo guardado y la pantalla se recarga", async () => {
    const guardar = vi.fn((pedido: unknown) => ok(pedido));
    await montar(guardar);
    await userEvent.click(enPaleta("Columna"));
    await expect.element(page.getByText("Hay cambios sin guardar")).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Quitar", exact: true })).toBeEnabled();
    const boton = guardarBoton();
    await expect.element(boton).toBeEnabled();
    await boton.dblClick();
    await vi.waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(guardar).toHaveBeenCalledTimes(1);
    const pedido = guardar.mock.calls[0]?.[0] as { cambios: Record<string, unknown>[] };
    expect(pedido.cambios).toHaveLength(1);
    expect(pedido.cambios[0]).toMatchObject({
      accion: "CREAR",
      tipo: "COLUMNA",
      ancho: 1,
      alto: 1,
    });
    expect(String(pedido.cambios[0]?.["figuraId"])).toMatch(/^[0-9a-f-]{36}$/);
  });

  /** Toca un enlace «Volver» como el del encabezado y dice si salió el aviso de datos sin guardar en lugar de irse. */
  const tocarVolver = async () => {
    const enlace = document.createElement("a");
    enlace.href = "/salon/mesas";
    enlace.textContent = "Volver";
    // Si el aviso no lo frena, lo frena la prueba: el navegador no se va.
    const frenar = (e: Event) => {
      e.preventDefault();
    };
    enlace.addEventListener("click", frenar);
    // Arriba de todo: abajo lo tapa la barra fija de «Guardar».
    document.body.prepend(enlace);
    await userEvent.click(enlace);
    enlace.remove();
  };
  const aviso = () => page.getByRole("dialog");

  it("agrego una barra, toco «Volver» y avisa; «Seguir» deja lo cargado", async () => {
    await montar();
    await enPaleta("Barra").click();
    await tocarVolver();
    await expect.element(aviso()).toBeVisible();
    await page.getByRole("button", { name: "Seguir editando" }).click();
    await expect.element(guardarBoton()).toBeEnabled();
  });

  it("después de guardar y de que la pantalla traiga lo guardado, «Volver» NO avisa", async () => {
    const enviados: { cambios: Record<string, unknown>[] }[] = [];
    const guardar = (pedido: unknown) => {
      enviados.push(pedido as { cambios: Record<string, unknown>[] });
      return ok();
    };
    const vista = await montar(guardar);
    await enPaleta("Barra").click();
    await guardarBoton().click();
    await vi.waitFor(() => expect(router.refresh).toHaveBeenCalled());
    const id = String(enviados[0]?.cambios[0]?.["id"]);
    // Lo que trae la recarga: el plano con la barra nueva ya guardada.
    const guardado: PlanoParaElEditor = {
      ...PLANO,
      figuras: [
        ...PLANO.figuras,
        { id, tipo: "BARRA", columna: 1, fila: 3, ancho: 5, alto: 2, version: 1 },
      ],
    };
    await vista.rerender(
      <EditorDelSalon
        plano={guardado}
        medidas={MEDIDAS_DE_PRUEBA}
        textos={textos}
        guardar={guardar}
      />,
    );
    await expect.element(guardarBoton()).toBeDisabled();
    await tocarVolver();
    expect(aviso().elements()).toHaveLength(0);
  });

  it("un reintento tras un rechazo manda el MISMO id: no se duplica", async () => {
    const guardar = vi
      .fn<(pedido: unknown) => Promise<Respuesta<unknown>>>()
      .mockResolvedValueOnce({ ok: false, error: errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA") })
      .mockImplementation(ok);
    await montar(guardar);
    await userEvent.click(enPaleta("Barra"));
    await userEvent.click(guardarBoton());
    await vi.waitFor(() => expect(guardar).toHaveBeenCalledTimes(1));
    await expect.element(guardarBoton()).toBeEnabled();
    await userEvent.click(guardarBoton());
    await vi.waitFor(() => expect(guardar).toHaveBeenCalledTimes(2));
    expect(guardar.mock.calls[1]?.[0]).toEqual(guardar.mock.calls[0]?.[0]);
  });

  it("la mesa con cuenta abierta se elige pero no se mueve, no se renumera ni se quita; el aviso va en la barra de abajo; las flechas no la mueven", async () => {
    const guardar = vi.fn((pedido: unknown) => ok(pedido));
    await montar(guardar);
    const mesa = enPlano(/^Mesa 2/);
    tocar(/^Mesa 2/);
    await expect
      .element(page.getByText("La mesa 2 tiene una cuenta abierta: no se puede mover ni quitar."))
      .toBeVisible();
    await expect.element(page.getByRole("button", { name: "Quitar", exact: true })).toBeDisabled();
    await expect.element(page.getByLabelText("Número")).toBeDisabled();
    (mesa.element() as HTMLElement).focus();
    await userEvent.keyboard("{ArrowRight}{ArrowRight}{Delete}");
    await expect.element(guardarBoton()).toBeDisabled();
    expect(guardar).not.toHaveBeenCalled();
  });

  it("lo que se pisa se marca y bloquea «Guardar»; los números repetidos también; «Descartar» deja todo como estaba", async () => {
    await montar();
    const mesa1 = enPlano("Mesa 1");
    (mesa1.element() as HTMLElement).focus();
    await userEvent.keyboard("{ArrowRight}{ArrowRight}"); // la mesa 1 se mete en la mesa 2 (columna 4)
    await expect.element(page.getByText("Hay figuras superpuestas.")).toBeVisible();
    await expect.element(guardarBoton()).toBeDisabled();
    await userEvent.click(page.getByRole("button", { name: "Descartar" }));
    await expect.element(page.getByText("Hay figuras superpuestas.")).not.toBeInTheDocument();
    await expect.element(guardarBoton()).toBeDisabled();

    tocar("Mesa 1");
    const numero = page.getByLabelText("Número");
    await userEvent.fill(numero, "3");
    await expect.element(page.getByText("Hay dos mesas con el mismo número.")).toBeVisible();
    await expect.element(guardarBoton()).toBeDisabled();
    await userEvent.fill(numero, "7");
    await expect.element(page.getByText("Hay cambios sin guardar")).toBeVisible();
    await expect.element(guardarBoton()).toBeEnabled();
  });

  it("la barra se alarga, se acorta y se gira; la mesa no se gira ni se alarga; Supr quita lo elegido", async () => {
    await montar();
    tocar("Barra");
    await expect
      .element(page.getByRole("button", { name: "Más largo", exact: true }))
      .toBeEnabled();
    await userEvent.click(page.getByRole("button", { name: "Más largo", exact: true }));
    await expect.element(page.getByText("Hay cambios sin guardar")).toBeVisible();
    await userEvent.click(page.getByRole("button", { name: "Girar", exact: true }));
    await userEvent.click(page.getByRole("button", { name: "Quitar", exact: true }));
    await expect.element(enPlano("Barra")).not.toBeInTheDocument();
    tocar("Mesa 1");
    await expect.element(page.getByRole("button", { name: "Girar", exact: true })).toBeDisabled();
    await expect
      .element(page.getByRole("button", { name: "Más largo", exact: true }))
      .toBeDisabled();
    (enPlano("Mesa 3").element() as unknown as HTMLElement).focus();
    await userEvent.keyboard("{Delete}");
    await expect.element(enPlano("Mesa 3")).not.toBeInTheDocument();
  });

  it("la vista del mozo gira con los cuatro lados y se recuerda; los números no giran", async () => {
    await montar();
    const lado = (n: string) => page.getByRole("button", { name: n, exact: true });
    await expect.element(lado("Desde abajo")).toHaveAttribute("aria-pressed", "true");
    const vista = () => document.querySelector('svg[data-modo="mozo"]') as SVGSVGElement;
    const [vw0, vh0] = vista().getAttribute("viewBox")?.split(" ").slice(2).map(Number) ?? [];
    await userEvent.click(lado("Desde la izquierda"));
    await expect.element(lado("Desde la izquierda")).toHaveAttribute("aria-pressed", "true");
    const [vw1, vh1] = vista().getAttribute("viewBox")?.split(" ").slice(2).map(Number) ?? [];
    expect([vw1, vh1]).toEqual([vh0, vw0]);
    expect(localStorage.getItem("pd:salon:orientacion")).toBe("90");
    const numero = vista().querySelector('text[class*="numero"]');
    expect(numero?.getAttribute("transform") ?? "").toMatch(/rotate\(-90 /);
    for (const n of ["Desde arriba", "Desde la derecha", "Desde abajo"]) {
      await userEvent.click(lado(n));
      await expect.element(lado(n)).toHaveAttribute("aria-pressed", "true");
    }
  });
});
