import { afterEach, describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { legibleYTocable } from "../../pruebas/ayudas-de-emision";
import { ArmazonDeOperacion } from "../sesion/ArmazonDeOperacion";
import { armarLosPendientes } from "./modelo-de-pendientes";
import { PantallaDePendientesDeFacturar } from "./PantallaDePendientesDeFacturar";

/**
 * «Pendientes de facturar» en Chromium (E1 §3.6): una tarjeta por venta cobrada, cada una un enlace real a Emitir desde ese ticket; el aviso
 * cuando no hay; «Página siguiente»; axe, tamaños y sin desborde en 390 y 1280 px.
 */

const T1 = "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d";
const T2 = "8b7a6c5d-4e3f-4a2b-9c1d-0e9f8a7b6c5d";
const SUCURSAL = "5c4b3a29-1807-4f6e-9d5c-4b3a29180716";

const enArmazon = (cuerpo: React.ReactNode) => (
  <ArmazonDeOperacion
    titulo={texto({}, "fiscal.pantalla.pendientes_titulo")}
    actual="comprobantes"
    marca="Hotel del Lago"
    empresa="Café del Puerto"
    modulos={[
      {
        clave: "comprobantes",
        href: "/facturacion/comprobantes",
        etiqueta: "Comprobantes",
        icono: "comprobantes",
      },
    ]}
  >
    {cuerpo}
  </ArmazonDeOperacion>
);

const lista = armarLosPendientes(
  {},
  {
    tickets: [
      {
        ticketId: T1,
        numero: 124,
        fechaNegocio: "2026-11-09",
        total: { moneda: "ARS", monto: "17525.00" },
      },
      {
        ticketId: T2,
        numero: 125,
        fechaNegocio: "2026-11-09",
        total: { moneda: "ARS", monto: "1234567890.00" },
      },
    ],
    siguiente: { fechaNegocio: "2026-11-09", numero: 125, sucursalId: SUCURSAL },
  },
);

/** Con estadías y señas, y el motivo más largo (noches sin pasar): el caso que más empuja el ancho. */
const conEstadias = armarLosPendientes(
  {},
  {
    tickets: [],
    siguiente: null,
    estadias: [
      {
        estadiaId: T1,
        reservaId: null,
        titular: "Ana Pérez",
        habitacion: "101",
        entrada: "2026-11-09",
        salida: "2026-11-12",
        porFacturar: "1234567890.12",
        sinPasar: [
          { noche: "2026-11-09", productos: ["Alojamiento"] },
          { noche: "2026-11-10", productos: ["Alojamiento", "Desayuno"] },
        ],
        senas: [{ cobroId: T2, fecha: "2026-11-01", importe: "50000.00" }],
        retenciones: [
          { resolucionId: SUCURSAL, cobroId: T2, fecha: "2026-11-05", importe: "1234567890.12" },
        ],
      },
    ],
  },
);

afterEach(async () => {
  await page.viewport(390, 844);
});

describe("pendientes de facturar", () => {
  it("una tarjeta por venta, cada una un enlace a Emitir desde ese ticket, con su número, su día y su total; y «Página siguiente»", async () => {
    await render(enArmazon(<PantallaDePendientesDeFacturar pendientes={lista} />));
    await expect.element(page.getByText("Venta N.º 124")).toBeVisible();
    await expect.element(page.getByText("$ 17.525,00")).toBeVisible();
    const enlaces = [...document.querySelectorAll('a[href*="/emitir/venta/"]')].map((a) =>
      a.getAttribute("href"),
    );
    expect(enlaces).toEqual([
      `/facturacion/comprobantes/emitir/venta/${T1}`,
      `/facturacion/comprobantes/emitir/venta/${T2}`,
    ]);
    await expect
      .element(page.getByRole("link", { name: "Página siguiente" }))
      .toHaveAttribute("href", lista.siguiente?.href ?? "");
  });

  it("sin ventas: el aviso «No hay ventas pendientes de facturar» y ninguna tarjeta", async () => {
    await render(
      enArmazon(
        <PantallaDePendientesDeFacturar
          pendientes={armarLosPendientes({}, { tickets: [], siguiente: null })}
        />,
      ),
    );
    await expect.element(page.getByText("No hay ventas pendientes de facturar")).toBeVisible();
    expect(document.querySelectorAll('a[href*="/emitir/venta/"]').length).toBe(0);
  });

  it("se ven las ventas pendientes y el aviso de «no hay» en celular Y en escritorio (la tabla del Listado no existe acá)", async () => {
    for (const [ancho, alto] of [
      [390, 1600],
      [1280, 1100],
    ] as const) {
      await page.viewport(ancho, alto);
      const conVentas = await render(
        enArmazon(<PantallaDePendientesDeFacturar pendientes={lista} />),
      );
      await expect.element(page.getByText("Venta N.º 124")).toBeVisible();
      await expect.element(page.getByText("$ 17.525,00")).toBeVisible();
      await expect.element(page.getByRole("link", { name: "Página siguiente" })).toBeVisible();
      expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
      await conVentas.unmount();
      const vacia = await render(
        enArmazon(
          <PantallaDePendientesDeFacturar
            pendientes={armarLosPendientes({}, { tickets: [], siguiente: null })}
          />,
        ),
      );
      await expect.element(page.getByText("No hay ventas pendientes de facturar")).toBeVisible();
      await vacia.unmount();
    }
  });

  it("axe, tamaños y sin desborde en 390 y 1280 px (también con un total enorme)", async () => {
    // Alto suficiente para ver todo sin scroll (la barra inferior fija no tapa nada), como las demás pruebas del facturador.
    for (const [ancho, alto] of [
      [390, 1600],
      [1280, 1100],
    ] as const) {
      await page.viewport(ancho, alto);
      const { unmount } = await render(
        enArmazon(<PantallaDePendientesDeFacturar pendientes={lista} />),
      );
      expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
      legibleYTocable();
      await unmount();
    }
  });

  it("estadías y señas: cada una con su motivo y su enlace, sin desborde en 360 px", async () => {
    await page.viewport(360, 1600);
    await render(enArmazon(<PantallaDePendientesDeFacturar pendientes={conEstadias} />));
    await expect.element(page.getByText("Seña sin facturar")).toBeVisible();
    await expect.element(page.getByText(/^Falta pasar a la cuenta: 09\/11/)).toBeVisible();
    expect(document.querySelectorAll('a[href^="/reservas/cuenta?"]').length).toBe(1);
    expect(
      document.querySelectorAll('a[href^="/facturacion/comprobantes/pendientes/sena?"]').length,
    ).toBe(2);
    await expect.element(page.getByText("Penalidad retenida sin facturar")).toBeVisible();
    expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
    legibleYTocable();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(360);
  });

  it.each([
    ["system-ui", 24],
    ["system-ui", 28],
    ['"DejaVu Sans"', 24],
    ['"DejaVu Sans"', 28],
  ])(
    "a 360 px con fuente %s de %i px: el importe entero y adentro, y los datos sin aplastar",
    async (fuente, letra) => {
      document.documentElement.style.setProperty("--tipo-familia-cuerpo", fuente);
      document.documentElement.style.fontSize = `${String(letra)}px`;
      await page.viewport(360, 3000);
      try {
        await render(enArmazon(<PantallaDePendientesDeFacturar pendientes={conEstadias} />));
        await expect.element(page.getByText("Seña sin facturar")).toBeVisible();
        expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(360);
        for (const tarjeta of document.querySelectorAll('a[href^="/reservas/"]')) {
          const [datos, cifras] = tarjeta.children;
          const estilo = getComputedStyle(tarjeta);
          const util =
            tarjeta.clientWidth -
            Number.parseFloat(estilo.paddingLeft) -
            Number.parseFloat(estilo.paddingRight);
          // Los datos toman al menos 8rem o todo el ancho útil de la tarjeta.
          expect(datos?.getBoundingClientRect().width).toBeGreaterThanOrEqual(
            Math.min(8 * letra, util) - 1,
          );
          // La primera cifra queda dentro de la tarjeta y de la pantalla: un importe cortado por la izquierda se lee como otro número.
          const texto = document.createRange();
          texto.selectNodeContents(cifras?.firstElementChild as Element);
          for (const r of texto.getClientRects()) {
            expect(r.left).toBeGreaterThanOrEqual(tarjeta.getBoundingClientRect().left);
            expect(r.left).toBeGreaterThanOrEqual(0);
          }
          // El importe no se sale de la tarjeta.
          expect(cifras?.getBoundingClientRect().right).toBeLessThanOrEqual(
            tarjeta.getBoundingClientRect().right,
          );
        }
        // Un importe corriente queda en un solo renglón (el de la seña).
        const corriente = page.getByText("$ 50.000,00").element();
        const rango = document.createRange();
        rango.selectNodeContents(corriente);
        expect(new Set([...rango.getClientRects()].map((r) => Math.round(r.top))).size).toBe(1);
      } finally {
        document.documentElement.style.fontSize = "";
        document.documentElement.style.removeProperty("--tipo-familia-cuerpo");
      }
    },
  );
});
