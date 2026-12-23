import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import { violacionesDeAccesibilidad } from "../../pruebas/ayudas";
import { ArmazonDeOperacion } from "./ArmazonDeOperacion";
import { PantallaDeCuenta } from "./PantallaDeCuenta";

/**
 * El renglón «Configuración fiscal» de Cuenta (respuesta del dueño, 2026-10-29): solo existe si el servidor se lo pasa (la persona
 * tiene el permiso de esa pantalla); es un enlace a la lista, accesible y de 48 px o más. Previene: ofrecer la entrada a quien no
 * puede usarla, y un renglón que no se pueda tocar en el celular.
 */
const accionVacia = () => Promise.resolve({ error: null });

const cuenta = (conRenglon: boolean, conContacto = false, conUsuarios = false) => (
  <ArmazonDeOperacion
    titulo="Cuenta"
    actual="cuenta"
    marca="Hotel del Lago"
    empresa="Café del Puerto"
  >
    <PantallaDeCuenta
      empresa={{
        empresaId: "e-1",
        nombre: "Café del Puerto",
        rol: "GERENTE",
        estadoEfectivo: "OPERA",
      }}
      {...(conRenglon
        ? { configuracionFiscal: { texto: "Configuración fiscal", href: "/configuracion-fiscal" } }
        : {})}
      {...(conContacto
        ? {
            contactoDeLaSucursal: {
              texto: "Contacto de la sucursal",
              href: "/cuenta/contacto-de-la-sucursal",
            },
          }
        : {})}
      {...(conUsuarios ? { usuarios: { texto: "Usuarios", href: "/cuenta/usuarios" } } : {})}
      accionDeCerrarSesion={accionVacia}
    />
  </ArmazonDeOperacion>
);

describe("Cuenta y Configuración fiscal", () => {
  it("con el permiso: un enlace a la lista, sin violaciones de accesibilidad y de 48 px o más", async () => {
    await render(cuenta(true));
    expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
    const enlace = page.getByRole("link", { name: "Configuración fiscal" });
    await expect.element(enlace).toBeVisible();
    await expect.element(enlace).toHaveAttribute("href", "/configuracion-fiscal");
    expect(enlace.element().getBoundingClientRect().height).toBeGreaterThanOrEqual(48);
  });

  it("sin el permiso: no hay renglón", async () => {
    await render(cuenta(false));
    expect(page.getByRole("link", { name: "Configuración fiscal" }).elements()).toHaveLength(0);
    await expect.element(page.getByRole("button", { name: "Cerrar sesión" })).toBeVisible();
  });
});

/**
 * El renglón «Contacto de la sucursal» (D-113): igual que el de Configuración fiscal, solo existe si el servidor se lo pasa (la persona
 * puede editar sucursales). Previene: ofrecer la entrada a quien no puede usarla y un renglón que no se pueda tocar en el celular.
 */
describe("Cuenta y Contacto de la sucursal", () => {
  it("con el permiso: un enlace a la pantalla, sin violaciones de accesibilidad y de 48 px o más", async () => {
    await render(cuenta(false, true));
    expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
    const enlace = page.getByRole("link", { name: "Contacto de la sucursal" });
    await expect.element(enlace).toBeVisible();
    await expect.element(enlace).toHaveAttribute("href", "/cuenta/contacto-de-la-sucursal");
    expect(enlace.element().getBoundingClientRect().height).toBeGreaterThanOrEqual(48);
  });

  it("sin el permiso: no hay renglón", async () => {
    await render(cuenta(true, false));
    expect(page.getByRole("link", { name: "Contacto de la sucursal" }).elements()).toHaveLength(0);
    await expect.element(page.getByRole("link", { name: "Configuración fiscal" })).toBeVisible();
  });

  it("con los dos permisos, los dos renglones; cada uno con su enlace", async () => {
    await render(cuenta(true, true));
    await expect
      .element(page.getByRole("link", { name: "Configuración fiscal" }))
      .toHaveAttribute("href", "/configuracion-fiscal");
    await expect
      .element(page.getByRole("link", { name: "Contacto de la sucursal" }))
      .toHaveAttribute("href", "/cuenta/contacto-de-la-sucursal");
  });
});

/**
 * El renglón «Usuarios» (tramo U1): igual que los otros, solo existe si el servidor se lo pasa (la persona puede ver a los usuarios: gerente y administrador).
 * Previene: ofrecer la entrada a quien el servidor va a rechazar y un renglón que no se pueda tocar en el celular.
 */
describe("Cuenta y Usuarios", () => {
  it("con el permiso: un enlace a la lista, sin violaciones de accesibilidad y de 48 px o más", async () => {
    await render(cuenta(false, false, true));
    expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
    const enlace = page.getByRole("link", { name: "Usuarios" });
    await expect.element(enlace).toBeVisible();
    await expect.element(enlace).toHaveAttribute("href", "/cuenta/usuarios");
    expect(enlace.element().getBoundingClientRect().height).toBeGreaterThanOrEqual(48);
  });

  it("sin el permiso (un empleado): no hay renglón", async () => {
    await render(cuenta(true, true, false));
    expect(page.getByRole("link", { name: "Usuarios" }).elements()).toHaveLength(0);
    await expect.element(page.getByRole("button", { name: "Cerrar sesión" })).toBeVisible();
  });
});

/**
 * Los renglones de la configuración de caja (PR-CAJ-2, F-05): «Cajas», «Medios de pago» y «Cuentas de cobro», cada uno solo si el servidor se lo pasa (la persona tiene su permiso), en el
 * orden de las pestañas. Previene: una fila de menú declarada que ninguna pantalla dibuja (la de «Medios de pago» existía y no se veía) y ofrecer la entrada a quien el servidor va a rechazar.
 */
const CAJA_COMPLETA = [
  { texto: "Cajas", href: "/caja/cajas" },
  { texto: "Medios de pago", href: "/caja/medios-de-pago" },
  { texto: "Cuentas de cobro", href: "/caja/cuentas-de-cobro" },
] as const;

const cuentaConCaja = (renglones: readonly { texto: string; href: string }[]) => (
  <ArmazonDeOperacion
    titulo="Cuenta"
    actual="cuenta"
    marca="Hotel del Lago"
    empresa="Café del Puerto"
  >
    <PantallaDeCuenta
      empresa={{
        empresaId: "e-1",
        nombre: "Café del Puerto",
        rol: "GERENTE",
        estadoEfectivo: "OPERA",
      }}
      configuracionDeCaja={renglones}
      accionDeCerrarSesion={accionVacia}
    />
  </ArmazonDeOperacion>
);

describe("Cuenta y la configuración de caja", () => {
  it("con los tres permisos: tres enlaces, en el orden de las pestañas, accesibles y de 48 px o más", async () => {
    await render(cuentaConCaja(CAJA_COMPLETA));
    expect(await violacionesDeAccesibilidad(document.body, { pagina: true })).toEqual([]);
    for (const { texto, href } of CAJA_COMPLETA) {
      const enlace = page.getByRole("link", { name: texto, exact: true });
      await expect.element(enlace).toBeVisible();
      await expect.element(enlace).toHaveAttribute("href", href);
      expect(enlace.element().getBoundingClientRect().height).toBeGreaterThanOrEqual(48);
    }
    const hrefs = page
      .getByRole("link")
      .elements()
      .map((a) => a.getAttribute("href"));
    expect(hrefs.filter((h) => h?.startsWith("/caja/"))).toEqual(CAJA_COMPLETA.map((e) => e.href));
  });

  it("solo con el permiso de una: solo ese enlace; sin ninguno (un empleado): ninguno", async () => {
    await render(cuentaConCaja([CAJA_COMPLETA[1]]));
    await expect.element(page.getByRole("link", { name: "Medios de pago" })).toBeVisible();
    expect(page.getByRole("link", { name: "Cajas", exact: true }).elements()).toHaveLength(0);
    expect(page.getByRole("link", { name: "Cuentas de cobro" }).elements()).toHaveLength(0);
  });

  it("sin renglones de caja: ninguno de los tres", async () => {
    await render(cuentaConCaja([]));
    for (const { texto } of CAJA_COMPLETA) {
      expect(page.getByRole("link", { name: texto, exact: true }).elements()).toHaveLength(0);
    }
    await expect.element(page.getByRole("button", { name: "Cerrar sesión" })).toBeVisible();
  });
});

describe.each([390, 1280])("Cuenta: lista de accesos (%i px)", (ancho) => {
  it("cada acceso ocupa su renglón entero, con 48 px o más y poco aire entre uno y otro", async () => {
    await page.viewport(ancho, 900);
    await render(cuenta(true, true, true));
    const cajas = ["Configuración fiscal", "Contacto de la sucursal", "Usuarios"].map((name) =>
      page.getByRole("link", { name }).element().getBoundingClientRect(),
    );
    const contenedor = page
      .getByRole("button", { name: "Cerrar sesión" })
      .element()
      .getBoundingClientRect();
    for (const caja of cajas) {
      expect(caja.height).toBeGreaterThanOrEqual(48);
      expect(Math.abs(caja.width - contenedor.width)).toBeLessThan(2);
    }
    const [primero, segundo] = cajas as [DOMRect, DOMRect];
    expect(segundo.top - primero.bottom).toBeLessThanOrEqual(12);
    await page.viewport(390, 844);
  });
});
