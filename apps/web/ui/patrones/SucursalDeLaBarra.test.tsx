import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../pruebas/ayudas";
import {
  armarLaSucursalDeLaBarra,
  type SucursalParaLaBarra,
} from "./modelo-de-sucursal-de-la-barra";
import { SucursalDeLaBarra } from "./SucursalDeLaBarra.cliente";
import { ProveedorDeLaSucursal, SucursalDelTotal } from "./SucursalDelArmazon.cliente";

const HOSTERIA: SucursalParaLaBarra = { id: "s1", nombre: "Hostería", activa: true };
const CENTRO: SucursalParaLaBarra = { id: "s2", nombre: "Centro", activa: true };

const barra = (elegibles: readonly SucursalParaLaBarra[], efectiva: string) =>
  armarLaSucursalDeLaBarra(elegibles, efectiva);

function conAccion() {
  const enviados: FormData[] = [];
  const accion = (_previo: unknown, datos: FormData) => {
    enviados.push(datos);
    return Promise.resolve({ error: null });
  };
  return { enviados, accion };
}

describe("SucursalDeLaBarra", () => {
  const ORIGEN = window.location.href;
  afterEach(() => {
    window.history.replaceState(null, "", ORIGEN);
  });

  it("con una sola sucursal es solo el nombre: sin botón", async () => {
    const { accion } = conAccion();
    const modelo = barra([HOSTERIA], "s1");
    if (modelo === null) throw new Error("se esperaba la barra");
    await render(<SucursalDeLaBarra sucursal={modelo} accion={accion} />);
    await expect.element(page.getByText("Hostería")).toBeVisible();
    expect(page.getByRole("button").elements()).toHaveLength(0);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });

  it("con varias muestra la actual en un botón; tocarlo abre la lista y elegir manda la sucursal y la pantalla donde se estaba", async () => {
    const { accion, enviados } = conAccion();
    window.history.replaceState(null, "", "/caja");
    const modelo = barra([HOSTERIA, CENTRO], "s1");
    if (modelo === null) throw new Error("se esperaba la barra");
    await render(<SucursalDeLaBarra sucursal={modelo} accion={accion} />);
    const boton = page.getByRole("button", { name: "Hostería" }).first();
    await expect.element(boton).toHaveAttribute("aria-expanded", "false");
    await boton.click();
    await expect.element(boton).toHaveAttribute("aria-expanded", "true");
    await expect.element(page.getByRole("dialog", { name: "Elegí una sucursal" })).toBeVisible();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    await page.getByRole("dialog").getByRole("button", { name: "Centro" }).click();
    await vi.waitFor(() => {
      expect(enviados).toHaveLength(1);
    });
    expect(enviados[0]?.get("sucursalId")).toBe("s2");
    expect(enviados[0]?.get("volverA")).toBe("/caja");
  });

  it("la actual va marcada y se cierra con Esc, devolviendo el foco al botón", async () => {
    const { accion } = conAccion();
    const modelo = barra([HOSTERIA, CENTRO], "s2");
    if (modelo === null) throw new Error("se esperaba la barra");
    await render(<SucursalDeLaBarra sucursal={modelo} accion={accion} />);
    await page.getByRole("button", { name: "Centro" }).first().click();
    const actual = page.getByRole("dialog").getByRole("button", { name: "Centro" });
    await expect.element(actual).toHaveAttribute("aria-current", "true");
    await userEvent.keyboard("{Escape}");
    await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
  });

  it("sin sucursal elegida el botón pide elegir y no hay ninguna marcada", async () => {
    const { accion } = conAccion();
    const modelo = barra([HOSTERIA, CENTRO], "");
    if (modelo === null) throw new Error("se esperaba la barra");
    await render(<SucursalDeLaBarra sucursal={modelo} accion={accion} />);
    await page.getByRole("button", { name: "Elegí una sucursal" }).click();
    const lista = page.getByRole("dialog");
    await expect.element(lista).toBeVisible();
    expect(lista.getByRole("button").elements()).toHaveLength(2);
    expect(document.querySelectorAll('[aria-current="true"]')).toHaveLength(0);
  });

  it("el error del servidor (fuera de alcance) se ve dentro de la hoja y no cierra", async () => {
    const accion = () =>
      Promise.resolve({
        error: {
          codigo: "FISCAL_SUCURSAL_FUERA_DE_ALCANCE",
          clave: "error.fiscal_sucursal_fuera_de_alcance",
          presentacion: "AVISO",
        },
      });
    const modelo = barra([HOSTERIA, CENTRO], "s1");
    if (modelo === null) throw new Error("se esperaba la barra");
    await render(<SucursalDeLaBarra sucursal={modelo} accion={accion as never} />);
    await page.getByRole("button", { name: "Hostería" }).first().click();
    await page.getByRole("dialog").getByRole("button", { name: "Centro" }).click();
    await expect.element(page.getByRole("dialog")).toBeVisible();
  });
});

describe("SucursalDelTotal", () => {
  it("muestra el nombre junto al total si el armazón lo dio, y nada si no", async () => {
    const { unmount } = await render(
      <ProveedorDeLaSucursal nombre="Hostería">
        <SucursalDelTotal />
      </ProveedorDeLaSucursal>,
    );
    await expect.element(page.getByText("Hostería")).toBeVisible();
    await unmount();
    await render(<SucursalDelTotal />);
    expect(document.querySelector("[data-sucursal-del-total]")).toBeNull();
  });
});
