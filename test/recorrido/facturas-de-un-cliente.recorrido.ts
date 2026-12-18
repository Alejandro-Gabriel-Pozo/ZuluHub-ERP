import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { texto } from "../../src/capacidades/vocabulario/vocabulario";
import { crearComprobante, crearEscenario, type Escenario } from "../integracion/facturacion-apoyo";
import { cuitUnico } from "../integracion/unicos";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";

/**
 * LOS COMPROBANTES DE UN CLIENTE, de punta a punta en la app REAL con un navegador real: desde la ficha de un cliente (`/clientes/<id>`) el enlace «Comprobantes» lleva a la lista de sus comprobantes
 * (`/facturacion/comprobantes/por-cliente`), con el título del listado, el nombre del cliente debajo y la factura con su sucursal; un cliente sin comprobantes ve el texto de lista vacía ya aprobado; y la ficha
 * de una parte que no es cliente (solo proveedor) no ofrece el enlace. Los comprobantes y los clientes se siembran por SQL con el mismo escenario de las pruebas de integración: acá lo que se mira es lo que ve la persona.
 */
const base = inject("baseDePruebas");

describe.skipIf(base === null)(
  "recorrido de los comprobantes de un cliente: ficha → enlace → lista",
  () => {
    let mundo: MundoDelRecorrido;
    let navegador: Browser;
    let contexto: BrowserContext;
    let pagina: Page;
    let vigilante: Vigilante;
    let escenario: Escenario;
    let persona = "";
    let nombreDeLaSucursal = "";
    let clienteConFactura = "";
    let clienteSinFacturas = "";
    let soloProveedor = "";

    const dueno = () => mundo.mundo.dueno;
    const ir = async (ruta: string) => {
      const respuesta = await pagina.goto(`${mundo.url}${ruta}`);
      await pagina.waitForLoadState("networkidle");
      return respuesta;
    };
    const sinViolacionesDeAxe = async () =>
      expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    const pantallaLimpia = () => expect(vigilante.tomar()).toEqual([]);
    const enlaceDelCliente = (cliente: string) =>
      pagina.locator(`a[href$="/facturacion/comprobantes/por-cliente?cliente=${cliente}"]`);
    const parteDeBase = async (nombre: string, rol: "CUSTOMER" | "PROVEEDOR") => {
      const { rows } = await dueno().query<{ id: string }>(
        `insert into parte (id, empresa_id, idempotencia_alta, naturaleza, nombre, documento_tipo, documento_numero, creado_por)
       values (gen_random_uuid(), $1, gen_random_uuid(), 'JURIDICA', $2, 'CUIT', $3, $4) returning id`,
        [mundo.empresa, nombre, cuitUnico(), persona],
      );
      const id = rows[0]?.id as string;
      await dueno().query(
        "insert into parte_rol (empresa_id, parte_id, rol, activo) values ($1, $2, $3, true)",
        [mundo.empresa, id, rol],
      );
      return id;
    };

    beforeAll(async () => {
      if (base === null) return;
      mundo = await armarMundoDelRecorrido(base, {
        modulos: ["facturacion"],
        modulosAdicionales: ["clientes"],
      });
      const consulta = async <T>(texto: string, parametros: unknown[]): Promise<T> =>
        (await dueno().query<T extends object ? T : never>(texto, parametros)).rows[0] as T;
      const { cuit, tenant_id: tenant } = await consulta<{ cuit: string; tenant_id: string }>(
        "select cuit, tenant_id from empresa where id = $1",
        [mundo.empresa],
      );
      const { id: sucursal, nombre } = await consulta<{ id: string; nombre: string }>(
        "select id, nombre from sucursal where empresa_id = $1 limit 1",
        [mundo.empresa],
      );
      const { id: emisor } = await consulta<{ id: string }>(
        "select id from emisor where empresa_id = $1 and es_principal",
        [mundo.empresa],
      );
      ({ persona_id: persona } = await consulta<{ persona_id: string }>(
        "select persona_id from membresia where empresa_id = $1 limit 1",
        [mundo.empresa],
      ));
      nombreDeLaSucursal = nombre;
      escenario = await crearEscenario(dueno(), {
        mundo: { tenant, empresa: mundo.empresa, cuit, sucursal, persona, emisor },
      });
      clienteConFactura = await parteDeBase("Organismo de prueba", "CUSTOMER");
      clienteSinFacturas = await parteDeBase("Cliente sin facturas", "CUSTOMER");
      soloProveedor = await parteDeBase("Proveedor de prueba", "PROVEEDOR");
      await crearComprobante(dueno(), escenario, {
        receptor_parte_id: clienteConFactura,
        receptor_nombre: "Organismo de prueba",
      });
      const ejecutable = process.env["PEDERNAL_NAVEGADOR"];
      navegador = await chromium.launch({
        ...(ejecutable === undefined || ejecutable === "" ? {} : { executablePath: ejecutable }),
        // Sin proxy del entorno: la app es de loopback y nada de la prueba tiene que salir a internet.
        args: ["--no-proxy-server"],
      });
      // El certificado de la fachada es autofirmado y de esta corrida: solo por eso se aceptan los errores de TLS.
      contexto = await navegador.newContext({ ignoreHTTPSErrors: true });
      await contexto.addCookies([...mundo.cookies]);
      pagina = await contexto.newPage();
      vigilante = await vigilar(pagina, HOST_DEL_RECORRIDO);
    });
    afterAll(async () => {
      await navegador?.close();
      await mundo?.cerrar();
    });

    it("desde la ficha del cliente, el enlace «Comprobantes» lleva a sus comprobantes: título del listado, nombre del cliente y la factura con su sucursal", async () => {
      await ir(`/clientes/${clienteConFactura}`);
      await enlaceDelCliente(clienteConFactura).click();
      await pagina.waitForURL(
        new RegExp(`/facturacion/comprobantes/por-cliente\\?cliente=${clienteConFactura}$`),
      );
      await pagina.waitForLoadState("networkidle");
      await pagina.getByRole("heading", { name: "Comprobantes", level: 1 }).waitFor();
      const principal = pagina.locator("main");
      expect(await principal.innerText()).toContain("Organismo de prueba");
      expect(await principal.innerText()).toContain("Factura B");
      expect(await principal.innerText()).toContain(nombreDeLaSucursal);
      await sinViolacionesDeAxe();
      pantallaLimpia();
    });

    it("un cliente sin comprobantes ve el texto de lista vacía ya aprobado y no una falla", async () => {
      await ir(`/facturacion/comprobantes/por-cliente?cliente=${clienteSinFacturas}`);
      await pagina.getByText(texto({}, "fiscal.pantalla.listado_vacio")).first().waitFor();
      await sinViolacionesDeAxe();
      pantallaLimpia();
    });

    it("la ficha de una parte que no es cliente (solo proveedor) no ofrece el enlace", async () => {
      await ir(`/clientes/${soloProveedor}`);
      expect(await enlaceDelCliente(soloProveedor).count()).toBe(0);
      pantallaLimpia();
    });

    it("un cliente que no existe en la empresa da una lista vacía, sin distinguir cuál de los casos es", async () => {
      await ir(
        "/facturacion/comprobantes/por-cliente?cliente=00000000-0000-4000-8000-000000000000",
      );
      await pagina.getByText(texto({}, "fiscal.pantalla.listado_vacio")).first().waitFor();
      pantallaLimpia();
    });
  },
);
