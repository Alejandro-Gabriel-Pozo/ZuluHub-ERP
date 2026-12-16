import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import {
  errorDeCodigo,
  type ErrorPublico,
} from "../../../../../src/capacidades/experiencia/respuesta";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { legibleYTocable } from "../../pruebas/ayudas-de-emision";
import type { CartaParaArmar, ProductoParaArmar } from "./modelo-de-promocion";
import {
  PantallaDePromocion,
  type ResultadoDeGuardarLaPromocion,
} from "./PantallaDePromocion.cliente";
import { textosDePromocion } from "./textos-de-promocion";

const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

/**
 * «Nueva promoción» en Chromium (E8-T10): marcar una sección entera o platos sueltos, «Así queda», la medida sin tocar que frena guardar, «Guardar versión» manda el pedido armado con los
 * tres identificadores, el doble toque manda un solo envío, el error del servidor queda a la vista con lo escrito, al guardar bien vuelve a la lista con el aviso «Guardado» y la promoción nueva, un rechazo dice qué lugar o plato falla (con nombres, nunca posiciones),
 * y el teclado y axe en 390 y 1280 px.
 */
const plato = (
  id: string,
  nombre: string,
  seccionId: string,
  cambios: Partial<ProductoParaArmar> = {},
): ProductoParaArmar => ({
  id,
  nombre,
  seccionId,
  precio: { tipo: "BASE", importe: "1000.00" },
  variante: null,
  grupos: [],
  ...cambios,
});
const CARTA: CartaParaArmar = {
  secciones: [
    { id: "s-bebidas", nombre: "Bebidas" },
    { id: "s-cafes", nombre: "Cafés" },
  ],
  productos: [
    plato("gaseosa", "Gaseosa", "s-bebidas"),
    plato("agua", "Agua", "s-bebidas"),
    plato("latte", "Latte", "s-cafes", {
      precio: { tipo: "SEGUN_MEDIDA" },
      variante: {
        opciones: [
          { id: "chico", nombre: "Chico", precio: "2500.00" },
          { id: "mediano", nombre: "Mediano", precio: "3300.00" },
        ],
      },
    }),
  ],
};
const BIEN: ResultadoDeGuardarLaPromocion = { error: null, yaExistia: false };
const ERROR: ErrorPublico = errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA");

const pantalla = (
  guardar: (pedido: never) => Promise<ResultadoDeGuardarLaPromocion>,
  carta: CartaParaArmar = CARTA,
) => (
  <PantallaDePromocion
    carta={carta}
    textos={textosDePromocion()}
    guardar={guardar as never}
    errorGenerico={ERROR}
  />
);
const guardar = () => page.getByRole("button", { name: "Guardar versión", exact: true });
const casilla = (nombre: string) => page.getByRole("checkbox", { name: nombre, exact: true });
const abrir = (nombre: string) => page.getByRole("button", { name: nombre, exact: true });

afterEach(async () => {
  router.push.mockReset();
  await page.viewport(390, 844);
});

async function llenar(nombre = "Menú", precio = "9000") {
  await userEvent.fill(page.getByLabelText("Nombre", { exact: true }), nombre);
  await userEvent.fill(page.getByLabelText("Precio", { exact: true }), precio);
}

describe("PantallaDePromocion", () => {
  it("arranca vacía: «Guardar versión» apagado hasta tener nombre, precio y algo marcado", async () => {
    await render(pantalla(() => Promise.resolve(BIEN)));
    await expect.element(guardar()).toBeDisabled();
    await llenar();
    await expect.element(guardar()).toBeDisabled();
    await userEvent.click(casilla("Bebidas"));
    await expect.element(guardar()).toBeEnabled();
  });

  it("la sección entera dice «Toda la sección» y «Así queda» la nombra; con dos platos marcados aparecen «Elige uno» y «Van todos»", async () => {
    await render(pantalla(() => Promise.resolve(BIEN)));
    await userEvent.click(casilla("Bebidas"));
    await expect.element(page.getByText("Toda la sección").first()).toBeVisible();
    await userEvent.click(casilla("Bebidas"));
    await userEvent.click(abrir("Bebidas"));
    await userEvent.click(casilla("Gaseosa"));
    await userEvent.click(casilla("Agua"));
    await expect.element(page.getByText("2 de 2")).toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Elige uno", exact: true }))
      .toBeVisible();
    await userEvent.click(page.getByRole("button", { name: "Van todos", exact: true }));
    await expect
      .element(page.getByRole("button", { name: "Van todos", exact: true }))
      .toHaveAttribute("aria-pressed", "true");
  });

  it("un plato con medidas sin tocar frena guardar y «Así queda» lo dice; al tocar una medida se puede guardar", async () => {
    await render(pantalla(() => Promise.resolve(BIEN)));
    await llenar();
    await userEvent.click(abrir("Cafés"));
    await userEvent.click(casilla("Latte"));
    await expect.element(page.getByText("Medida: Sin elegir")).toBeVisible();
    await expect.element(guardar()).toBeDisabled();
    await userEvent.click(page.getByRole("button", { name: /^Chico/ }));
    await expect.element(guardar()).toBeEnabled();
    await userEvent.click(page.getByRole("button", { name: /^Mediano/ }));
    await expect
      .element(
        page.getByText(
          "Elige el cliente: CHICO o MEDIANO"
            .replace("CHICO", "Chico")
            .replace("MEDIANO", "Mediano"),
        ),
      )
      .toBeVisible();
  });

  it("«Guardar versión» manda el pedido con los tres identificadores y los lugares; al guardar bien vuelve a la lista con «Guardado» y la fila nueva", async () => {
    const enviar = vi.fn((pedido: unknown) => Promise.resolve({ ...BIEN, pedido }));
    await render(pantalla(enviar));
    await llenar("Menú ejecutivo", "11000");
    await userEvent.click(casilla("Bebidas"));
    await userEvent.click(guardar());
    await vi.waitFor(() => {
      expect(enviar).toHaveBeenCalledTimes(1);
    });
    const primero = enviar.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(primero).toMatchObject({
      nombre: "Menú ejecutivo",
      precio: "11000.00",
      componentes: [
        { tipo: "ELECCION_EN_SECCION", cantidad: 1, seccionDeCartaId: "s-bebidas", platos: [] },
      ],
    });
    expect(Object.keys(primero).sort()).toEqual([
      "componentes",
      "id",
      "nombre",
      "precio",
      "precioId",
      "versionId",
    ]);
    await vi.waitFor(() => {
      expect(router.push).toHaveBeenCalledTimes(1);
    });
    expect(router.push).toHaveBeenCalledWith(
      `/catalogo/promociones?guardado=1&nueva=${(primero as Record<string, string>)["id"]}`,
    );
  });

  it("un rechazo que dice el plato y el lugar sale con los NOMBRES; si la posición no existe en el pedido, sale el genérico y nunca un marcador ni un nombre inventado", async () => {
    const rechazo = (parametros: Record<string, string>, codigo: ErrorPublico["codigo"]) =>
      ({
        ...errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA"),
        codigo,
        clave:
          codigo === "CATALOGO_PROMOCION_PLATO_INVALIDO"
            ? "catalogo.promocion.error_plato"
            : "catalogo.promocion.error_lugar",
        parametros,
      }) as ErrorPublico;
    const respuestas: ResultadoDeGuardarLaPromocion[] = [
      {
        error: rechazo({ lugar: "1", plato: "2" }, "CATALOGO_PROMOCION_PLATO_INVALIDO"),
      },
      { error: rechazo({ lugar: "1" }, "CATALOGO_PROMOCION_LUGAR_INVALIDO") },
      { error: rechazo({ lugar: "9" }, "CATALOGO_PROMOCION_LUGAR_INVALIDO") },
      { error: rechazo({ lugar: "1", plato: "3" }, "CATALOGO_PROMOCION_PLATO_INVALIDO") },
    ];
    const enviar = vi.fn(() => Promise.resolve(respuestas.shift() ?? BIEN));
    const conSoda = {
      ...CARTA,
      productos: [...CARTA.productos, plato("soda", "Soda", "s-bebidas")],
    };
    await render(pantalla(enviar, conSoda));
    await llenar();
    await userEvent.click(abrir("Bebidas"));
    await userEvent.click(casilla("Gaseosa"));
    await userEvent.click(casilla("Agua"));
    await userEvent.click(guardar());
    await expect.element(page.getByText("«Agua» no se puede usar en «Bebidas».")).toBeVisible();
    await userEvent.click(guardar());
    await expect.element(page.getByText("«Bebidas» no está completo.")).toBeVisible();
    await userEvent.click(guardar());
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
    await userEvent.click(guardar());
    await vi.waitFor(() => {
      expect(enviar).toHaveBeenCalledTimes(4);
    });
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
    expect(page.getByText("{plato}").elements()).toHaveLength(0);
    expect(router.push).not.toHaveBeenCalled();
  });

  it("el doble toque manda un solo envío; un error del servidor queda a la vista y reintentar manda las MISMAS claves", async () => {
    let resolver: (r: ResultadoDeGuardarLaPromocion) => void = () => undefined;
    const enviar = vi
      .fn((pedido: unknown): Promise<ResultadoDeGuardarLaPromocion> =>
        Promise.resolve({ ...BIEN, pedido }),
      )
      .mockImplementationOnce(
        () => new Promise<ResultadoDeGuardarLaPromocion>((r) => (resolver = r)),
      )
      .mockImplementation(() => Promise.resolve(BIEN));
    await render(pantalla(enviar));
    await llenar();
    await userEvent.click(casilla("Bebidas"));
    await userEvent.dblClick(guardar());
    resolver({ error: ERROR });
    await expect.element(page.getByRole("alert")).toBeVisible();
    expect(enviar).toHaveBeenCalledTimes(1);
    await expect.element(page.getByLabelText("Nombre", { exact: true })).toHaveValue("Menú");
    await userEvent.click(guardar());
    await vi.waitFor(() => {
      expect(enviar).toHaveBeenCalledTimes(2);
    });
    const a = enviar.mock.calls[0]?.[0] as Record<string, string>;
    const b = enviar.mock.calls[1]?.[0] as Record<string, string>;
    expect([b["id"], b["precioId"], b["versionId"]]).toEqual([
      a["id"],
      a["precioId"],
      a["versionId"],
    ]);
  });

  it.each([
    [390, 844],
    [1280, 800],
  ])(
    "sin violaciones de accesibilidad a %i px, con una sección abierta y platos marcados",
    async (ancho, alto) => {
      await page.viewport(ancho, alto);
      await render(pantalla(() => Promise.resolve(BIEN)));
      await llenar();
      await userEvent.click(abrir("Cafés"));
      await userEvent.click(casilla("Latte"));
      await userEvent.click(page.getByRole("button", { name: /^Chico/ }));
      expect(await violacionesDeAccesibilidad()).toEqual([]);
      legibleYTocable();
    },
  );
});
