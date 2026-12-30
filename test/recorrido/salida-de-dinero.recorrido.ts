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
 * «Salida de dinero» de punta a punta en la app REAL construida, con un navegador real y DESDE EL MENÚ: la persona abre la pantalla por la fila «Salida de dinero» del menú «Caja», carga categoría,
 * rubro (con Gasto menor aparecen «Rubro» y «Sucursal»; con el Retiro del dueño, no), importe, motivo y quién recibió, y con DOBLE TOQUE en «Registrar salida» queda UNA sola salida (un egreso y un acto, el esperado baja); después la anula con motivo (registro espejo, nada se borra).
 * Sin caja abierta ve el aviso. La caja se abre por el camino real (el caso de uso de caja, con la base y el rol reales). Lo que ven las pruebas de componentes y no esta: la página en el servidor
 * (qué caja y qué medio), la acción de servidor, la CSP y que ningún componente rompa en el navegador (React #441). Los módulos en desarrollo se leen «disponibles» SOLO en el proceso de la app.
 */
const base = inject("baseDePruebas");

describe.skipIf(base === null)(
  "recorrido de salida de dinero: del menú a la salida anulada",
  () => {
    let mundo: MundoDelRecorrido;
    let navegador: Browser;
    let contexto: BrowserContext;
    let pagina: Page;
    let vigilante: Vigilante;
    let sucursal = "";
    let persona = "";
    let cajaId = "";
    let rubroId = "";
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
        // «compras» porque los rubros de gasto (GS-CAJA) son de ese módulo: sin él no se ofrece el campo «Rubro».
        modulosAdicionales: ["caja", "compras"],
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
      rubroId = (
        await consulta<{ id: string }>(
          "insert into rubro_de_gasto (empresa_id, nombre, nombre_clave, creado_por) values ($1, 'Limpieza', 'limpieza', $2) returning id",
          [mundo.empresa, persona],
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
      // Las entradas del área cuelgan de un desplegable: el clic va directo al enlace, que es lo que haría el toque.
      await abrirElMenuLateral(pagina);
      const entrada = menu().locator('a[href="/caja/salida-de-dinero"]');
      await entrada.waitFor({ state: "attached" });
      expect((await entrada.textContent())?.trim()).toBe("Salida de dinero");
      await entrada.dispatchEvent("click");
      await pagina.waitForURL(/\/caja\/salida-de-dinero$/);
      await pagina.getByText("Abrí la caja para cobrar").waitFor();
      expect(await pagina.getByRole("link", { name: "Abrir caja" }).getAttribute("href")).toBe(
        "/caja",
      );
      await sinViolacionesDeAxe();
      expect(vigilante.tomar()).toEqual([]);
    });

    it("con algo escrito y sin guardar, ir a otra pantalla avisa: «Seguir editando» conserva lo escrito y «Salir sin guardar» sale", async () => {
      await abrirLaCaja();
      await pagina.goto(`${mundo.url}/caja/salida-de-dinero`);
      await pagina.waitForLoadState("networkidle");
      await pagina.getByLabel("Motivo").fill("Compra de hielo");
      const irACaja = async () => {
        await abrirElMenuLateral(pagina);
        const entrada = menu().locator('a[href="/caja"]');
        await entrada.waitFor({ state: "attached" });
        await entrada.dispatchEvent("click");
      };
      await irACaja();
      await pagina.getByRole("heading", { name: "Hay cambios sin guardar" }).waitFor();
      await pagina.getByRole("button", { name: "Seguir editando" }).click();
      expect(await pagina.getByLabel("Motivo").inputValue()).toBe("Compra de hielo");
      // Recargar: avisa el navegador con su propio cuadro; se cancela y la pantalla sigue.
      const aviso = pagina.waitForEvent("dialog");
      const recarga = pagina.evaluate("window.location.reload()");
      const cuadro = await aviso;
      expect(cuadro.type()).toBe("beforeunload");
      await cuadro.dismiss();
      await recarga;
      expect(await pagina.getByLabel("Motivo").inputValue()).toBe("Compra de hielo");
      await irACaja();
      await pagina.getByRole("button", { name: "Salir sin guardar" }).click();
      await pagina.waitForURL(/\/caja$/);
      expect(await contar("movimiento_de_dinero")).toBe(0);
      vigilante.tomar();
    });

    it("con la caja abierta: carga la salida y con DOBLE TOQUE queda una sola; el esperado en efectivo baja", async () => {
      await pagina.goto(`${mundo.url}/caja/salida-de-dinero`);
      await pagina.waitForLoadState("networkidle");
      // El retiro del dueño no lleva rubro ni sucursal; el gasto menor sí, y sin rubro el botón queda apagado.
      await pagina.getByLabel("Categoría").selectOption("RETIRO_DEL_DUENO");
      expect(await pagina.getByLabel("Rubro").count()).toBe(0);
      await pagina.getByLabel("Categoría").selectOption("GASTO_MENOR");
      await pagina.getByLabel("Rubro").waitFor();
      expect(await pagina.getByLabel("Sucursal").inputValue()).toBe(sucursal);
      await pagina.getByRole("textbox", { name: "Importe" }).fill("250,50");
      await pagina.getByLabel("Motivo").fill("Compra de hielo");
      await pagina.getByLabel("Quién recibió").fill("Proveedor de ejemplo");
      expect(await pagina.getByRole("button", { name: "Registrar salida" }).isDisabled()).toBe(
        true,
      );
      await pagina.getByLabel("Rubro").selectOption(rubroId);
      await sinViolacionesDeAxe();
      await pagina.getByRole("button", { name: "Registrar salida" }).dblclick();
      await pagina.getByText("Salida registrada").waitFor();
      expect(await pagina.getByText("$ 250,50").first().isVisible()).toBe(true);
      expect(await contar("movimiento_caja", "and clase = 'EGRESO_MANUAL'")).toBe(1);
      expect(await contar("movimiento_de_dinero")).toBe(1);
      expect(await contar("auditoria_empresa", "and accion = 'SALIDA_DE_DINERO_REGISTRADA'")).toBe(
        1,
      );
      const fila = (
        await consulta<{ importe: string; motivo: string }>(
          "select importe::text as importe, motivo from movimiento_caja where empresa_id = $1 and clase = 'EGRESO_MANUAL'",
          [mundo.empresa],
        )
      )[0];
      expect(fila).toEqual({ importe: "-250.50", motivo: "Compra de hielo" });
      // La salida quedó imputada al rubro y a la sucursal elegidos (la de la caja, que es la precargada).
      expect(
        await consulta(
          "select rubro_id, sucursal_imputada_id from movimiento_de_dinero where empresa_id = $1",
          [mundo.empresa],
        ),
      ).toEqual([{ rubro_id: rubroId, sucursal_imputada_id: sucursal }]);
      await sinViolacionesDeAxe();
      expect(vigilante.tomar()).toEqual([]);
    });

    it("en «Caja», desde el menú: la salida muestra su rubro y suma en «Total por rubro»; con solo efectivo no hay total por medio", async () => {
      // Otra pestaña: la de la salida queda como está para anularla después.
      const caja = await contexto.newPage();
      const vigilanteDeCaja = await vigilar(caja, HOST_DEL_RECORRIDO);
      await caja.goto(`${mundo.url}/`);
      await caja.waitForLoadState("networkidle");
      await abrirElMenuLateral(caja);
      const entrada = caja
        .getByRole("navigation", { name: "Navegación principal" })
        .locator('a[href="/caja"]');
      await entrada.waitFor({ state: "attached" });
      await entrada.dispatchEvent("click");
      await caja.waitForURL(/\/caja$/);
      await caja.getByText(/Limpieza · Compra de hielo/).waitFor();
      const totales = caja.getByRole("list", { name: "Total por rubro" });
      expect(await totales.textContent()).toContain("Limpieza");
      expect(await totales.textContent()).toContain("250,50");
      expect(await caja.getByRole("list", { name: "Total por medio" }).count()).toBe(0);
      expect(await violacionesGravesDeAxe(caja)).toEqual([]);
      expect(vigilanteDeCaja.tomar()).toEqual([]);
      await caja.close();
    });

    it("la anula con motivo: registro espejo, el esperado vuelve al fondo, nada se borra, y queda «Anulado»", async () => {
      await pagina.getByRole("button", { name: "Anular", exact: true }).click();
      const confirmar = pagina.getByRole("button", { name: "Anular", exact: true });
      expect(await confirmar.isDisabled()).toBe(true);
      await pagina.getByLabel("Motivo").fill("Error de carga");
      await confirmar.dblclick();
      await pagina.getByText("Anulado", { exact: true }).waitFor();
      expect(await contar("movimiento_caja", "and clase = 'ANULACION'")).toBe(1);
      expect(await contar("movimiento_caja", "and clase = 'EGRESO_MANUAL'")).toBe(1);
      const esperado = (
        await consulta<{ total: string }>(
          "select sum(importe)::text as total from movimiento_caja where empresa_id = $1",
          [mundo.empresa],
        )
      )[0]?.total;
      expect(esperado).toBe("1000.00");
      await sinViolacionesDeAxe();
      expect(vigilante.tomar()).toEqual([]);
    });

    it("C10: una salida mayor a lo que hay avisa con cuánto quedaría y no escribe; «Registrar igual» con DOBLE TOQUE la registra una sola vez y deja quién siguió", async () => {
      const salidas = () => contar("movimiento_caja", "and clase = 'EGRESO_MANUAL'");
      const antes = await salidas();
      await pagina.goto(`${mundo.url}/caja/salida-de-dinero`);
      await pagina.waitForLoadState("networkidle");
      await pagina.getByLabel("Categoría").selectOption("RETIRO_DEL_DUENO");
      await pagina.getByRole("textbox", { name: "Importe" }).fill("1500");
      await pagina.getByLabel("Motivo").fill("Retiro");
      await pagina.getByRole("button", { name: "Registrar salida" }).click();
      await pagina.getByText("La caja va a quedar en -$ 500,00 en efectivo").waitFor();
      await pagina.getByText("Revisá el importe antes de seguir").waitFor();
      expect(await salidas()).toBe(antes);
      await sinViolacionesDeAxe();
      // La espera del aviso: antes de medio segundo un toque no cuenta (un doble toque no confirma lo que nadie leyó).
      await pagina.waitForTimeout(600);
      await pagina.getByRole("button", { name: "Registrar igual" }).dblclick();
      await pagina.getByText("Salida registrada").waitFor();
      expect(await salidas()).toBe(antes + 1);
      expect(await contar("auditoria_empresa", "and accion = 'CONTROL_EXCEPCION'")).toBe(1);
      expect(vigilante.tomar()).toEqual([]);
    });
  },
);
