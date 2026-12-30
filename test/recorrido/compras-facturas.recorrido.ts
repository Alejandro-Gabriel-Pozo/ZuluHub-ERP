import { randomUUID } from "node:crypto";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { PREFIJO_DE_NAVEGADOR } from "../../src/capacidades/autenticacion/host-de-autenticacion";
import { productoDeBase } from "../integracion/catalogo-apoyo";
import { crearAsignacionDeBase } from "../integracion/fixtures-identidad";
import { proveedorDeBase } from "../integracion/compras-apoyo";
import { depositoDeBase } from "../integracion/stock-apoyo";
import { cuitUnico } from "../integracion/unicos";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";

/**
 * «FACTURAS» de punta a punta en la app REAL con un navegador real (Compras 4, la factura de la empresa y su conciliación): el operador carga la factura de la EMPRESA (sin sucursal ni stock) y un doble clic real es
 * UNA factura «Facturada, falta recibir»; el gerente recibe y confirma lo de su sucursal, la factura pasa a «Falta conciliar», «Conciliar» trae la propuesta, un doble clic real en «Confirmar conciliación» es UNA
 * conciliación y la factura queda «Conciliada en parte»; dos pestañas conciliando la misma mercadería a la vez dejan UNA; «Anular conciliación» devuelve el saldo; y ningún componente rompe en el navegador (sin
 * errores de consola ni violaciones graves de accesibilidad). Lo que no ven las pruebas de componentes ni las de integración: las acciones de Next con su clave y el rol que sale de la base.
 */
const base = inject("baseDePruebas");

describe.skipIf(base === null)(
  "recorrido de «Facturas»: de «Cargar factura» a «Anular conciliación»",
  () => {
    let mundo: MundoDelRecorrido;
    let navegador: Browser;
    let contexto: BrowserContext;
    let pagina: Page;
    let vigilante: Vigilante;
    let m: { empresa: string; persona: string; sucursal: string };
    let facturaId = "";
    const cuit = cuitUnico();

    const dueno = () => mundo.mundo.dueno;
    const ir = async (p: Page, ruta: string) => {
      const respuesta = await p.goto(`${mundo.url}${ruta}`);
      await p.waitForLoadState("networkidle");
      return respuesta;
    };
    /**
     * Una hoja que salió bien recarga la ficha (`window.location.assign`), y el botón puede irse ANTES de esa recarga: sin esperarla, el `goto` que sigue choca con ella. El `load` se escucha desde antes del envío.
     */
    const yEsperarLaRecarga = async (p: Page, enviar: () => Promise<unknown>) => {
      const recarga = p.waitForEvent("load");
      await enviar();
      await recarga;
    };
    const sinViolacionesDeAxe = async (p: Page = pagina) =>
      expect(await violacionesGravesDeAxe(p)).toEqual([]);
    const contar = async (sql: string, parametros: unknown[]) =>
      Number((await dueno().query<{ n: string }>(sql, parametros)).rows[0]?.n);
    const facturas = () =>
      contar("select count(*) as n from comprobante_de_proveedor where empresa_id = $1", [
        mundo.empresa,
      ]);
    const conciliaciones = (acto = "CONCILIACION") =>
      contar("select count(*) as n from conciliacion where empresa_id = $1 and acto = $2", [
        mundo.empresa,
        acto,
      ]);
    const movimientos = () =>
      contar("select count(*) as n from movimiento_de_stock where empresa_id = $1", [
        mundo.empresa,
      ]);
    const conRol = async (rol: "OPERADOR" | "GERENTE") => {
      const c = dueno();
      await c.query("begin");
      try {
        await c.query("set local session_replication_role = replica");
        await c.query("update membresia set rol = $3 where empresa_id = $1 and persona_id = $2", [
          mundo.empresa,
          m.persona,
          rol,
        ]);
        await c.query("commit");
      } catch (error) {
        await c.query("rollback");
        throw error;
      }
    };

    /** Recibe y confirma `cantidad` kilos de harina en la sucursal (como gerente). */
    async function recibirYConfirmar(cantidad: string) {
      await ir(pagina, "/compras/recepciones/recibir");
      await pagina.getByRole("combobox", { name: "Proveedor" }).pressSequentially("Distribuidora");
      await pagina.getByRole("option", { name: /Distribuidora Central/ }).click();
      await pagina.getByRole("combobox", { name: "Agregar producto" }).pressSequentially("Harina");
      await pagina.getByRole("option", { name: /Harina 000/ }).click();
      await pagina.getByLabel("Cantidad").pressSequentially(cantidad);
      await pagina.getByRole("button", { name: "Recibir", exact: true }).click();
      await pagina.waitForURL(/\/compras\/recepciones\/[0-9a-f-]{36}$/);
      await pagina.getByRole("button", { name: "Confirmar recepción" }).click();
      await pagina.getByText("Recibida sin facturar", { exact: true }).waitFor();
    }

    beforeAll(async () => {
      if (base === null) return;
      mundo = await armarMundoDelRecorrido(base, {
        modulosAdicionales: ["catalogo", "clientes", "compras", "stock"],
        perillas: { recepcion_separada: { tipo: "INTERRUPTOR", encendida: true } },
        activarModulosEnDesarrollo: true,
      });
      const c = dueno();
      const sucursal = (
        await c.query<{ id: string }>("select id from sucursal where empresa_id = $1 limit 1", [
          mundo.empresa,
        ])
      ).rows[0]?.id as string;
      const persona = (
        await c.query<{ persona_id: string }>(
          "select persona_id from membresia where empresa_id = $1 limit 1",
          [mundo.empresa],
        )
      ).rows[0]?.persona_id as string;
      m = { empresa: mundo.empresa, persona, sucursal };
      await conRol("OPERADOR");
      await crearAsignacionDeBase(c, mundo.empresa, persona, sucursal);
      const proveedor = await proveedorDeBase(c, m, "Distribuidora Central");
      await depositoDeBase(c, m);
      const producto = await productoDeBase(c, mundo.empresa, {
        nombre: "Harina 000",
        clase: "MATERIA_PRIMA",
        unidadBase: "KILOGRAMO",
        dimension: "MASA",
      });
      await c.query(
        `insert into articulo_de_stock (id, empresa_id, producto_id, unidad_de_stock_id, dimension) values ($1, $2, $3, 'KILOGRAMO', 'MASA')`,
        [randomUUID(), mundo.empresa, producto],
      );
      // El proveedor declara el punto de venta 5 en su ficha (la ficha de compra se crea con su primer dato).
      await c.query(
        "insert into ficha_de_compra_del_proveedor (empresa_id, parte_id, letra_esperada) values ($1, $2, 'C') on conflict do nothing",
        [mundo.empresa, proveedor],
      );
      await c.query(
        "insert into punto_de_venta_de_la_ficha (empresa_id, parte_id, numero) values ($1, $2, 5)",
        [mundo.empresa, proveedor],
      );
      const ejecutable = process.env["PEDERNAL_NAVEGADOR"];
      navegador = await chromium.launch({
        ...(ejecutable === undefined || ejecutable === "" ? {} : { executablePath: ejecutable }),
        args: ["--no-proxy-server"],
      });
      contexto = await navegador.newContext({ ignoreHTTPSErrors: true });
      await contexto.addCookies([
        ...mundo.cookies,
        {
          // La misma cookie que pone el servidor (`COOKIE_DE_SUCURSAL`, que no se puede importar acá: es de `server-only`).
          name: `${PREFIJO_DE_NAVEGADOR}pd_sucursal`,
          value: sucursal,
          domain: HOST_DEL_RECORRIDO,
          path: "/",
          httpOnly: true,
          secure: true,
        },
      ]);
      pagina = await contexto.newPage();
      vigilante = await vigilar(pagina, HOST_DEL_RECORRIDO);
    });
    afterAll(async () => {
      await navegador?.close();
      await mundo?.cerrar();
    });

    it("el operador abre «Cargar factura» desde la lista: NO hay sucursal, remito ni depósito; un DOBLE CLIC real es UNA factura «Facturada, falta recibir», sin stock, y su detalle no ofrece «Conciliar»", async () => {
      await ir(pagina, "/compras/facturas");
      await pagina.getByRole("link", { name: "Cargar factura" }).click();
      await pagina.waitForURL(/\/compras\/facturas\/nueva$/);
      await pagina.getByRole("combobox", { name: "Proveedor" }).pressSequentially("Distribuidora");
      await pagina.getByRole("option", { name: /Distribuidora Central/ }).click();
      await pagina.getByRole("combobox", { name: "Agregar producto" }).pressSequentially("Harina");
      await pagina.getByRole("option", { name: /Harina 000/ }).click();
      await pagina.getByLabel("Tipo").selectOption("FACTURA_C");
      await pagina.getByLabel("Punto de venta").selectOption("5");
      await pagina.getByLabel("Número").fill("1187");
      await pagina.getByLabel("Fecha de la factura").fill("2026-11-20");
      await pagina.getByLabel("CUIT").fill(cuit);
      await pagina.getByLabel("Cantidad facturada").pressSequentially("100");
      await pagina.getByLabel("Precio neto").pressSequentially("1000");
      await pagina.getByLabel("Total según la factura").pressSequentially("100000");
      await pagina.getByText("El total coincide con la factura").waitFor();
      expect(await pagina.getByLabel("Sucursal").count()).toBe(0);
      expect(await pagina.getByLabel("Depósito").count()).toBe(0);
      expect(await pagina.getByText("Remito del proveedor").count()).toBe(0);
      await sinViolacionesDeAxe();
      expect(await facturas()).toBe(0);
      await pagina.getByRole("button", { name: "Cargar factura", exact: true }).dblclick();
      await pagina.waitForURL(/\/compras\/facturas\/[0-9a-f-]{36}$/);
      facturaId = new URL(pagina.url()).pathname.split("/").at(-1) as string;
      await pagina.getByText("Facturada, falta recibir", { exact: true }).waitFor();
      await pagina.getByText("Harina 000", { exact: true }).waitFor();
      expect(await facturas()).toBe(1);
      expect(await movimientos()).toBe(0);
      expect(await pagina.getByRole("link", { name: "Conciliar", exact: true }).count()).toBe(0);
      expect(await pagina.getByRole("heading", { name: "Conciliaciones" }).count()).toBe(0);
      // La sección de adjuntos se lee sin almacén: el empleado la ve vacía. Sin recepción la factura no tiene sucursal, así que no se le ofrece subir (subir de verdad exige el almacén: lo cubren las pruebas de componente y de integración).
      await pagina.getByRole("heading", { name: "Adjuntos" }).waitFor();
      await pagina.getByText("Sin adjuntos", { exact: true }).waitFor();
      expect(await pagina.getByRole("button", { name: "Subir archivo" }).count()).toBe(0);
      await conRol("GERENTE");
      await pagina.reload();
      await pagina.getByRole("button", { name: "Subir archivo" }).waitFor();
      await conRol("OPERADOR");
      await sinViolacionesDeAxe();
      expect(vigilante.tomar()).toEqual([]);
    });

    it("el gerente recibe y confirma lo suyo: la factura pasa a «Falta conciliar», «Conciliar» trae la propuesta y un DOBLE CLIC real en «Confirmar conciliación» es UNA conciliación («Conciliada en parte»)", async () => {
      await conRol("GERENTE");
      await recibirYConfirmar("60");
      await ir(pagina, `/compras/facturas/${facturaId}`);
      await pagina.getByText("Falta conciliar", { exact: true }).waitFor();
      await pagina
        .getByText(/Recibido/)
        .first()
        .waitFor();
      await sinViolacionesDeAxe();
      await pagina.getByRole("link", { name: "Conciliar", exact: true }).click();
      await pagina.waitForURL(/\/conciliar$/);
      // La propuesta: lo recibido (60) cubre parte de lo facturado (100).
      await pagina.getByLabel(/^A conciliar/).waitFor();
      expect(await pagina.getByLabel(/^A conciliar/).inputValue()).toBe("60");
      await sinViolacionesDeAxe();
      expect(await conciliaciones()).toBe(0);
      await pagina.getByRole("button", { name: "Confirmar conciliación" }).dblclick();
      await pagina.waitForURL(new RegExp(`/compras/facturas/${facturaId}$`));
      await pagina.getByText("Conciliada en parte", { exact: true }).waitFor();
      expect(await conciliaciones()).toBe(1);
      expect(
        await contar(
          "select count(*) as n from auditoria_empresa where empresa_id = $1 and accion = 'CONCILIACION_REGISTRADA'",
          [mundo.empresa],
        ),
      ).toBe(1);
      await pagina.getByRole("heading", { name: "Conciliaciones" }).waitFor();
      await pagina.getByRole("button", { name: "Anular conciliación" }).waitFor();
      await sinViolacionesDeAxe();
      expect(vigilante.tomar()).toEqual([]);
    });

    it("dos pestañas concilian lo mismo a la vez: UNA gana y la otra ve el genérico; nunca se concilia más de lo recibido", async () => {
      await recibirYConfirmar("40");
      const ruta = `/compras/facturas/${facturaId}/conciliar`;
      const otra = await contexto.newPage();
      try {
        await Promise.all([ir(pagina, ruta), ir(otra, ruta)]);
        await Promise.all([
          pagina.getByLabel(/^A conciliar/).waitFor(),
          otra.getByLabel(/^A conciliar/).waitFor(),
        ]);
        expect(await pagina.getByLabel(/^A conciliar/).inputValue()).toBe("40");
        expect(await otra.getByLabel(/^A conciliar/).inputValue()).toBe("40");
        await Promise.all([
          pagina.getByRole("button", { name: "Confirmar conciliación" }).click(),
          otra.getByRole("button", { name: "Confirmar conciliación" }).click(),
        ]);
        // Una navega al detalle (ganó) y la otra se queda con el rechazo genérico.
        await Promise.race([
          pagina.waitForURL(new RegExp(`/compras/facturas/${facturaId}$`)),
          otra.waitForURL(new RegExp(`/compras/facturas/${facturaId}$`)),
        ]);
        await Promise.race([
          pagina.getByText("Esta acción no está permitida").waitFor(),
          otra.getByText("Esta acción no está permitida").waitFor(),
        ]);
        expect(await conciliaciones()).toBe(2);
        expect(
          await contar(
            "select count(*) as n from saldo_de_linea_de_comprobante where empresa_id = $1 and cantidad_asignada > cantidad_facturada",
            [mundo.empresa],
          ),
        ).toBe(0);
        expect(
          await contar(
            "select coalesce(sum(cantidad_asignada), 0)::bigint as n from saldo_de_linea_de_comprobante where empresa_id = $1",
            [mundo.empresa],
          ),
        ).toBe(100);
      } finally {
        await otra.close();
      }
      await ir(pagina, `/compras/facturas/${facturaId}`);
      await pagina.getByText("Todo coincide", { exact: true }).waitFor();
    });

    it("«Tomar el costo de la factura»: con lo recibido conciliado entero, la hoja muestra el «Precio neto» sin campos, un DOBLE CLIC real toma el costo UNA vez y la línea pasa a «Precio neto» sin botón", async () => {
      await ir(pagina, `/compras/facturas/${facturaId}`);
      await pagina.getByText("Todo coincide", { exact: true }).first().waitFor();
      const botones = pagina.getByRole("button", {
        name: "Tomar el costo de la factura",
        exact: true,
      });
      await botones.first().waitFor();
      expect(await botones.count()).toBe(2);
      await botones.first().click();
      const hoja = pagina.getByRole("dialog");
      await hoja.getByText(/^Precio neto: /).waitFor();
      expect(await hoja.getByRole("textbox").count()).toBe(0);
      expect(await hoja.getByRole("spinbutton").count()).toBe(0);
      await sinViolacionesDeAxe();
      const tomas = () =>
        contar(
          "select count(*) as n from correccion_de_compra where empresa_id = $1 and motivo like 'COSTO-TOMADO-DE-LA-FACTURA:%'",
          [mundo.empresa],
        );
      expect(await tomas()).toBe(0);
      await hoja
        .getByRole("button", { name: "Tomar el costo de la factura", exact: true })
        .dblclick();
      await pagina.getByText(/· Precio neto: /).waitFor();
      expect(await tomas()).toBe(1);
      expect(
        await contar(
          "select count(*) as n from auditoria_empresa where empresa_id = $1 and accion = 'COMPRA_CORREGIDA' and despues->>'tipo' = 'COSTO_TOMADO'",
          [mundo.empresa],
        ),
      ).toBe(1);
      expect(await botones.count()).toBe(1);
      // Con el costo tomado, «Anular conciliación» se sigue ofreciendo (DEC-0941).
      await pagina.getByRole("button", { name: "Anular conciliación" }).first().waitFor();
      await sinViolacionesDeAxe();
      expect(vigilante.tomar()).toEqual([]);
    });

    it("«Corregir» el costo tomado: pide precio y motivo, un DOBLE CLIC real corrige UNA vez y la línea muestra el precio nuevo", async () => {
      await ir(pagina, `/compras/facturas/${facturaId}`);
      await pagina.getByRole("button", { name: "Corregir", exact: true }).click();
      const hoja = pagina.getByRole("dialog");
      await hoja.getByRole("textbox", { name: "Precio neto" }).fill("1,50");
      await hoja.getByRole("textbox", { name: "Motivo" }).fill("El precio estaba mal cargado");
      await sinViolacionesDeAxe();
      await hoja.getByRole("button", { name: "Corregir", exact: true }).dblclick();
      await pagina.getByText(/· Precio neto: \$\s1,50/).waitFor();
      expect(
        await contar(
          "select count(*) as n from auditoria_empresa where empresa_id = $1 and accion = 'COMPRA_CORREGIDA' and despues->>'tipo' = 'COSTO_CORREGIDO'",
          [mundo.empresa],
        ),
      ).toBe(1);
      expect(vigilante.tomar()).toEqual([]);
    });

    it("«Anular conciliación» no pide motivo, devuelve el saldo y la factura vuelve a «Conciliada en parte»; una factura de otra empresa o un id inválido es el genérico", async () => {
      await ir(pagina, `/compras/facturas/${facturaId}`);
      await pagina.getByRole("button", { name: "Anular conciliación" }).first().click();
      const hoja = pagina.getByRole("dialog");
      expect(await hoja.getByLabel("Motivo").count()).toBe(0);
      await sinViolacionesDeAxe();
      await hoja.getByRole("button", { name: "Anular", exact: true }).click();
      await pagina.getByText("Conciliada en parte", { exact: true }).waitFor();
      await pagina.getByText(/· Anulada$/).waitFor();
      expect(await conciliaciones("ANULACION")).toBe(1);
      expect(
        await contar(
          "select coalesce(sum(cantidad_asignada), 0)::bigint as n from saldo_de_linea_de_comprobante where empresa_id = $1",
          [mundo.empresa],
        ),
      ).toBeLessThan(100);
      // El historial de arriba (tramo 3b): la conciliación y su anulación, con el correo de quien las hizo y sin ningún identificador.
      await ir(pagina, `/compras/facturas/${facturaId}`);
      await pagina.getByText("Conciliaciones · Anulado", { exact: true }).waitFor();
      await pagina
        .getByText(/@.+ · \d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/)
        .first()
        .waitFor();
      expect(await pagina.getByText(m.persona).count()).toBe(0);
      await pagina.getByText("Cargada por", { exact: true }).waitFor();
      await sinViolacionesDeAxe();
      // El empleado (solo lectura) ve las mismas filas, pero sin persona (salvo quién la cargó): solo fecha y hora.
      await conRol("OPERADOR");
      await ir(pagina, `/compras/facturas/${facturaId}`);
      await pagina.getByText("Conciliaciones · Anulado", { exact: true }).waitFor();
      // Sin persona salvo en «Cargada por» (DEC-COM-202): una sola línea con correo.
      await pagina.getByText("Cargada por", { exact: true }).waitFor();
      expect(await pagina.getByText(/@/).count()).toBe(1);
      await conRol("GERENTE");
      await ir(pagina, "/compras/facturas/no-es-un-id");
      await pagina.getByText("Esta acción no está permitida").waitFor();
      await ir(pagina, `/compras/facturas/${randomUUID()}`);
      await pagina.getByText("Esta acción no está permitida").waitFor();
      await ir(pagina, `/compras/facturas/${randomUUID()}/conciliar`);
      await pagina.getByText("Esta acción no está permitida").waitFor();
      expect(vigilante.tomar()).toEqual([]);
    });

    it("«Anular» un pedido de pago cuyo correo no salió: se ofrece en el historial, pide el motivo y un DOBLE CLIC real es UNA anulación", async () => {
      // El pedido y su correo fallido se siembran: la pantalla de pedirlo y el trabajo que lo manda se prueban aparte.
      await conRol("GERENTE");
      const c = dueno();
      const pedidoId = randomUUID();
      await c.query("begin");
      try {
        // Sin disparadores (como `conRol`): el alta real exige el contexto de la persona; por eso el número va puesto.
        await c.query("set local session_replication_role = replica");
        await c.query(
          `insert into pedido_de_pago (id, numero, empresa_id, proveedor_id, destinatario, token_de_respuesta, total, clave_idempotencia, huella, registrado_por)
           select $1, 1, empresa_id, proveedor_id, 'administracion@hotel.com', $3, 100, $4, $5, $6 from comprobante_de_proveedor where id = $2`,
          [
            pedidoId,
            facturaId,
            "a".repeat(32),
            "recorrido-anular-pedido",
            "b".repeat(64),
            m.persona,
          ],
        );
        await c.query(
          "insert into pedido_de_pago_factura (empresa_id, pedido_id, numero, comprobante_id, importe_pedido) values ($1, $2, 1, $3, 100)",
          [mundo.empresa, pedidoId, facturaId],
        );
        await c.query(
          "insert into envio_de_pedido (empresa_id, pedido_id, intento, resultado, motivo) values ($1, $2, 1, 'FALLO_DEFINITIVO', 'El proveedor de correo no pudo enviarlo')",
          [mundo.empresa, pedidoId],
        );
        await c.query("commit");
      } catch (error) {
        await c.query("rollback");
        throw error;
      }
      await ir(pagina, `/compras/facturas/${facturaId}`);
      // El de la fila del pedido en el historial (el de la factura, abajo, dice otra cosa).
      const delPedido = pagina
        .getByRole("listitem")
        .filter({ hasText: "Pedido" })
        .getByRole("button", { name: "Anular un pedido de pago", exact: true });
      await delPedido.click();
      const hoja = pagina.getByRole("dialog");
      await hoja.getByLabel("Motivo").fill("No salió el correo");
      await sinViolacionesDeAxe();
      await yEsperarLaRecarga(pagina, () =>
        hoja.getByRole("button", { name: "Anular", exact: true }).dblclick(),
      );
      await expect.poll(() => delPedido.count(), { timeout: 30_000 }).toBe(0);
      expect(
        await contar(
          "select count(*) as n from pedido_de_pago where empresa_id = $1 and anula_a is not null",
          [mundo.empresa],
        ),
      ).toBe(1);
      expect(vigilante.tomar()).toEqual([]);
    });
    it("«Anular» la factura pide el motivo y un DOBLE CLIC real es UNA anulación; la pestaña que quedó vieja reintenta y ve «Anulada», no un error", async () => {
      const ruta = `/compras/facturas/${facturaId}`;
      await conRol("GERENTE");
      await ir(pagina, ruta);
      // Con una conciliación vigente el servidor no deja anular: primero se anula esa.
      await pagina.getByRole("button", { name: "Anular conciliación" }).first().click();
      await yEsperarLaRecarga(pagina, () =>
        pagina.getByRole("dialog").getByRole("button", { name: "Anular", exact: true }).click(),
      );
      await expect
        .poll(() => pagina.getByRole("button", { name: "Anular conciliación" }).count(), {
          timeout: 30_000,
        })
        .toBe(0);
      vigilante.tomar();
      const otra = await contexto.newPage();
      try {
        await ir(otra, ruta);
        await ir(pagina, ruta);
        const anuladas = () =>
          contar(
            "select count(*) as n from auditoria_empresa where empresa_id = $1 and accion = 'FACTURA_ANULADA'",
            [mundo.empresa],
          );
        const deLaFactura = (p: Page) =>
          p.getByRole("button", { name: "Anular una factura de proveedor", exact: true });
        const anular = async (p: Page, confirmar: "click" | "dblclick") => {
          await deLaFactura(p).click();
          const hoja = p.getByRole("dialog");
          await hoja.getByLabel("Motivo").fill("Se cargó dos veces");
          await sinViolacionesDeAxe(p);
          // «Anulada» también puede decirlo el historial: la insignia de la factura es una más.
          const insignias = p.getByText("Anulada", { exact: true });
          const antes = await insignias.count();
          await yEsperarLaRecarga(p, () =>
            hoja.getByRole("button", { name: "Anular", exact: true })[confirmar](),
          );
          await expect.poll(() => insignias.count(), { timeout: 30_000 }).toBeGreaterThan(antes);
          await expect.poll(() => deLaFactura(p).count(), { timeout: 30_000 }).toBe(0);
        };
        await anular(pagina, "dblclick");
        expect(await anuladas()).toBe(1);
        // La otra pestaña todavía ofrece «Anular»: su intento (como un reintento tras un corte) relee la ficha.
        await anular(otra, "click");
        expect(await otra.getByText("Esta acción no está permitida").count()).toBe(0);
        expect(await anuladas()).toBe(1);
      } finally {
        await otra.close();
      }
      expect(vigilante.tomar()).toEqual([]);
    });
  },
);
