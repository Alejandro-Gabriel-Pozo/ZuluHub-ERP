import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { tocar, violacionesDeAccesibilidad } from "../../web/ui/pruebas/ayudas";
import { TEXTO_NEUTRO_DE_INGRESO } from "../logica/ingreso";
import { AltaDelSegundoFactor } from "./alta-segundo-factor.cliente";

/**
 * El alta del segundo factor (pantalla 4c) en Chromium: un solo pedido aunque se toque dos veces, errores que dejan reintentar, confirmación bloqueada hasta
 * guardar los códigos y nada del secreto en el almacenamiento del navegador. El servidor va simulado.
 * El doble clic es el del navegador (dos eventos): la pantalla frena el segundo con un estado que se ve recién al redibujar, así que no cubre dos `click()` por código en la misma tarea.
 * NO ve: el ingreso correcto ni los destinos que sacan de la pantalla (`window.location.assign` no se puede simular en el navegador: se llevaría la prueba).
 */

const SECRETO = "JBSWY3DPEHPK3PXP";
const CODIGOS = Array.from({ length: 10 }, (_, i) => `abcd${String(i)}-wxyz${String(i)}`);
const QR =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10" shape-rendering="crispEdges" role="img" aria-label="Código QR"><rect width="10" height="10" fill="#ffffff"/><path d="M0 0h1v1h-1z" fill="#000000"/></svg>';
const ALTA = { qrSvg: QR, secreto: SECRETO, codigosDeRecuperacion: CODIGOS };
const NOMBRE_DEL_QR = "Código QR para la aplicación autenticadora";

const pedir = vi.fn<typeof fetch>();
const respuesta = (cuerpo: unknown, estado = 200) =>
  new Response(JSON.stringify(cuerpo), { status: estado });

beforeEach(() => {
  pedir.mockReset();
  vi.stubGlobal("fetch", pedir);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const configurar = () =>
  page.getByRole("button", { name: /Configurar el segundo factor|Preparando…/ });
const confirmar = () => page.getByRole("button", { name: /Confirmar y entrar|Verificando…/ });
const casilla = () => page.getByRole("checkbox", { name: "Guardé los códigos de recuperación" });
const campo = () => page.getByLabelText("Código de la aplicación");

async function llegarAlCodigo() {
  pedir.mockResolvedValueOnce(respuesta(ALTA));
  await render(<AltaDelSegundoFactor />);
  tocar(configurar());
  await expect.element(page.getByText("1. Escaneá el código")).toBeVisible();
}

/** Una respuesta que la prueba suelta cuando quiere: sostiene un pedido en vuelo. */
function puerta() {
  let soltar: (r: Response) => void = () => undefined;
  const espera = new Promise<Response>((resolver) => {
    soltar = resolver;
  });
  return { espera, soltar };
}

describe("AltaDelSegundoFactor: pedir el alta", () => {
  it("doble clic: un solo pedido", async () => {
    const envio = puerta();
    pedir.mockReturnValueOnce(envio.espera);
    await render(<AltaDelSegundoFactor />);
    await configurar().dblClick();
    await expect.element(page.getByRole("button", { name: "Preparando…" })).toBeVisible();
    envio.soltar(respuesta(ALTA));
    await expect.element(page.getByText("1. Escaneá el código")).toBeVisible();
    expect(pedir).toHaveBeenCalledTimes(1);
    expect(pedir.mock.calls[0]?.[0]).toBe("/api/auth/two-factor/enable");
  });

  it.each([
    ["se corta la red", () => Promise.reject(new TypeError("Failed to fetch"))],
    ["el servidor falla", () => Promise.resolve(respuesta({ codigo: "interno" }, 500))],
    [
      "la respuesta no tiene la forma",
      () => Promise.resolve(respuesta({ ...ALTA, secreto: "no" })),
    ],
  ])("si %s, muestra el texto neutro y deja reintentar", async (_caso, falla) => {
    pedir.mockImplementationOnce(falla).mockResolvedValueOnce(respuesta(ALTA));
    await render(<AltaDelSegundoFactor />);
    tocar(configurar());
    await expect.element(page.getByText(TEXTO_NEUTRO_DE_INGRESO)).toBeVisible();
    await expect.element(page.getByText("1. Escaneá el código")).not.toBeInTheDocument();
    tocar(configurar());
    await expect.element(page.getByText("1. Escaneá el código")).toBeVisible();
    expect(pedir).toHaveBeenCalledTimes(2);
  });

  it("muestra el QR, la clave en grupos y los diez códigos, sin guardar nada en el navegador", async () => {
    await llegarAlCodigo();
    await expect.element(page.getByRole("img", { name: NOMBRE_DEL_QR })).toBeVisible();
    await expect.element(page.getByText("JBSW Y3DP EHPK 3PXP")).toBeVisible();
    for (const codigo of CODIGOS) await expect.element(page.getByText(codigo)).toBeVisible();
    const guardado = JSON.stringify([{ ...localStorage }, { ...sessionStorage }]);
    expect(guardado.includes(SECRETO)).toBe(false);
    expect(guardado.includes(CODIGOS[0] ?? "")).toBe(false);
  });

  it("con un dibujo que no tiene la forma esperada no dibuja nada y deja la clave a mano", async () => {
    pedir.mockResolvedValueOnce(respuesta({ ...ALTA, qrSvg: "<svg><script/></svg>" }));
    await render(<AltaDelSegundoFactor />);
    tocar(configurar());
    await expect.element(page.getByText("JBSW Y3DP EHPK 3PXP")).toBeVisible();
    await expect.element(page.getByRole("img", { name: NOMBRE_DEL_QR })).not.toBeInTheDocument();
  });
});

describe("AltaDelSegundoFactor: confirmar con un código", () => {
  it("no deja confirmar hasta guardar los códigos y escribir seis números", async () => {
    await llegarAlCodigo();
    await campo().fill("123456");
    await expect.element(confirmar()).toBeDisabled();
    await expect
      .element(page.getByText("Primero confirmá que guardaste los códigos de recuperación."))
      .toBeVisible();
    tocar(confirmar());
    await casilla().click();
    await campo().fill("12345");
    await expect.element(confirmar()).toBeDisabled();
    tocar(confirmar());
    expect(pedir).toHaveBeenCalledTimes(1);
  });

  it("doble clic: verifica una sola vez; un código rechazado deja reintentar", async () => {
    const envio = puerta();
    await llegarAlCodigo();
    pedir.mockReturnValueOnce(envio.espera);
    await casilla().click();
    await campo().fill("123456");
    await expect.element(confirmar()).toBeEnabled();
    await confirmar().dblClick();
    await expect.element(page.getByRole("button", { name: "Verificando…" })).toBeVisible();
    expect(pedir).toHaveBeenCalledTimes(2);
    expect(pedir.mock.calls[1]?.[0]).toBe("/api/auth/two-factor/verify-totp");
    expect(pedir.mock.calls[1]?.[1]?.body).toBe(JSON.stringify({ code: "123456" }));
    envio.soltar(respuesta({ codigo: "codigo_invalido" }, 401));
    await expect.element(page.getByText(TEXTO_NEUTRO_DE_INGRESO)).toBeVisible();
    await expect.element(confirmar()).toBeEnabled();
  });

  it("si se corta la red al verificar, avisa y deja reintentar", async () => {
    await llegarAlCodigo();
    pedir.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await casilla().click();
    await campo().fill("123456");
    tocar(confirmar());
    await expect.element(page.getByText(TEXTO_NEUTRO_DE_INGRESO)).toBeVisible();
    await expect.element(confirmar()).toBeEnabled();
  });
});

describe("AltaDelSegundoFactor: accesibilidad", () => {
  it("las dos vistas no tienen violaciones", async () => {
    pedir.mockResolvedValueOnce(respuesta(ALTA));
    await render(<AltaDelSegundoFactor />);
    expect(await violacionesDeAccesibilidad()).toEqual([]);
    tocar(configurar());
    await expect.element(page.getByText("1. Escaneá el código")).toBeVisible();
    expect(await violacionesDeAccesibilidad()).toEqual([]);
  });
});
