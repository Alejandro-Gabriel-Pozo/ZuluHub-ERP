import { randomUUID } from "node:crypto";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";
import { abrirAreaDelMenu } from "./apoyo/menu";

/** «Respuestas a los pedidos de pago» en la app REAL: se llega desde el menú de Compras y, sin respuestas, dice «Sin resultados», sin romper en el navegador. */
const base = inject("baseDePruebas");

describe.skipIf(base === null)("recorrido de «Respuestas a los pedidos de pago»", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulosAdicionales: ["catalogo", "clientes", "compras"],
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

  it("se llega desde el menú de Compras y la lista vacía dice «Sin resultados»", async () => {
    await pagina.goto(`${mundo.url}/compras`);
    await pagina.waitForLoadState("networkidle");
    await abrirAreaDelMenu(pagina, "Compras");
    const entrada = pagina
      .getByRole("navigation", { name: "Navegación principal" })
      .getByRole("link", { name: "Respuestas a los pedidos de pago", exact: true });
    await entrada.waitFor();
    await entrada.click();
    await pagina.waitForURL("**/compras/pedidos-de-pago/respuestas");
    await pagina.getByRole("heading", { name: "Respuestas a los pedidos de pago" }).waitFor();
    await pagina.getByText("Sin resultados").waitFor();
    // Entrando directo por la dirección se ve lo mismo (en otra pestaña, sin navegaciones en vuelo).
    const otra = await contexto.newPage();
    await otra.goto(`${mundo.url}/compras/pedidos-de-pago/respuestas`);
    await otra.getByText("Sin resultados").waitFor();
    await otra.close();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("una respuesta con archivos: el guardado se ofrece para bajar (sin almacén lo dice) y el que tiene macros se explica", async () => {
    const c = mundo.mundo.dueno;
    const respuesta = randomUUID();
    // Lo que escribe el sistema al recibir un correo: se siembra sin el pedido (los disparadores quedan afuera).
    await c.query("set session_replication_role = replica");
    await c.query(
      `insert into respuesta_de_pedido (id, empresa_id, pedido_id, mensaje_externo, remitente, estado, recibida_en)
       values ($1, $2, $3, 'email_recorrido', 'pagos@ejemplo.test', 'SIN_ASIGNAR', now())`,
      [respuesta, mundo.empresa, randomUUID()],
    );
    await c.query(
      `insert into adjunto_de_respuesta (empresa_id, respuesta_id, id_externo, nombre, incrustado, resultado, tipo_de_contenido, tamano_en_bytes, huella_sha256, clave_del_objeto)
       values ($1::uuid, $2::uuid, 'a1', 'transferencia.pdf', false, 'GUARDADO', 'application/pdf', 10, repeat('0', 64), 'recibidos/' || $1::uuid::text || '/' || $2::uuid::text || '/' || repeat('0', 64))`,
      [mundo.empresa, respuesta],
    );
    await c.query(
      `insert into adjunto_de_respuesta (empresa_id, respuesta_id, id_externo, nombre, incrustado, resultado, motivo_de_rechazo)
       values ($1, $2, 'a2', 'retencion.docm', false, 'RECHAZADO', 'MACROS')`,
      [mundo.empresa, respuesta],
    );
    await c.query("set session_replication_role = origin");
    await pagina.goto(`${mundo.url}/compras/pedidos-de-pago/respuestas`);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByText("retencion.docm").waitFor();
    await pagina.getByText("Este archivo tiene macros", { exact: false }).waitFor();
    await pagina.getByRole("button", { name: "Descargar" }).click();
    await pagina.getByText("Los adjuntos no están disponibles", { exact: false }).waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(vigilante.tomar()).toEqual([]);
  });
});
