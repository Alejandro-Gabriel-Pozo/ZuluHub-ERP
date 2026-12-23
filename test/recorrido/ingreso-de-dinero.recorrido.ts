import { randomUUID } from "node:crypto";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { crearCasosDeUsoDeCaja } from "../../src/modulos/caja/publico";
import { empresaId, personaId, sucursalId } from "../../src/primitivas/identificadores/marca";
import { comoEmpresa, crearEntornoDePrueba } from "../integracion/entorno";
import { ahoraDeLaCorrida } from "../integracion/reloj-de-la-corrida";
import { REGLAS_DE_PRUEBA, valorDe } from "../integracion/ventas-apoyo";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";
import { abrirElMenuLateral } from "./apoyo/menu";

/**
 * «Ingreso de dinero» de punta a punta en la app REAL construida y DESDE EL MENÚ: sin caja abierta el aviso; con la caja abierta, sin decir quién pagó pide confirmar y no escribe; con nombre, el doble
 * toque registra UN solo ingreso (su cobro y su auditoría) y el esperado sube; anularlo deja un registro espejo y el esperado vuelve al fondo. La caja se abre por el camino real.
 */
const base = inject("baseDePruebas");

describe.skipIf(base === null)(
  "recorrido de ingreso de dinero: del menú al ingreso anulado",
  () => {
    let mundo: MundoDelRecorrido;
    let navegador: Browser;
    let contexto: BrowserContext;
    let pagina: Page;
    let vigilante: Vigilante;
    let sucursal = "";
    let persona = "";
    let cajaId = "";
    let abrirLaCaja: () => Promise<void> = () => Promise.resolve();

    const consulta = async <T extends Record<string, unknown>>(texto: string, p: unknown[] = []) =>
      (await mundo.mundo.dueno.query<T>(texto, p)).rows;
    const contar = async (tabla: string, extra = "") =>
      Number(
        (
          await consulta<{ n: string }>(
            `select count(*)::text as n from ${tabla} where empresa_id = $1 ${extra}`,
            [mundo.empresa],
          )
        )[0]?.n,
      );
    const menu = () => pagina.getByRole("navigation", { name: "Navegación principal" });
    const sinViolacionesDeAxe = async () =>
      expect(await violacionesGravesDeAxe(pagina)).toEqual([]);

    beforeAll(async () => {
      if (base === null) return;
      mundo = await armarMundoDelRecorrido(base, {
        modulosAdicionales: ["caja"],
        activarModulosEnDesarrollo: true,
      });
      sucursal = (
        await consulta<{ id: string }>("select id from sucursal where empresa_id = $1 limit 1", [
          mundo.empresa,
        ])
      )[0]?.id as string;
      persona = (
        await consulta<{ persona_id: string }>(
          "select persona_id from membresia where empresa_id = $1 limit 1",
          [mundo.empresa],
        )
      )[0]?.persona_id as string;
      cajaId = (
        await consulta<{ id: string }>(
          "insert into caja (empresa_id, sucursal_id, nombre) values ($1, $2, 'Caja 1') returning id",
          [mundo.empresa, sucursal],
        )
      )[0]?.id as string;
      await mundo.mundo.dueno.query(
        "insert into medio_de_pago (empresa_id, tipo) values ($1, 'EFECTIVO') on conflict do nothing",
        [mundo.empresa],
      );
      // La caja se abre por el camino real (abrirla es otra pantalla): fondo de $ 1.000, así el esperado en efectivo se ve bajar.
      abrirLaCaja = async () => {
        const entorno = crearEntornoDePrueba(mundo.mundo.propia.base, 4);
        try {
          const caja = crearCasosDeUsoDeCaja({ transacciones: entorno, reglas: REGLAS_DE_PRUEBA });
          valorDe(
            await caja.abrirSesion(
              {
                ...comoEmpresa(empresaId(mundo.empresa), personaId(persona), mundo.mundo.marcaA),
                ahora: ahoraDeLaCorrida(),
              },
              {
                claveDeIdempotencia: `clave-${randomUUID()}`,
                sucursalId: sucursalId(sucursal),
                cajaId,
                fondoInicial: { moneda: "ARS", monto: "1000.00" },
              },
            ),
          );
        } finally {
          await entorno.cerrar();
        }
      };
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

    it("sin caja abierta: se llega por el menú y dice «Abrí la caja para cobrar» con «Abrir caja»", async () => {
      await pagina.goto(`${mundo.url}/`);
      await pagina.waitForLoadState("networkidle");
      await abrirElMenuLateral(pagina);
      const entrada = menu().locator('a[href="/caja/ingreso-de-dinero"]');
      await entrada.waitFor({ state: "attached" });
      expect((await entrada.textContent())?.trim()).toBe("Ingreso de dinero");
      await entrada.dispatchEvent("click");
      await pagina.waitForURL(/\/caja\/ingreso-de-dinero$/);
      await pagina.getByText("Abrí la caja para cobrar").waitFor();
      await sinViolacionesDeAxe();
      expect(vigilante.tomar()).toEqual([]);
    });

    it("sin quién pagó pide confirmar y no escribe; con nombre y DOBLE TOQUE queda un solo ingreso y el esperado sube", async () => {
      await abrirLaCaja();
      await pagina.goto(`${mundo.url}/caja/ingreso-de-dinero`);
      await pagina.waitForLoadState("networkidle");
      await pagina.getByLabel("Medio").selectOption({ label: "Efectivo" });
      await pagina.getByRole("textbox", { name: "Importe" }).fill("250,50");
      await pagina.getByLabel("Por qué se cobró").fill("Seña de una reserva");
      await pagina.getByRole("button", { name: "Registrar ingreso" }).click();
      await pagina.getByText("Sin identificar").waitFor();
      await pagina.getByRole("button", { name: "Confirmar" }).waitFor();
      expect(await contar("movimiento_de_dinero")).toBe(0);
      await pagina.getByLabel("Quién pagó").fill("Persona de ejemplo");
      await sinViolacionesDeAxe();
      await pagina.getByRole("button", { name: "Registrar ingreso" }).dblclick();
      await pagina.getByText("Ingreso registrado").waitFor();
      expect(await contar("movimiento_de_dinero")).toBe(1);
      expect(await contar("cobro")).toBe(1);
      expect(await contar("auditoria_empresa", "and accion = 'INGRESO_DE_DINERO_REGISTRADO'")).toBe(
        1,
      );
      expect(
        (
          await consulta<{ total: string }>(
            "select sum(importe)::text as total from movimiento_caja where empresa_id = $1",
            [mundo.empresa],
          )
        )[0]?.total,
      ).toBe("1250.50");
      await sinViolacionesDeAxe();
      expect(vigilante.tomar()).toEqual([]);
    });

    it("lo anula con motivo: registro espejo, el esperado vuelve al fondo, nada se borra, y queda «Anulado»", async () => {
      await pagina.getByRole("button", { name: "Anular", exact: true }).click();
      const confirmar = pagina.getByRole("button", { name: "Anular", exact: true });
      expect(await confirmar.isDisabled()).toBe(true);
      await pagina.getByLabel("Motivo").fill("Error de carga");
      await confirmar.dblclick();
      await pagina.getByText("Anulado", { exact: true }).waitFor();
      expect(await contar("movimiento_caja", "and clase = 'ANULACION'")).toBe(1);
      expect(await contar("movimiento_de_dinero")).toBe(1);
      expect(
        (
          await consulta<{ total: string }>(
            "select sum(importe)::text as total from movimiento_caja where empresa_id = $1",
            [mundo.empresa],
          )
        )[0]?.total,
      ).toBe("1000.00");
      await sinViolacionesDeAxe();
      expect(vigilante.tomar()).toEqual([]);
    });

    it("saliendo de la pantalla y volviendo, el ingreso está en la lista y se anula desde ahí", async () => {
      await pagina.goto(`${mundo.url}/caja/ingreso-de-dinero`);
      await pagina.waitForLoadState("networkidle");
      await pagina.getByLabel("Medio").selectOption({ label: "Efectivo" });
      await pagina.getByRole("textbox", { name: "Importe" }).fill("80");
      await pagina.getByLabel("Quién pagó").fill("Persona de ejemplo");
      await pagina.getByRole("button", { name: "Registrar ingreso" }).click();
      await pagina.getByText("Ingreso registrado").waitFor();
      await pagina.goto(`${mundo.url}/caja`);
      await pagina.waitForLoadState("networkidle");
      await pagina.getByText(/Ingreso de dinero · Persona de ejemplo/).waitFor();
      await sinViolacionesDeAxe();
      await pagina.goto(`${mundo.url}/caja/ingreso-de-dinero`);
      await pagina.waitForLoadState("networkidle");
      const lista = pagina.getByRole("list", { name: "Ingreso de dinero" });
      await lista.getByRole("button", { name: "Anular" }).click();
      await pagina.getByLabel("Motivo").fill("Era de otro día");
      await lista.getByRole("button", { name: "Anular", exact: true }).dblclick();
      await lista.getByRole("button", { name: "Anular" }).waitFor({ state: "detached" });
      expect(await contar("movimiento_caja", "and clase = 'ANULACION'")).toBe(2);
      await sinViolacionesDeAxe();
      expect(vigilante.tomar()).toEqual([]);
    });

    it("desde la lista se devuelve una parte: doble clic es una sola devolución, sale del efectivo y el ingreso muestra «Devolución»", async () => {
      await pagina.goto(`${mundo.url}/caja/ingreso-de-dinero`);
      await pagina.waitForLoadState("networkidle");
      await pagina.getByLabel("Medio").selectOption({ label: "Efectivo" });
      await pagina.getByRole("textbox", { name: "Importe" }).fill("90");
      await pagina.getByLabel("Quién pagó").fill("Persona de ejemplo");
      await pagina.getByRole("button", { name: "Registrar ingreso" }).click();
      await pagina.getByText("Ingreso registrado").waitFor();
      await pagina.goto(`${mundo.url}/caja/ingreso-de-dinero`);
      await pagina.waitForLoadState("networkidle");
      const lista = pagina.getByRole("list", { name: "Ingreso de dinero" });
      await lista.getByRole("button", { name: "Devolver" }).click();
      await lista.getByLabel("Medio").selectOption({ label: "Efectivo" });
      await lista.getByRole("textbox", { name: "Importe" }).fill("30");
      await lista.getByLabel("Motivo").fill("Canceló la visita");
      await sinViolacionesDeAxe();
      await lista.getByRole("button", { name: "Devolver", exact: true }).dblclick();
      await lista.getByText("Devolución", { exact: true }).waitFor();
      expect(await contar("movimiento_de_dinero", "and devuelve_a is not null")).toBe(1);
      expect(
        (
          await consulta<{ total: string }>(
            "select sum(importe)::text as total from movimiento_caja where empresa_id = $1",
            [mundo.empresa],
          )
        )[0]?.total,
      ).toBe("1060.00");
      await sinViolacionesDeAxe();
      expect(vigilante.tomar()).toEqual([]);
    });
  },
);
