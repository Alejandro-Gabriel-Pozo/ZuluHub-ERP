import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";

/**
 * «MEDIOS DE PAGO» y «CUENTAS DE COBRO» de punta a punta en la app REAL con un navegador real: el gerente entra por el menú de Cuenta, desactiva con doble clic (queda UN solo registro de auditoría),
 * ve la tarjeta «Desactivado» con «Reactivar» y la vuelve a activar. Lo que no ven las pruebas de componentes ni las de servidor: las listas en el servidor, las acciones de servidor ligadas a cada
 * fila y que ningún componente rompa en el navegador (React #441). `caja` está «en desarrollo»: SOLO en el proceso de esta prueba se lee como «disponible».
 */
const base = inject("baseDePruebas");

describe.skipIf(base === null)("recorrido de las listas de configuración de caja", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;

  const ir = async (ruta: string) => {
    const respuesta = await pagina.goto(`${mundo.url}${ruta}`);
    await pagina.waitForLoadState("networkidle");
    return respuesta;
  };
  const consulta = async <T extends Record<string, unknown>>(texto: string, p: unknown[] = []) =>
    (await mundo.mundo.dueno.query<T>(texto, p)).rows;
  const auditorias = async (id: string, accion: string) =>
    Number(
      (
        await consulta<{ n: string }>(
          "select count(*) as n from auditoria_empresa where empresa_id = $1 and entidad_id = $2 and accion = $3",
          [mundo.empresa, id, accion],
        )
      )[0]?.n,
    );
  const entrarPorElMenu = async (nombre: string, ruta: string) => {
    await ir("/cuenta");
    await pagina.getByRole("link", { name: nombre }).first().click();
    await pagina.waitForURL(`**${ruta}`);
    await pagina.waitForLoadState("networkidle");
  };

  /** Desactiva con doble clic y reactiva la tarjeta de `titulo`; `activo` dice lo que quedó en la base. */
  const desactivarYReactivar = async (
    titulo: string,
    id: string,
    activo: () => Promise<boolean | undefined>,
    acciones: Readonly<{ desactivar: string; reactivar: string }>,
  ) => {
    const tarjeta = pagina.getByRole("listitem").filter({ hasText: titulo });
    await tarjeta.getByRole("button", { name: "Desactivar" }).dblclick();
    await tarjeta.getByText("Desactivado").waitFor({ timeout: 30_000 });
    expect(await activo()).toBe(false);
    expect(await auditorias(id, acciones.desactivar)).toBe(1);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);

    await tarjeta.getByRole("button", { name: "Reactivar" }).dblclick();
    await tarjeta.getByRole("button", { name: "Desactivar" }).waitFor({ timeout: 30_000 });
    expect(await activo()).toBe(true);
    expect(await auditorias(id, acciones.reactivar)).toBe(1);
    expect(vigilante.tomar()).toEqual([]);
  };

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulosAdicionales: ["caja"],
      activarModulosEnDesarrollo: true,
    });
    const ejecutable = process.env["PEDERNAL_NAVEGADOR"];
    navegador = await chromium.launch({
      ...(ejecutable === undefined || ejecutable === "" ? {} : { executablePath: ejecutable }),
      args: ["--no-proxy-server"],
    });
    contexto = await navegador.newContext({ ignoreHTTPSErrors: true });
    await contexto.addCookies([...mundo.cookies]);
    pagina = await contexto.newPage();
    vigilante = await vigilar(pagina, HOST_DEL_RECORRIDO);
  });
  afterAll(async () => {
    await navegador?.close();
    await mundo?.cerrar();
  });

  it("medios de pago: del menú a la lista, desactivar y reactivar", async () => {
    const id =
      (
        await consulta<{ id: string }>(
          "insert into medio_de_pago (empresa_id, tipo, nombre) values ($1, 'QR', 'QR del salón') returning id",
          [mundo.empresa],
        )
      )[0]?.id ?? "";
    await entrarPorElMenu("Medios de pago", "/caja/medios-de-pago");
    await desactivarYReactivar(
      "QR del salón",
      id,
      async () =>
        (
          await consulta<{ activo: boolean }>("select activo from medio_de_pago where id = $1", [
            id,
          ])
        )[0]?.activo,
      { desactivar: "MEDIO_DE_PAGO_DESACTIVADO", reactivar: "MEDIO_DE_PAGO_REACTIVADO" },
    );
  });

  it("cuentas de cobro: del menú a la lista, agregar, desactivar y reactivar", async () => {
    // La sucursal se crea por pantalla, como lo haría el gerente: es la que ofrece el alta de la cuenta.
    await ir("/cuenta/sucursales/nueva");
    await pagina.getByLabel("Nombre").fill("Centro");
    await pagina.getByRole("button", { name: "Guardar" }).click();
    await pagina.waitForURL(/\/cuenta\/sucursales$/, { timeout: 30_000 });
    await entrarPorElMenu("Cuentas de cobro", "/caja/cuentas-de-cobro");
    await pagina.getByRole("link", { name: "Agregar cuenta" }).click();
    await pagina.getByLabel("Nombre").fill("Posnet Centro");
    await pagina.getByLabel("Sucursal").selectOption({ label: "Centro" });
    await pagina.getByRole("button", { name: "Guardar" }).click();
    await pagina.waitForURL(/\/caja\/cuentas-de-cobro$/, { timeout: 30_000 });
    const id =
      (
        await consulta<{ id: string }>(
          "select id from cuenta_de_cobro where empresa_id = $1 and nombre = 'Posnet Centro'",
          [mundo.empresa],
        )
      )[0]?.id ?? "";
    await desactivarYReactivar(
      "Posnet Centro",
      id,
      async () =>
        (
          await consulta<{ activa: boolean }>("select activa from cuenta_de_cobro where id = $1", [
            id,
          ])
        )[0]?.activa,
      { desactivar: "CUENTA_DE_COBRO_DESACTIVADA", reactivar: "CUENTA_DE_COBRO_REACTIVADA" },
    );
  });
});
