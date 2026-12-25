import { chromium, type Browser, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { productoDeBase } from "../integracion/catalogo-apoyo";
import { abrirElMenuLateral } from "./apoyo/menu";
import { armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";

/**
 * «VOLVER» de punta a punta en la app REAL construida (DEC-PAN-132): se entra por el menú, se baja a una pantalla y la flecha junto al título sube de a un paso. También al CARGAR la dirección
 * directamente (la app reescribe las rutas por subdominio: el destino tiene que salir de la dirección que ve la persona).
 */
const base = inject("baseDePruebas");

describe.skipIf(base === null)("recorrido de «Volver»", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let pagina: Page;
  let productoId: string;

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulosAdicionales: ["caja", "catalogo", "compras"],
      activarModulosEnDesarrollo: true,
    });
    productoId = await productoDeBase(mundo.mundo.dueno, mundo.empresa, {
      nombre: "Milanesa a la napolitana",
      clase: "VENDIBLE",
    });
    const ejecutable = process.env["PEDERNAL_NAVEGADOR"];
    navegador = await chromium.launch({
      ...(ejecutable === undefined || ejecutable === "" ? {} : { executablePath: ejecutable }),
      args: ["--no-proxy-server"],
    });
    const contexto = await navegador.newContext({ ignoreHTTPSErrors: true });
    await contexto.addCookies([...mundo.cookies]);
    pagina = await contexto.newPage();
  });
  afterAll(async () => {
    await navegador?.close();
    await mundo?.cerrar();
  });

  const porElMenu = async (href: string) => {
    await abrirElMenuLateral(pagina);
    const entrada = pagina
      .getByRole("navigation", { name: "Navegación principal" })
      .locator(`a[href="${href}"]`);
    await entrada.waitFor({ state: "attached" });
    await entrada.dispatchEvent("click");
    await pagina.waitForURL(`${mundo.url}${href}`);
  };
  const volver = () => pagina.getByRole("link", { name: "Volver", exact: true });
  const volverA = async (ruta: string) => {
    await volver().click();
    await pagina.waitForURL(`${mundo.url}${ruta}`);
  };

  it("caja: de «Cuenta» a «Cajas» y «Volver» regresa a Cuenta", async () => {
    await pagina.goto(`${mundo.url}/cuenta`);
    await pagina.getByRole("link", { name: "Cajas", exact: true }).click();
    await pagina.waitForURL(`${mundo.url}/caja/cajas`);
    await volverA("/cuenta");
    expect(await volver().count()).toBe(0);
  });

  it("catálogo: menú → lista → ficha → precios, y «Volver» sube de a un paso", async () => {
    await porElMenu("/catalogo/productos");
    expect(await volver().count()).toBe(0);
    await pagina.getByRole("link", { name: "Milanesa a la napolitana" }).click();
    await pagina.waitForURL(`${mundo.url}/catalogo/productos/${productoId}`);
    await pagina.getByRole("link", { name: "Precios", exact: true }).click();
    await pagina.waitForURL(`${mundo.url}/catalogo/productos/${productoId}/precios`);
    await volverA(`/catalogo/productos/${productoId}`);
    await volverA("/catalogo/productos");
  });

  it("catálogo: en «Nueva sección» queda una sola flecha, la del título, y vuelve a la lista", async () => {
    await porElMenu("/catalogo/secciones");
    await pagina.getByRole("link", { name: "Nueva sección", exact: true }).click();
    await pagina.waitForURL(`${mundo.url}/catalogo/secciones/nueva`);
    await volver().waitFor();
    expect(await pagina.getByRole("link", { name: /Volver/ }).count()).toBe(1);
    await volverA("/catalogo/secciones");
  });

  // Las 34 pantallas del dictamen de Diseño (24/12/2026): cada una con UNA sola forma de volver llamada «Volver», la del título. Un id cualquiera alcanza: la flecha sale de la dirección.
  const ID = "0b0b0b0b-1111-4222-8333-444444444444";
  const CON_FLECHA = [
    "/compras/[id]/cambiar-comprobante",
    "/compras/[id]/cargar-factura",
    "/compras/[id]/corregir/1",
    "/compras/[id]/pago",
    "/compras/devoluciones/nueva",
    "/compras/facturas/[id]/conciliar",
    "/compras/facturas/[id]/notas",
    "/compras/facturas/[id]/notas/nueva",
    "/compras/facturas/[id]/reemplazar",
    "/compras/facturas/nueva",
    "/compras/gastos/[id]/ajustar",
    "/compras/gastos/nuevo",
    "/compras/nueva",
    "/compras/ordenes/nueva",
    "/compras/proveedores/[id]/pedir-pago",
    "/compras/recepciones/recibir",
    "/cuenta/contacto-de-la-sucursal",
    "/cuenta/roles",
    "/cuenta/roles/[id]",
    "/cuenta/roles/nuevo",
    "/cuenta/sucursales",
    "/cuenta/sucursales/nueva",
    "/cuenta/usuarios",
    "/cuenta/usuarios/[id]",
    "/cuenta/usuarios/invitaciones/[id]",
    "/cuenta/usuarios/invitar",
    "/facturacion/comprobantes/[id]",
    "/facturacion/comprobantes/[id]/imprimir",
    "/facturacion/comprobantes/pendientes",
    "/facturacion/comprobantes/por-cliente?cliente=[id]",
    "/configuracion-fiscal",
    "/caja/cuenta-corriente/[id]/compensar",
    "/caja/cuenta-corriente/[id]/saldo-a-favor",
    "/caja/cuenta-corriente/[id]/anular-cobranza/[id]",
  ];
  const SIN_FLECHA = [
    "/facturacion/comprobantes/emitir",
    "/facturacion/comprobantes/emitir/venta/[id]",
    "/compras/diferencias/[id]",
  ];
  // La tanda 4: salón, stock, ventas cargadas, presupuestos y reservas.
  const CON_FLECHA_TANDA_4 = [
    "/stock/depositos/nuevo",
    "/stock/depositos/[id]/editar",
    "/stock/lotes/corregir",
    "/stock/lotes/reasignar",
    "/stock/movimientos/entrada",
    "/stock/movimientos/salida",
    "/stock/movimientos/transferir",
    "/stock/movimientos/ajustar",
    "/stock/movimientos/[id]/anular",
    "/ventas-cargadas/[id]",
    "/ventas-cargadas/[id]/anular",
    "/ventas-cargadas/conceptos",
    "/ventas-cargadas/importar",
    "/ventas-cargadas/puntos-de-venta",
    "/presupuestos/[id]",
    "/reservas/reserva",
    "/salon/plano",
  ];
  // Con formulario largo: sin flecha hasta que avisen de los datos sin guardar.
  const ESPERAN = [
    "/presupuestos/nuevo",
    "/presupuestos/[id]/editar",
    "/presupuestos/[id]/reemplazar",
    "/presupuestos/plantilla",
    "/ventas-cargadas/cargar",
    "/ventas-cargadas/[id]/corregir",
    "/stock/carga-inicial",
    "/stock/conteo/revisar",
  ];
  const abrir = async (ruta: string) => {
    await pagina.goto(`${mundo.url}${ruta.replaceAll("[id]", ID)}`);
    await pagina.waitForLoadState("networkidle");
  };

  it("cada pantalla de la tanda tiene una sola forma de «Volver», la del título", async () => {
    expect(CON_FLECHA).toHaveLength(34);
    const mal: string[] = [];
    for (const ruta of CON_FLECHA) {
      await abrir(ruta);
      const flechas = await pagina.locator("a[data-volver]").count();
      const llamadas = await pagina.getByRole("link", { name: "Volver", exact: true }).count();
      if (flechas !== 1 || llamadas !== 1) mal.push(`${ruta}: ${flechas} / ${llamadas}`);
    }
    expect(mal).toEqual([]);
  }, 240_000);

  it("cada pantalla de la tanda 4 tiene una sola flecha, y las que esperan el aviso ninguna", async () => {
    expect(CON_FLECHA_TANDA_4).toHaveLength(17);
    const mal: string[] = [];
    for (const ruta of CON_FLECHA_TANDA_4) {
      await abrir(ruta);
      const flechas = await pagina.locator("a[data-volver]").count();
      const llamadas = await pagina.getByRole("link", { name: "Volver", exact: true }).count();
      if (flechas !== 1 || llamadas !== 1) mal.push(`${ruta}: ${flechas} / ${llamadas}`);
    }
    for (const ruta of ESPERAN) {
      await abrir(ruta);
      const flechas = await pagina.locator("a[data-volver]").count();
      if (flechas !== 0) mal.push(`${ruta}: ${flechas} (espera el aviso)`);
    }
    expect(mal).toEqual([]);
  }, 240_000);

  it("Emitir (sus dos rutas) y una diferencia de compra no llevan la flecha", async () => {
    for (const ruta of SIN_FLECHA) {
      await abrir(ruta);
      expect(await pagina.locator("a[data-volver]").count(), ruta).toBe(0);
    }
  }, 120_000);

  it("al cargar la dirección directamente, la flecha ya viene con el destino correcto", async () => {
    const respuesta = await pagina.goto(`${mundo.url}/catalogo/productos/${productoId}/precios`);
    expect(await respuesta?.text()).toContain(`href="/catalogo/productos/${productoId}"`);
    expect(await volver().getAttribute("href")).toBe(`/catalogo/productos/${productoId}`);
  });
});
