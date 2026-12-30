import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { FiltrosDeLaLista } from "./FiltrosDeLaLista.cliente";
import { ListaDeComprobantesCargados } from "./ListaDeComprobantesCargados";
import { PantallaDelComprobanteCargado } from "./PantallaDelComprobanteCargado";
import type { DetalleArmado, TarjetaDeComprobante } from "./modelo-de-comprobantes-cargados";
import { textosDeComprobantesCargados } from "./textos-de-comprobantes-cargados";

const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

/**
 * La lista y el detalle de los comprobantes cargados (CVC-3b-2) en un navegador real: los filtros actúan al cambiar (sin botón «Aplicar»), la dirección que arman lleva solo lo que se eligió y vuelve a la primera
 * página, la sucursal solo se ofrece con más de una y las fechas esperan a estar completas; las tarjetas llevan al detalle, el anulado va tachado con su leyenda y la lista vacía no lleva texto; el detalle muestra
 * conceptos, notas e historia y, del tique, solo el total. Sin violaciones de accesibilidad (axe).
 */
const textos = textosDeComprobantesCargados();
const S1 = "0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b";
const S2 = "7d2e1f00-1111-4222-8333-944455556666";
const P1 = "5a5a5a5a-1111-4222-8333-444455556666";
const SIN_FILTROS = { sucursal: "", estado: "", punto: "", desde: "", hasta: "" } as const;
const SUCURSALES = [
  { valor: S1, etiqueta: "Centro" },
  { valor: S2, etiqueta: "Norte" },
];
const PUNTOS = [{ valor: P1, etiqueta: "00003" }];

beforeEach(() => {
  router.push.mockClear();
});

describe("FiltrosDeLaLista", () => {
  it("cinco filtros con dos sucursales; sin botón «Aplicar»; sin violaciones de accesibilidad", async () => {
    await render(
      <FiltrosDeLaLista
        filtros={SIN_FILTROS}
        sucursalActiva={S1}
        sucursales={SUCURSALES}
        puntos={PUNTOS}
        textos={textos}
      />,
    );
    for (const rotulo of ["Sucursal", "Punto de venta externo", "Desde", "Hasta", "Estado"]) {
      await expect.element(page.getByLabelText(rotulo)).toBeVisible();
    }
    expect(page.getByRole("button").elements()).toHaveLength(0);
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
  });

  it("con una sola sucursal no se ofrece el filtro y nunca hay «todas»", async () => {
    await render(
      <FiltrosDeLaLista
        filtros={SIN_FILTROS}
        sucursalActiva={S1}
        sucursales={[SUCURSALES[0] as (typeof SUCURSALES)[number]]}
        puntos={PUNTOS}
        textos={textos}
      />,
    );
    expect(page.getByLabelText("Sucursal").elements()).toHaveLength(0);
    document.querySelectorAll("option").forEach((o) => {
      expect(o.textContent).not.toMatch(/^Todas?$/);
    });
  });

  it("cambiar un filtro lleva a la lista con ese filtro y sin la página (el cursor viejo no sirve)", async () => {
    await render(
      <FiltrosDeLaLista
        filtros={{ ...SIN_FILTROS, estado: "CARGADO" }}
        sucursalActiva={S1}
        sucursales={SUCURSALES}
        puntos={PUNTOS}
        textos={textos}
      />,
    );
    await userEvent.selectOptions(page.getByLabelText("Estado"), "ANULADO");
    expect(router.push).toHaveBeenLastCalledWith("/ventas-cargadas?estado=ANULADO");
    await userEvent.selectOptions(page.getByLabelText("Punto de venta externo"), P1);
    expect(router.push).toHaveBeenLastCalledWith(`/ventas-cargadas?estado=CARGADO&punto=${P1}`);
    await userEvent.selectOptions(page.getByLabelText("Sucursal"), S2);
    expect(router.push).toHaveBeenLastCalledWith(`/ventas-cargadas?sucursal=${S2}&estado=CARGADO`);
    await userEvent.selectOptions(page.getByLabelText("Estado"), "");
    expect(router.push).toHaveBeenLastCalledWith("/ventas-cargadas");
  });

  it("las fechas actúan al estar completas o vacías, no con medio día escrito", async () => {
    await render(
      <FiltrosDeLaLista
        filtros={SIN_FILTROS}
        sucursalActiva={S1}
        sucursales={SUCURSALES}
        puntos={PUNTOS}
        textos={textos}
      />,
    );
    await userEvent.fill(page.getByLabelText("Desde"), "2026-12-01");
    expect(router.push).toHaveBeenLastCalledWith("/ventas-cargadas?desde=2026-12-01");
    await userEvent.fill(page.getByLabelText("Hasta"), "2026-12-31");
    expect(router.push).toHaveBeenLastCalledWith("/ventas-cargadas?hasta=2026-12-31");
  });

  it("sin sucursal elegida el selector arranca con «Elegí una opción»", async () => {
    await render(
      <FiltrosDeLaLista
        filtros={SIN_FILTROS}
        sucursalActiva=""
        sucursales={SUCURSALES}
        puntos={PUNTOS}
        textos={textos}
      />,
    );
    await expect.element(page.getByLabelText("Sucursal")).toHaveValue("");
    expect(
      [...document.querySelectorAll("option")].some((o) => o.textContent === "Elegí una opción"),
    ).toBe(true);
  });
});

const tarjeta = (parcial: Partial<TarjetaDeComprobante> = {}): TarjetaDeComprobante => ({
  id: S1,
  href: `/ventas-cargadas/${S1}`,
  titulo: "Factura A 00003-00000430",
  importe: "$ 217.800,00",
  linea: "12/12/2026 · Distribuidora Sur S.R.L. · Centro",
  estado: "Cargado",
  anulada: false,
  anulacion: null,
  sobre: null,
  sinCobro: null,
  ...parcial,
});

describe("ListaDeComprobantesCargados", () => {
  it("cada tarjeta es un enlace al detalle con su título, importe y línea; el anulado va tachado con su leyenda; la nota dice sobre qué factura está", async () => {
    await render(
      <ListaDeComprobantesCargados
        nombre="Comprobantes de venta cargados"
        siguiente={null}
        tarjetas={[
          tarjeta(),
          tarjeta({
            id: S2,
            href: `/ventas-cargadas/${S2}`,
            titulo: "Factura A 00003-00000429",
            estado: "Anulado",
            anulada: true,
            anulacion: "Reemplazada por la 00003-00000430",
          }),
          tarjeta({
            id: P1,
            href: `/ventas-cargadas/${P1}`,
            titulo: "Nota de crédito A 00003-00000012",
            importe: "-$ 21.780,00",
            sobre: "Sobre la factura 00003-00000430",
          }),
        ]}
      />,
    );
    const enlaces = page.getByRole("link").elements();
    expect(enlaces.map((e) => e.getAttribute("href"))).toEqual([
      `/ventas-cargadas/${S1}`,
      `/ventas-cargadas/${S2}`,
      `/ventas-cargadas/${P1}`,
    ]);
    await expect
      .element(page.getByText("Reemplazada por la 00003-00000430", { exact: false }))
      .toBeVisible();
    await expect
      .element(page.getByText("Sobre la factura 00003-00000430", { exact: false }))
      .toBeVisible();
    const anulada = enlaces[1] as HTMLElement;
    expect(
      getComputedStyle(anulada.querySelector("span span") as HTMLElement).textDecorationLine,
    ).toBe("line-through");
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
  });

  it("«Página siguiente» solo si el servidor dio la clave; lista vacía sin ningún texto", async () => {
    await render(
      <ListaDeComprobantesCargados
        nombre="Comprobantes de venta cargados"
        tarjetas={[]}
        siguiente={null}
      />,
    );
    expect(page.getByRole("link").elements()).toHaveLength(0);
    expect(document.body.textContent.trim()).toBe("");
  });

  it("con la página que sigue ofrece el enlace con el texto del catálogo", async () => {
    await render(
      <ListaDeComprobantesCargados
        nombre="Comprobantes de venta cargados"
        tarjetas={[tarjeta()]}
        siguiente={{ texto: "Página siguiente", href: "/ventas-cargadas?despues=x" }}
      />,
    );
    await expect.element(page.getByRole("link", { name: "Página siguiente" })).toBeVisible();
  });
});

const detalle = (parcial: Partial<DetalleArmado> = {}): DetalleArmado => ({
  titulo: "Factura A 00003-00000430",
  estado: "Cargado",
  anulacion: null,
  sobre: null,
  filas: [
    { rotulo: "Fecha", valor: "12/12/2026" },
    { rotulo: "Cliente", valor: "Distribuidora Sur S.R.L." },
    { rotulo: "Sucursal", valor: "Centro" },
    { rotulo: "Total", valor: "$ 217.800,00" },
    { rotulo: "Medio de pago", valor: "Efectivo" },
  ],
  conceptos: [{ nombre: "Alojamiento", alicuota: "21 %", importe: "$ 180.000,00" }],
  notas: [
    {
      id: S2,
      href: `/ventas-cargadas/${S2}`,
      titulo: "Nota de crédito A 00003-00000012",
      importe: "-$ 21.780,00",
      vigente: true,
    },
  ],
  historia: ["Registrado por ana@ejemplo.com · 12/12/2026 11:02", "Reemplaza a la 00003-00000429"],
  ...parcial,
});

describe("PantallaDelComprobanteCargado", () => {
  it("fecha, cliente, sucursal, total y medio de pago; conceptos, notas con enlace e historia; sin botones; sin violaciones de accesibilidad", async () => {
    await render(
      <PantallaDelComprobanteCargado
        detalle={detalle()}
        textos={textos}
        anular={null}
        textoDeAnular="Anular"
      />,
    );
    for (const t of [
      "Distribuidora Sur S.R.L.",
      "$ 217.800,00",
      "Efectivo",
      "Alojamiento · 21 %",
      "$ 180.000,00",
      "Notas sobre esta factura",
      "Historia",
      "Registrado por ana@ejemplo.com · 12/12/2026 11:02",
      "Reemplaza a la 00003-00000429",
    ]) {
      await expect.element(page.getByText(t, { exact: true })).toBeVisible();
    }
    expect(page.getByRole("button").elements()).toHaveLength(0);
    expect(
      page
        .getByRole("link", { name: "Nota de crédito A 00003-00000012" })
        .element()
        .getAttribute("href"),
    ).toBe(`/ventas-cargadas/${S2}`);
    expect(await violacionesDeAccesibilidad(document.body)).toEqual([]);
  });

  it("del tique y de la factura T solo sale el total: sin conceptos", async () => {
    await render(
      <PantallaDelComprobanteCargado
        detalle={detalle({ conceptos: null, notas: [], historia: [] })}
        textos={textos}
        anular={null}
        textoDeAnular="Anular"
      />,
    );
    expect(page.getByText("Conceptos").elements()).toHaveLength(0);
    expect(page.getByText("Alojamiento").elements()).toHaveLength(0);
    await expect.element(page.getByText("$ 217.800,00", { exact: true })).toBeVisible();
  });

  it("un anulado muestra su marca y la leyenda", async () => {
    await render(
      <PantallaDelComprobanteCargado
        detalle={detalle({ estado: "Anulado", anulacion: "Error de carga" })}
        textos={textos}
        anular={null}
        textoDeAnular="Anular"
      />,
    );
    await expect.element(page.getByText("Anulado")).toBeVisible();
    await expect.element(page.getByText("Error de carga", { exact: false })).toBeVisible();
  });
});
