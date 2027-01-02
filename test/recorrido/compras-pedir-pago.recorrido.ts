import { randomUUID } from "node:crypto";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { digitoVerificadorDeBloque } from "../../src/primitivas/banco/cbu";
import { productoDeBase } from "../integracion/catalogo-apoyo";
import { proveedorDeBase } from "../integracion/compras-apoyo";
import { rubroDeBase } from "../integracion/compras-gastos-apoyo";
import { conAppDe } from "../integracion/fiscal-apoyo";
import { cuitUnico } from "../integracion/unicos";
import { abrirAreaDelMenu } from "./apoyo/menu";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";

/**
 * «Pedir el pago de facturas a Administración» en la app REAL: se elige el destinatario, se carga una factura, se llega a la pantalla desde la ficha del proveedor y un DOBLE CLIC real en «Enviar con CBU pendiente» es UN pedido
 * y UN trabajo de correo. El correo va configurado con valores de prueba: el envío lo hace el trabajo, que acá no corre.
 */
const base = inject("baseDePruebas");

describe.skipIf(base === null)("recorrido de «Pedir el pago»", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;
  let proveedor = "";
  const cuit = cuitUnico();

  const ir = async (ruta: string) => {
    await pagina.goto(`${mundo.url}${ruta}`);
    await pagina.waitForLoadState("networkidle");
  };
  const contar = async (sql: string) =>
    Number((await mundo.mundo.dueno.query<{ n: string }>(sql, [mundo.empresa])).rows[0]?.n);

  /** Tres adjuntos de 10 MB (subida + adjunto, como los deja la confirmación), con el contexto firmado de la persona y sin almacén: nada los lee. */
  const adjuntarTreintaMegas = async (factura: string) => {
    const persona = (
      await mundo.mundo.dueno.query<{ persona_id: string }>(
        "select persona_id from membresia where empresa_id = $1 limit 1",
        [mundo.empresa],
      )
    ).rows[0]?.persona_id as string;
    await conAppDe(mundo.mundo.propia.base, { empresa: mundo.empresa, persona }, async (s) => {
      for (let n = 1; n <= 3; n += 1) {
        const subida = randomUUID();
        const adjunto = randomUUID();
        const huella = String(n).repeat(64);
        const pedida = await s.intentar(
          `insert into subida_de_archivo (id, empresa_id, comprobante_id, nombre_original, tipo_de_contenido, tamano_declarado, huella_sha256, clave_pendiente, clave_idempotencia, creada_por)
           values ($1, $2, $3, 'Escaneo.pdf', 'application/pdf', 10485760, $4, $5, $6, $7)`,
          [
            subida,
            mundo.empresa,
            factura,
            huella,
            `pendientes/${mundo.empresa}/${subida}`,
            subida,
            persona,
          ],
        );
        expect(pedida.ok).toBe(true);
        const guardado = await s.intentar(
          `insert into archivo_adjunto (id, empresa_id, subida_id, comprobante_id, nombre_original, tipo_de_contenido, tamano_en_bytes, huella_sha256, clave_del_objeto, registrado_por)
           values ($1, $2, $3, $4, 'Escaneo.pdf', 'application/pdf', 10485760, $5, $6, $7)`,
          [
            adjunto,
            mundo.empresa,
            subida,
            factura,
            huella,
            `archivos/${mundo.empresa}/${adjunto}`,
            persona,
          ],
        );
        expect(guardado.ok).toBe(true);
      }
      expect((await s.confirmar()).ok).toBe(true);
    });
  };

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulosAdicionales: ["catalogo", "clientes", "compras", "stock"],
      perillas: { recepcion_separada: { tipo: "INTERRUPTOR", encendida: true } },
      activarModulosEnDesarrollo: true,
      variables: {
        PEDERNAL_RESEND_API_KEY: "re_recorrido_de_prueba",
        PEDERNAL_CORREO_REMITENTE: "pedidos@ejemplo.test",
        PEDERNAL_URL_BASE: "https://app.ejemplo.test",
        PEDERNAL_NOMBRE_DE_MARCA: "Zulú Pan",
        PEDERNAL_RESEND_WEBHOOK_SECRET: "whsec_AAAAAAAAAAAAAAAAAAAAAAAA",
        PEDERNAL_DOMINIO_DE_RESPUESTAS: "respuestas.ejemplo.test",
      },
    });
    const c = mundo.mundo.dueno;
    const persona = (
      await c.query<{ persona_id: string }>(
        "select persona_id from membresia where empresa_id = $1 limit 1",
        [mundo.empresa],
      )
    ).rows[0]?.persona_id as string;
    proveedor = await proveedorDeBase(
      c,
      { empresa: mundo.empresa, persona },
      "Distribuidora Central",
    );
    const producto = await productoDeBase(c, mundo.empresa, {
      nombre: "Harina 000",
      clase: "MATERIA_PRIMA",
      unidadBase: "KILOGRAMO",
      dimension: "MASA",
    });
    await c.query(
      "insert into articulo_de_stock (id, empresa_id, producto_id, unidad_de_stock_id, dimension) values ($1, $2, $3, 'KILOGRAMO', 'MASA')",
      [randomUUID(), mundo.empresa, producto],
    );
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
    await contexto.addCookies([...mundo.cookies]);
    pagina = await contexto.newPage();
    vigilante = await vigilar(pagina, HOST_DEL_RECORRIDO);
  });
  afterAll(async () => {
    await navegador?.close();
    await mundo?.cerrar();
  });

  it("desde la ficha del proveedor: un DOBLE CLIC real en «Enviar con CBU pendiente» es UN pedido", async () => {
    await ir("/compras/pedidos-de-pago/destinatario");
    await pagina.getByLabel("Email").fill("administracion@ejemplo.test");
    const guardado = pagina.waitForResponse((r) => r.request().method() === "POST");
    await pagina.getByRole("button", { name: "Guardar", exact: true }).click();
    // Se espera el cuerpo entero: navegar antes cortaría el pedido en vuelo.
    await (await guardado).finished();
    await expect
      .poll(() => contar("select count(*) as n from destinatario_de_pedidos where empresa_id = $1"))
      .toBe(1);

    // En otra pestaña: la acción redirige la anterior y una navegación encima la cortaría.
    pagina = await contexto.newPage();
    vigilante = await vigilar(pagina, HOST_DEL_RECORRIDO);
    await ir("/compras/facturas/nueva");
    await pagina.getByRole("combobox", { name: "Proveedor" }).pressSequentially("Distribuidora");
    await pagina.getByRole("option", { name: /Distribuidora Central/ }).click();
    await pagina.getByRole("combobox", { name: "Agregar producto" }).pressSequentially("Harina");
    await pagina.getByRole("option", { name: /Harina/ }).click();
    await pagina.getByLabel("Tipo").selectOption("FACTURA_C");
    await pagina.getByLabel("Punto de venta").selectOption("5");
    await pagina.getByLabel("Número").fill("1187");
    await pagina.getByLabel("Fecha de la factura").fill("2026-11-20");
    await pagina.getByLabel("CUIT").fill(cuit);
    await pagina.getByLabel("Cantidad facturada").pressSequentially("10");
    await pagina.getByLabel("Precio neto").pressSequentially("100");
    await pagina.getByLabel("Total según la factura").pressSequentially("1000");
    await pagina.getByText("El total coincide con la factura").waitFor();
    await pagina.getByRole("button", { name: "Cargar factura", exact: true }).click();
    await pagina.waitForURL(/\/compras\/facturas\/[0-9a-f-]{36}$/);
    // La factura queda con 30 MB de archivos (más de lo que admite un correo): el pedido solo mira cuánto dicen que pesan.
    await adjuntarTreintaMegas(pagina.url().split("/").at(-1) ?? "");

    await ir(`/compras/proveedores/${proveedor}`);
    await pagina.getByRole("link", { name: "Pedir el pago de facturas a Administración" }).click();
    await pagina.waitForURL(/\/pedir-pago$/);
    await ir(`/compras/proveedores/${proveedor}/pedir-pago`);
    await pagina.getByRole("checkbox").check();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await pagina.getByRole("button", { name: "Enviar con CBU pendiente", exact: true }).click();
    await pagina.getByText(/^Los archivos de Distribuidora Central pesan más/).waitFor();
    expect(await contar("select count(*) as n from pedido_de_pago where empresa_id = $1")).toBe(0);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    // En un celular angosto, con letra grande y con una fuente ancha, nada se sale de la pantalla.
    const antes = pagina.viewportSize();
    await pagina.setViewportSize({ width: 360, height: 800 });
    for (const [letra, fuente] of [
      ["16px", ""],
      ["24px", ""],
      ["28px", ""],
      ["16px", "DejaVu Sans"],
    ] as const) {
      // Como texto: este archivo corre en Node y no conoce `document`.
      const sobra = await pagina.evaluate<number>(`(() => {
        document.documentElement.style.fontSize = "${letra}";
        document.body.style.fontFamily = "${fuente}";
        return document.documentElement.scrollWidth - document.documentElement.clientWidth;
      })()`);
      expect(sobra, `${letra} ${fuente}`).toBeLessThanOrEqual(0);
    }
    await pagina.evaluate(
      `document.documentElement.style.fontSize = ""; document.body.style.fontFamily = "";`,
    );
    if (antes !== null) await pagina.setViewportSize(antes);
    await pagina.getByRole("button", { name: "Mandar sin archivos", exact: true }).dblclick();
    await pagina.waitForURL(new RegExp(`/compras/proveedores/${proveedor}$`));
    expect(await contar("select count(*) as n from pedido_de_pago where empresa_id = $1")).toBe(1);
    expect(
      await contar(
        "select count(*) as n from trabajo where empresa_id = $1 and tipo = 'enviar_pedido_de_pago'",
      ),
    ).toBe(1);
    expect(
      await contar("select count(*) as n from pedido_de_pago_archivo where empresa_id = $1"),
    ).toBe(0);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("menú → «Pedidos de pago» → detalle → un DOBLE CLIC en «Cerrar pedido» deja UN cierre", async () => {
    pagina = await contexto.newPage();
    vigilante = await vigilar(pagina, HOST_DEL_RECORRIDO);
    await ir("/compras/pedidos-de-pago");
    const menu = await abrirAreaDelMenu(pagina, "Compras");
    expect(
      await menu.getByRole("link", { name: "Ver los pedidos de pago" }).getAttribute("href"),
    ).toBe("/compras/pedidos-de-pago");
    await pagina.keyboard.press("Escape");
    await pagina.getByRole("link", { name: /PP-000001/ }).click();
    await pagina.waitForURL(/\/compras\/pedidos-de-pago\/[0-9a-f-]{36}$/);
    const id = pagina.url().split("/").at(-1) ?? "";
    await ir(`/compras/pedidos-de-pago/${id}`);
    await pagina.getByRole("button", { name: "Cerrar pedido", exact: true }).click();
    const hoja = pagina.getByRole("dialog");
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await hoja.getByRole("button", { name: "Cerrar pedido", exact: true }).dblclick();
    await expect.poll(() => pagina.getByRole("button", { name: "Cerrar pedido" }).count()).toBe(0);
    expect(await contar("select count(*) as n from cierre_de_pedido where empresa_id = $1")).toBe(
      1,
    );
    expect(vigilante.tomar()).toEqual([]);
  });

  it("con el pedido cerrado, «Pedir el pago» avisa al elegir la factura y deja enviar", async () => {
    pagina = await contexto.newPage();
    vigilante = await vigilar(pagina, HOST_DEL_RECORRIDO);
    await ir(`/compras/proveedores/${proveedor}/pedir-pago`);
    await pagina.getByRole("checkbox").check();
    await pagina
      .getByText(/La factura C 00005-00001187 ya se pidió en el pedido PP-000001, que está cerrado/)
      .waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(await pagina.getByRole("button", { name: /^Enviar/ }).isEnabled()).toBe(true);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("ficha del proveedor → «Cargar CBU» con DOBLE CLIC (una versión) → «Confirmar CBU» → se lee confirmado", async () => {
    await mundo.mundo.dueno.query("update parte set email = $2 where id = $1", [
      proveedor,
      "ventas@ejemplo.test",
    ]);
    pagina = await contexto.newPage();
    vigilante = await vigilar(pagina, HOST_DEL_RECORRIDO);
    await ir(`/compras/proveedores/${proveedor}`);
    await pagina.getByText("Falta anotar el número del CBU").waitFor();
    await pagina.getByRole("button", { name: "Cargar CBU", exact: true }).click();
    const bloque = (digitos: string) => `${digitos}${String(digitoVerificadorDeBloque(digitos))}`;
    const cbu = `${bloque("0000001")}${bloque("0000000000001")}`;
    const hoja = pagina.getByRole("dialog");
    await hoja.getByLabel("Titular", { exact: true }).fill("Distribuidora Central SA");
    await hoja.getByLabel("CUIT del titular").fill(cuit);
    await hoja.getByLabel("Banco").fill("Banco de Prueba");
    // Como se copia de un resumen: con espacios.
    await hoja.getByLabel("CBU", { exact: true }).fill(cbu.replace(/(\d{4})/g, "$1 "));
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await hoja.getByRole("button", { name: "Guardar", exact: true }).dblclick();
    await pagina.getByText("CBU sin confirmar").waitFor();
    expect(await pagina.getByText("CBU cargado y confirmado").count()).toBe(0);
    expect(
      await contar(
        "select count(*) as n from cuenta_bancaria_del_proveedor where empresa_id = $1 and length(cbu) = 22",
      ),
    ).toBe(1);
    expect(
      await contar("select count(*) as n from cuenta_bancaria_del_proveedor where empresa_id = $1"),
    ).toBe(1);

    await ir(`/compras/proveedores/${proveedor}`);
    await pagina.getByRole("button", { name: "Confirmar CBU", exact: true }).click();
    await pagina.getByRole("dialog").getByLabel("Con quién se confirmó").selectOption({
      label: "ventas@ejemplo.test",
    });
    const confirmacion = pagina.getByRole("dialog");
    await confirmacion.getByLabel("Cómo se habló").selectOption({ label: "WhatsApp" });
    await confirmacion.getByLabel("Nombre de quien atendió").fill("Marta");
    await confirmacion.getByLabel("Fecha en que se habló").fill("2026-12-20");
    await confirmacion.getByLabel("De dónde salió el contacto").selectOption({ label: "Factura" });
    await pagina.getByRole("dialog").getByRole("button", { name: "Guardar", exact: true }).click();
    await pagina.getByText("CBU cargado y confirmado").waitFor();
    // En un celular angosto con la letra grande, el número cargado no se sale de su bloque.
    await pagina.setViewportSize({ width: 360, height: 800 });
    // Por el CSSOM: la política de contenido no deja inyectar una hoja de estilo.
    // Como texto: las pruebas no compilan con los tipos del navegador.
    await pagina.evaluate('document.documentElement.style.fontSize = "28px"');
    expect(
      await pagina.evaluate(
        '(() => { const e = [...document.querySelectorAll("section")].find((s) => s.textContent.includes("CUIT del titular")); return e.scrollWidth - e.clientWidth; })()',
      ),
    ).toBeLessThanOrEqual(0);
    expect(
      await contar("select count(*) as n from confirmacion_de_cuenta where empresa_id = $1"),
    ).toBe(1);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("ficha del proveedor → «Pagar a cuenta» una factura pedida: pregunta si es el del pedido, no deja guardar sin contestar y un DOBLE CLIC es UN pago", async () => {
    pagina = await contexto.newPage();
    vigilante = await vigilar(pagina, HOST_DEL_RECORRIDO);
    await ir(`/compras/proveedores/${proveedor}`);
    await pagina.getByRole("button", { name: "Pagar a cuenta", exact: true }).click();
    const hoja = pagina.getByRole("dialog");
    await hoja.getByLabel("Medio 1").selectOption({ label: "Transferencia" });
    await hoja.getByLabel("Importe transferido 1").pressSequentially("1000");
    const guardar = hoja.getByRole("button", { name: "Guardar", exact: true });
    expect(await guardar.isDisabled()).toBe(true);
    await hoja.getByLabel("¿Este pago es el del pedido PP-000001?").selectOption({ label: "No" });
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await guardar.dblclick();
    await expect
      .poll(() => contar("select count(*) as n from pago_a_proveedor where empresa_id = $1"))
      .toBe(1);
    await pagina.waitForLoadState("networkidle");
    expect(
      await contar(
        "select count(*) as n from respuesta_de_pago_a_cuenta_sobre_pedido where empresa_id = $1 and not es_del_pedido",
      ),
    ).toBe(1);
    expect(await contar("select count(*) as n from pago_a_proveedor where empresa_id = $1")).toBe(
      1,
    );
    expect(vigilante.tomar()).toEqual([]);
  });

  it("ficha del proveedor → «Aplicar anticipo» a una factura pedida: pregunta si es el del pedido, no deja aplicar sin contestar y un DOBLE CLIC es UNA aplicación", async () => {
    pagina = await contexto.newPage();
    vigilante = await vigilar(pagina, HOST_DEL_RECORRIDO);
    // Se anula el pago del recorrido anterior: la factura vuelve a deber.
    await ir(`/compras/proveedores/${proveedor}`);
    await pagina.getByRole("button", { name: "Anular" }).first().click();
    const anular = pagina.getByRole("dialog");
    await anular.getByLabel("Motivo").fill("Se cargó de más");
    await anular.getByRole("button", { name: "Anular" }).click();
    await pagina.getByRole("dialog").waitFor({ state: "detached" });

    await ir(`/compras/proveedores/${proveedor}`);
    await pagina.getByRole("button", { name: "Registrar anticipo" }).click();
    const anticipo = pagina.getByRole("dialog");
    await anticipo.getByLabel("Medio 1").selectOption({ label: "Transferencia" });
    await anticipo.getByLabel("Importe transferido 1").pressSequentially("400");
    await anticipo.getByRole("button", { name: "Guardar", exact: true }).click();
    await pagina.getByRole("dialog").waitFor({ state: "detached" });

    await ir(`/compras/proveedores/${proveedor}`);
    await pagina.getByRole("button", { name: "Aplicar anticipo" }).first().click();
    const hoja = pagina.getByRole("dialog");
    const aplicar = hoja.getByRole("button", { name: "Aplicar anticipo" });
    expect(await aplicar.isDisabled()).toBe(true);
    await hoja.getByLabel("¿Este pago es el del pedido PP-000001?").selectOption({ label: "No" });
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await aplicar.dblclick();
    await expect
      .poll(() =>
        contar(
          "select count(*) as n from respuesta_de_aplicacion_sobre_pedido where empresa_id = $1 and not es_del_pedido",
        ),
      )
      .toBe(1);
    await pagina.getByRole("dialog").waitFor({ state: "detached" });
    expect(vigilante.tomar()).toEqual([]);
  });

  it("detalle de un gasto pedido → «Aplicar anticipo»: también pregunta y no deja aplicar sin contestar", async () => {
    pagina = await contexto.newPage();
    vigilante = await vigilar(pagina, HOST_DEL_RECORRIDO);
    const c = mundo.mundo.dueno;
    const persona = (
      await c.query<{ persona_id: string }>(
        "select persona_id from membresia where empresa_id = $1 limit 1",
        [mundo.empresa],
      )
    ).rows[0]?.persona_id as string;
    await rubroDeBase(c, { empresa: mundo.empresa, persona }, "Electricidad");

    await ir("/compras/gastos/nuevo");
    await pagina.getByRole("combobox", { name: "Proveedor" }).pressSequentially("Distribuidora");
    await pagina.getByRole("option", { name: /Distribuidora Central/ }).click();
    await pagina.getByLabel("Tipo").selectOption("FACTURA_C");
    await pagina.getByLabel("Punto de venta").selectOption("5");
    await pagina.getByLabel("Número").fill("2001");
    await pagina.getByLabel("Fecha de la factura").fill("2026-11-22");
    await pagina.getByLabel("Rubro 1", { exact: true }).selectOption({ label: "Electricidad" });
    await pagina.getByLabel("Neto de la línea").pressSequentially("5000");
    await pagina.getByLabel("Total según la factura").pressSequentially("5000");
    await pagina.getByLabel("Casa central").pressSequentially("100");
    await pagina.getByRole("button", { name: "Guardar", exact: true }).click();
    await pagina.waitForURL(/\/compras\/gastos\/[0-9a-f-]{36}/);
    const gasto = pagina.url().split("?")[0]?.split("/").at(-1) ?? "";

    await ir(`/compras/proveedores/${proveedor}/pedir-pago`);
    await pagina.getByRole("checkbox", { name: /00005-00002001/ }).check();
    await pagina.getByRole("button", { name: /^Enviar/ }).click();
    await pagina.waitForURL(new RegExp(`/compras/proveedores/${proveedor}$`));

    await ir(`/compras/proveedores/${proveedor}`);
    await pagina.getByRole("button", { name: "Registrar anticipo" }).click();
    const anticipo = pagina.getByRole("dialog");
    await anticipo.getByLabel("Medio 1").selectOption({ label: "Transferencia" });
    await anticipo.getByLabel("Importe transferido 1").pressSequentially("300");
    await anticipo.getByRole("button", { name: "Guardar", exact: true }).click();
    await pagina.getByRole("dialog").waitFor({ state: "detached" });

    await ir(`/compras/gastos/${gasto}`);
    await pagina.getByRole("button", { name: "Aplicar anticipo" }).click();
    const hoja = pagina.getByRole("dialog");
    const aplicar = hoja.getByRole("button", { name: "Aplicar anticipo" });
    expect(await aplicar.isDisabled()).toBe(true);
    await hoja.getByLabel(/¿Este pago es el del pedido PP-/).selectOption({ label: "Sí" });
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await aplicar.dblclick();
    await expect
      .poll(() =>
        contar(
          "select count(*) as n from respuesta_de_aplicacion_sobre_pedido where empresa_id = $1 and es_del_pedido",
        ),
      )
      .toBe(1);
    await pagina.getByRole("dialog").waitFor({ state: "detached" });
    expect(vigilante.tomar()).toEqual([]);
  });

  it("sin destinatario: avisa, «Guardar» con DOBLE CLIC arma UN pedido sin correo; se baja en PDF y se marca enviado por otro medio una vez (DEC-COM-276)", async () => {
    const c = mundo.mundo.dueno;
    await c.query("begin");
    await c.query("set local session_replication_role = replica");
    await c.query("delete from destinatario_de_pedidos where empresa_id = $1", [mundo.empresa]);
    await c.query("commit");
    const sinCorreo = () =>
      contar(
        "select count(*) as n from pedido_de_pago where empresa_id = $1 and destinatario is null",
      );
    await ir("/compras/gastos/nuevo");
    await pagina.getByRole("combobox", { name: "Proveedor" }).pressSequentially("Distribuidora");
    await pagina.getByRole("option", { name: /Distribuidora Central/ }).click();
    await pagina.getByLabel("Tipo").selectOption("FACTURA_C");
    await pagina.getByLabel("Punto de venta").selectOption("5");
    await pagina.getByLabel("Número").fill("2003");
    await pagina.getByLabel("Fecha de la factura").fill("2026-11-20");
    await pagina.getByLabel("Rubro 1", { exact: true }).selectOption({ label: "Electricidad" });
    await pagina.getByLabel("Neto de la línea").pressSequentially("700");
    await pagina.getByLabel("Total según la factura").pressSequentially("700");
    await pagina.getByLabel("Casa central").pressSequentially("100");
    await pagina.getByRole("button", { name: "Guardar", exact: true }).click();
    await pagina.waitForURL(/\/compras\/gastos\/[0-9a-f-]{36}/);

    await ir(`/compras/proveedores/${proveedor}/pedir-pago`);
    await pagina.getByText("Falta el destinatario").waitFor();
    await pagina.getByRole("checkbox", { name: /00005-00002003/ }).check();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await pagina.getByRole("button", { name: "Guardar", exact: true }).dblclick();
    // Lleva al pedido, que es donde se baja y se marca.
    await pagina.waitForURL(/\/compras\/pedidos-de-pago\/[0-9a-f-]{36}$/);
    expect(await sinCorreo()).toBe(1);

    await pagina.getByText("No se envía por correo.").waitFor();
    // Se baja desde la propia página: el host del recorrido solo lo resuelve el navegador.
    const href = await pagina.getByRole("link", { name: "Descargar" }).getAttribute("href");
    const pdf = await pagina.evaluate(async (ruta) => {
      const r = await fetch(ruta);
      const inicio = new TextDecoder().decode((await r.arrayBuffer()).slice(0, 5));
      return { estado: r.status, tipo: r.headers.get("content-type"), inicio };
    }, href ?? "");
    expect(pdf).toEqual({ estado: 200, tipo: "application/pdf", inicio: "%PDF-" });
    await pagina.getByRole("button", { name: "Marcar enviado por otro medio" }).dblclick();
    await pagina.getByText("Enviado por otro medio", { exact: true }).waitFor();
    expect(
      await contar("select count(*) as n from envio_por_otro_medio where empresa_id = $1"),
    ).toBe(1);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("pedido frenado por un pago: detalle → «Actualizar el importe» viene con la factura elegida y un DOBLE CLIC deja el viejo anulado y UN pedido nuevo (DEC-COM-282)", async () => {
    pagina = await contexto.newPage();
    vigilante = await vigilar(pagina, HOST_DEL_RECORRIDO);
    const c = mundo.mundo.dueno;
    const viejo = (
      await c.query<{ id: string }>(
        "select id from pedido_de_pago where empresa_id = $1 and numero = 1",
        [mundo.empresa],
      )
    ).rows[0]?.id as string;
    // Lo que deja el trabajo del correo cuando hubo un pago después del pedido.
    await c.query(
      "insert into envio_de_pedido (empresa_id, pedido_id, intento, resultado, motivo) values ($1, $2, 1, 'FALLO_DEFINITIVO', 'Lo que se debe de una factura del pedido cambió antes de enviarse')",
      [mundo.empresa, viejo],
    );
    const antes = await contar("select count(*) as n from pedido_de_pago where empresa_id = $1");
    await ir(`/compras/pedidos-de-pago/${viejo}`);
    await pagina.getByRole("link", { name: "Actualizar el importe" }).click();
    await pagina.waitForURL(/\/pedir-pago\?actualiza=/);
    await ir(`/compras/proveedores/${proveedor}/pedir-pago?actualiza=${viejo}`);
    expect(await pagina.getByRole("checkbox").count()).toBe(1);
    expect(await pagina.getByRole("checkbox").isChecked()).toBe(true);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    // En un celular (390 y 360) y con letra 28, nada se sale de la pantalla.
    const tamano = pagina.viewportSize();
    for (const [ancho, letra] of [
      [390, "16px"],
      [360, "16px"],
      [360, "28px"],
    ] as const) {
      await pagina.setViewportSize({ width: ancho, height: 800 });
      const sobra = await pagina.evaluate<number>(`(() => {
        document.documentElement.style.fontSize = "${letra}";
        return document.documentElement.scrollWidth - document.documentElement.clientWidth;
      })()`);
      expect(sobra, `${String(ancho)} ${letra}`).toBeLessThanOrEqual(0);
    }
    await pagina.evaluate(`document.documentElement.style.fontSize = ""`);
    if (tamano !== null) await pagina.setViewportSize(tamano);
    // La factura tiene 30 MB de archivos: el primer intento avisa y se manda sin ellos.
    await pagina.getByRole("button", { name: "Guardar", exact: true }).click();
    await pagina.getByText(/^Los archivos de Distribuidora Central pesan más/).waitFor();
    await pagina.getByRole("button", { name: "Mandar sin archivos", exact: true }).dblclick();
    await pagina.waitForURL(/\/compras\/pedidos-de-pago\/[0-9a-f-]{36}$/);
    expect(await contar("select count(*) as n from pedido_de_pago where empresa_id = $1")).toBe(
      antes + 2,
    );
    expect(
      await contar(
        "select count(*) as n from pedido_de_pago where empresa_id = $1 and anula_a is not null",
      ),
    ).toBe(1);
    // La pestaña que quedó vieja no ofrece nada: dice que los datos cambiaron.
    await ir(`/compras/proveedores/${proveedor}/pedir-pago?actualiza=${viejo}`);
    await pagina.getByText(/^Los datos cambiaron/).waitFor();
    expect(await pagina.getByRole("checkbox").count()).toBe(0);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("sin el permiso de pedir pagos, la pantalla nombra el permiso que falta, también si se pierde con el formulario abierto (DEC-PAN-138)", async () => {
    pagina = await contexto.newPage();
    vigilante = await vigilar(pagina, HOST_DEL_RECORRIDO);
    await ir(`/compras/proveedores/${proveedor}/pedir-pago`);
    const c = mundo.mundo.dueno;
    await c.query("begin");
    await c.query("set local session_replication_role = replica");
    await c.query("update membresia set rol = 'OPERADOR' where empresa_id = $1", [mundo.empresa]);
    await c.query("commit");
    await ir(`/compras/proveedores/${proveedor}/pedir-pago`);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByText(/No tenés permiso.*pedi/i).waitFor();
    expect(vigilante.tomar()).toEqual([]);
  });
});
