import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { errorDeCodigo } from "../../../../../src/capacidades/experiencia/respuesta";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { ArmazonDeOperacion } from "../sesion/ArmazonDeOperacion";
import { FormularioDeAltaDeSucursal } from "./FormularioDeAltaDeSucursal.cliente";
import {
  armarElFormularioDeAltaDeSucursal,
  armarLaListaDeSucursales,
  type SucursalParaLaPantalla,
} from "./modelo-de-sucursales";
import { PantallaDeListaDeSucursales } from "./PantallaDeListaDeSucursales";

/**
 * «Sucursales» en Chromium real: la lista sin violaciones graves de accesibilidad, con las activas primero y las desactivadas al final con «Desactivado»; «Nueva sucursal», «Desactivar» y «Reactivar» únicamente para quien puede;
 * el alta manda SOLO el nombre y un doble toque es un solo envío; «Desactivar» y «Reactivar» no mandan campos (el id va ligado en la acción), un doble toque es un solo envío y un rechazo del servidor sale como error debajo.
 * Previene: un botón que se dibuja sin permiso y un envío doble.
 */
const S = (n: number) => `0b0b0b0b-1111-4222-8333-44444444444${n}`;
const sucursal = (n: number, nombre: string, activa = true): SucursalParaLaPantalla => ({
  id: S(n),
  nombre,
  activa,
});
const TODO = { crear: true, desactivar: true, reactivar: true } as const;
const NADA = { crear: false, desactivar: false, reactivar: false } as const;

const conArmazon = (hijo: React.ReactNode) => (
  <ArmazonDeOperacion titulo="Sucursales" marca="Zulú Pan" empresa="Lácteos del Sur">
    {hijo}
  </ArmazonDeOperacion>
);

/** Una acción de servidor falsa que anota cada pedido (lo que mandó el formulario) y tarda un poco, para probar el doble toque. */
function accionQueAnota() {
  const pedidos: Record<string, string[]>[] = [];
  const accion: AccionDeFormulario = async (_previo, datos) => {
    const lectura: Record<string, string[]> = {};
    for (const [k, v] of datos.entries())
      (lectura[k] ??= []).push(typeof v === "string" ? v : "(archivo)");
    pedidos.push(lectura);
    await new Promise((r) => setTimeout(r, 150));
    return { error: null };
  };
  return { accion, pedidos };
}

describe("PantallaDeListaDeSucursales", () => {
  it("sin violaciones graves de accesibilidad; las activas primero y las desactivadas al final con «Desactivado»; «Nueva sucursal» lleva al alta", async () => {
    const lista = armarLaListaDeSucursales(
      [sucursal(1, "Casa Central"), sucursal(2, "Antigua", false), sucursal(3, "Centro")],
      {},
      TODO,
    );
    await render(
      conArmazon(
        <PantallaDeListaDeSucursales lista={lista} accionDe={() => accionQueAnota().accion} />,
      ),
    );
    expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
    const nombres = [...document.querySelectorAll("main li")].map(
      (li) => li.querySelector("span")?.textContent,
    );
    expect(nombres).toEqual(["Casa Central", "Centro", "Antigua"]);
    expect(page.getByText("Desactivado").elements()).toHaveLength(1);
    expect(page.getByRole("button", { name: "Desactivar" }).elements()).toHaveLength(2);
    expect(page.getByRole("button", { name: "Reactivar" }).elements()).toHaveLength(1);
    await expect
      .element(page.getByRole("link", { name: "Nueva sucursal" }))
      .toHaveAttribute("href", "/cuenta/sucursales/nueva");
  });

  it("sin permiso no se dibuja ni «Nueva sucursal», ni «Desactivar», ni «Reactivar»; el estado sí se ve", async () => {
    const lista = armarLaListaDeSucursales(
      [sucursal(1, "Casa Central"), sucursal(2, "Antigua", false)],
      {},
      NADA,
    );
    await render(
      conArmazon(
        <PantallaDeListaDeSucursales lista={lista} accionDe={() => accionQueAnota().accion} />,
      ),
    );
    await expect.element(page.getByText("Casa Central")).toBeVisible();
    await expect.element(page.getByText("Desactivado")).toBeVisible();
    expect(page.getByRole("link", { name: "Nueva sucursal" }).elements()).toHaveLength(0);
    expect(page.getByRole("main").getByRole("button").elements()).toHaveLength(0);
  });

  it("solo con permiso de desactivar sale «Desactivar» y no «Reactivar», y al revés", () => {
    const filas = [sucursal(1, "Casa Central"), sucursal(2, "Antigua", false)];
    const soloDesactivar = armarLaListaDeSucursales(filas, {}, { ...NADA, desactivar: true });
    expect(soloDesactivar.filas.map((f) => f.accion?.cambio ?? null)).toEqual(["DESACTIVAR", null]);
    const soloReactivar = armarLaListaDeSucursales(filas, {}, { ...NADA, reactivar: true });
    expect(soloReactivar.filas.map((f) => f.accion?.cambio ?? null)).toEqual([null, "REACTIVAR"]);
  });

  it("«Desactivar» no manda campos, un doble toque es un solo envío y la acción es la de esa fila", async () => {
    const { accion, pedidos } = accionQueAnota();
    const pedidas: string[] = [];
    const lista = armarLaListaDeSucursales([sucursal(1, "Casa Central")], {}, TODO);
    await render(
      conArmazon(
        <PantallaDeListaDeSucursales
          lista={lista}
          accionDe={(cambio, id) => {
            pedidas.push(`${cambio}:${id}`);
            return accion;
          }}
        />,
      ),
    );
    await page.getByRole("button", { name: "Desactivar" }).dblClick();
    await expect.poll(() => pedidos.length).toBeGreaterThan(0);
    await new Promise((r) => setTimeout(r, 400));
    expect(pedidos).toEqual([{}]);
    expect(pedidas[0]).toBe(`DESACTIVAR:${S(1)}`);
  });

  it("si el servidor rechaza, el genérico sale en la fila y el botón queda disponible", async () => {
    const rechazo: AccionDeFormulario = () =>
      Promise.resolve({ error: errorDeCodigo("USUARIOS_NO_PERMITIDO") });
    const lista = armarLaListaDeSucursales([sucursal(2, "Antigua", false)], {}, TODO);
    await render(
      conArmazon(<PantallaDeListaDeSucursales lista={lista} accionDe={() => rechazo} />),
    );
    await page.getByRole("button", { name: "Reactivar" }).click();
    await expect.element(page.getByText("Esta acción no está permitida")).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Reactivar" })).toBeEnabled();
  });
});

describe("FormularioDeAltaDeSucursal", () => {
  it("manda solo el nombre y un doble toque es un solo envío", async () => {
    const { accion, pedidos } = accionQueAnota();
    await render(
      conArmazon(
        <FormularioDeAltaDeSucursal
          formulario={armarElFormularioDeAltaDeSucursal({})}
          accion={accion}
          rutaDeLaLista="/cuenta/sucursales"
        />,
      ),
    );
    expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
    await page.getByLabelText("Nombre").fill("Terminal");
    await page.getByRole("button", { name: "Guardar" }).dblClick();
    await expect.poll(() => pedidos.length).toBeGreaterThan(0);
    await new Promise((r) => setTimeout(r, 400));
    expect(pedidos).toEqual([{ nombre: ["Terminal"] }]);
    await expect
      .element(page.getByRole("link", { name: "Cancelar" }))
      .toHaveAttribute("href", "/cuenta/sucursales");
  });
});
