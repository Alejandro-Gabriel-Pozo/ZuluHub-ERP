import type { Page } from "playwright";

/**
 * Abre el servicio de la sucursal por el camino real (la franja «Abrir servicio» del salón), porque sin servicio abierto el salón no toma pedidos (SAL-SRV, D4). Lo usan los recorridos que
 * abren mesas. Termina cuando la franja muestra «Cerrar servicio»; un doble llamado no rompe (si ya está abierto no hay nada que abrir).
 */
export async function abrirElServicioDelSalon(pagina: Page, url: string): Promise<void> {
  await pagina.goto(`${url}/salon`);
  await pagina.waitForLoadState("networkidle");
  const abrir = pagina.getByRole("button", { name: "Abrir servicio" });
  if (await abrir.isVisible()) await abrir.click();
  await pagina.getByRole("button", { name: "Cerrar servicio" }).waitFor();
}
