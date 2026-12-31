import type { Page } from "playwright";

/** Lo que la empresa necesita para facturar, cargado por sus pantallas. */
export async function prepararLaFacturacion(pagina: Page, url: string): Promise<void> {
  const domicilio = async () => {
    await pagina.getByLabel("Calle").fill("Avenida Siempre Viva");
    await pagina.getByLabel("Número", { exact: true }).fill("742");
    await pagina.getByLabel("Localidad").fill("Rosario");
    await pagina.getByLabel("Provincia").selectOption({ label: "Santa Fe" });
    await pagina.getByLabel("Código postal").fill("2000");
  };
  await pagina.goto(`${url}/configuracion-fiscal/datos-fiscales`);
  await pagina.waitForLoadState("networkidle");
  await pagina.getByLabel("Razón social").fill("Hostería Zulú SA");
  await pagina
    .getByLabel("Condición frente al IVA")
    .selectOption({ label: "IVA Responsable Inscripto" });
  await domicilio();
  await pagina.getByLabel("Ingresos Brutos").selectOption({ label: "Número de inscripción" });
  await pagina.getByLabel("Número de inscripción").fill("901-123456-7");
  await pagina.getByLabel("Inicio de actividades").fill("2020-01-01");
  await pagina.getByRole("button", { name: "Confirmar" }).click();
  await pagina.waitForURL(/\/configuracion-fiscal$/);
  await pagina.goto(`${url}/configuracion-fiscal/puntos-de-venta/nuevo`);
  await pagina.waitForLoadState("networkidle");
  await pagina.getByLabel("Número de punto de venta").fill("1");
  await domicilio();
  await pagina.getByRole("button", { name: "Guardar" }).click();
  await pagina.waitForURL(/\/configuracion-fiscal\/puntos-de-venta$/);
  await pagina.getByRole("link", { name: /^00001/ }).click();
  await pagina.getByRole("button", { name: "Activar" }).click();
  await pagina.getByRole("button", { name: "Desactivar" }).waitFor();
}
