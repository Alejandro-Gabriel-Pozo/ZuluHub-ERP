import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { RUTA_DE_COBRAR_DEUDA } from "../../apps/web/ui/plantillas/cuenta-corriente/rutas-de-cuenta-corriente";
import { crearAsignacionDeBase, crearMembresiaDeBase } from "../integracion/fixtures-identidad";
import { ingresarEn, personaVinculada } from "../integracion/web-apoyo";
import { abrirElMenuLateral } from "./apoyo/menu";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { sembrarTicketsACuenta, type TicketsACuentaSembrados } from "./apoyo/tickets-a-cuenta";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";

/**
 * «COBRAR DEUDA» de punta a punta en la app REAL (DEC-CCL-030 a 032), como lo haría el OPERADOR (que no ve la cuenta corriente): menú → «Cobrar deuda» → buscar por nombre → marcar qué se paga →
 * cobrar una parte con DOBLE CLIC (un solo cobro) → cobrar el resto con un billete de más (vuelto, sin saldo a favor).
 */
const base = inject("baseDePruebas");

describe.skipIf(base === null)("recorrido de cuenta corriente: cobrar deuda", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;
  let sembrado: TicketsACuentaSembrados;

  const consulta = async <T extends Record<string, unknown>>(texto: string, p: unknown[] = []) =>
    (await mundo.mundo.dueno.query<T>(texto, p)).rows;
  const contar = async (texto: string, p: unknown[]) =>
    Number((await consulta<{ n: string }>(texto, p))[0]?.n);
  const pendientes = async () =>
    (
      await consulta<{ p: string }>(
        `select (s.tope - s.importe_imputado)::text as p from saldo_de_asiento s join asiento_de_saldo a on a.id = s.asiento_id
         where a.parte_id = $1 and a.origen_tipo = 'ventas.ticket' order by a.registrado_en`,
        [sembrado.clienteId],
      )
    ).map((f) => f.p);
  const ingresos = () =>
    contar("select count(*)::text as n from movimiento_de_dinero where empresa_id = $1", [
      mundo.empresa,
    ]);

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulos: [
        "facturacion",
        "catalogo",
        "caja",
        "cierre",
        "ventas",
        "clientes",
        "cuenta_corriente",
      ],
      activarModulosEnDesarrollo: true,
    });
    sembrado = await sembrarTicketsACuenta(mundo, { precio: "1000.00", cantidad: 2 });
    // Desde acá, la persona del recorrido es OPERADOR de la sucursal.
    const sucursal = (
      await consulta<{ id: string }>("select id from sucursal where empresa_id = $1 limit 1", [
        mundo.empresa,
      ])
    )[0]?.id as string;
    const persona = (
      await consulta<{ persona_id: string }>(
        "select persona_id from membresia where empresa_id = $1 limit 1",
        [mundo.empresa],
      )
    )[0]?.persona_id as string;
    const c = mundo.mundo.dueno;
    await c.query("begin");
    await c.query("set local session_replication_role = replica");
    await c.query(
      "update membresia set rol = 'OPERADOR' where empresa_id = $1 and persona_id = $2",
      [mundo.empresa, persona],
    );
    await c.query("commit");
    await crearAsignacionDeBase(c, mundo.empresa, persona, sucursal);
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

  const abrirLaDeuda = async () => {
    await pagina.getByRole("searchbox", { name: "Buscar cliente" }).fill("agencia");
    await pagina.getByRole("button", { name: "Buscar", exact: true }).click();
    await pagina.getByRole("link", { name: sembrado.clienteNombre, exact: true }).click();
    await pagina.getByText("Total que debe", { exact: true }).waitFor();
    await pagina.waitForLoadState("networkidle");
  };

  it("del menú a la deuda: marca cuál paga, cobra una parte con doble clic y después el resto con vuelto", async () => {
    await pagina.goto(`${mundo.url}/`);
    await pagina.waitForLoadState("networkidle");
    await abrirElMenuLateral(pagina);
    const entrada = pagina
      .getByRole("navigation", { name: "Navegación principal" })
      .locator(`a[href="${RUTA_DE_COBRAR_DEUDA}"]`);
    await entrada.waitFor({ state: "attached" });
    expect((await entrada.textContent())?.trim()).toBe("Cobrar deuda");
    await entrada.dispatchEvent("click");
    await pagina.waitForURL(/\/caja\/cobrar-deuda$/);
    await abrirLaDeuda();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);

    // Arranca marcada la más antigua; se cambia por la segunda.
    const marcas = pagina.getByRole("checkbox");
    expect(await marcas.count()).toBe(2);
    expect([await marcas.nth(0).isChecked(), await marcas.nth(1).isChecked()]).toEqual([
      true,
      false,
    ]);
    await marcas.nth(0).uncheck();
    await marcas.nth(1).check();
    await pagina.getByRole("textbox", { name: "Importe" }).fill("1500");
    const antes = await ingresos();
    await pagina.getByRole("button", { name: "Cobrar $ 1.500,00", exact: true }).dblclick();
    await pagina.getByText("Cobro registrado", { exact: true }).waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(await ingresos()).toBe(antes + 1);
    expect(await pendientes()).toEqual(["500.00", "0.00"]);

    // El resto, con $600 en efectivo: se cobran $500 y $100 son vuelto.
    await pagina.getByRole("link", { name: "Cobrar deuda", exact: true }).last().click();
    await pagina.waitForURL(/\/caja\/cobrar-deuda$/);
    await abrirLaDeuda();
    await pagina.getByRole("textbox", { name: "Importe" }).fill("600");
    await pagina.getByText("$ 100,00", { exact: true }).waitFor();
    await pagina.getByRole("button", { name: "Cobrar $ 500,00", exact: true }).click();
    await pagina.getByRole("button", { name: "Sí, cobrar", exact: true }).click();
    await pagina.getByText("Cobro registrado", { exact: true }).waitFor();
    expect(await ingresos()).toBe(antes + 2);
    expect(await pendientes()).toEqual(["0.00", "0.00"]);
    expect(
      await contar(
        "select count(*)::text as n from asiento_de_saldo where parte_id = $1 and clase = 'CREDITO_A_FAVOR'",
        [sembrado.clienteId],
      ),
    ).toBe(0);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("corte de red: si el cobro había entrado lo muestra al volver y no cobra dos veces; si no había entrado, se cobra una sola vez aunque cambie lo marcado", async () => {
    await sembrarTicketsACuenta(mundo, {
      precio: "1000.00",
      cantidad: 2,
      mismoCliente: { clienteId: sembrado.clienteId, clienteNombre: sembrado.clienteNombre },
    });
    const antes = await ingresos();
    await pagina.goto(`${mundo.url}${RUTA_DE_COBRAR_DEUDA}`);
    await pagina.waitForLoadState("networkidle");
    await abrirLaDeuda();
    const hoja = pagina.url();

    // El pedido LLEGA al servidor y se procesa, pero la respuesta se pierde; después no hay red para preguntar. Se corta en el `fetch` de la página, después de que el servidor contestó.
    // Va como texto: corre en la página, y las pruebas se compilan sin los tipos del navegador.
    await pagina.evaluate(`(() => {
      const original = window.fetch;
      let cortado = false;
      window.fetch = async (...argumentos) => {
        if (cortado) throw new TypeError("corte de red");
        const respuesta = await original(...argumentos);
        const cuerpo = argumentos[1]?.body;
        if (typeof cuerpo === "string" && cuerpo.includes('"cobros"')) {
          await respuesta.text();
          cortado = true;
          throw new TypeError("corte de red");
        }
        return respuesta;
      };
    })()`);
    await pagina.getByRole("textbox", { name: "Importe" }).fill("300");
    await pagina.getByRole("button", { name: "Cobrar $ 300,00", exact: true }).click();
    await pagina.getByRole("button", { name: "Sí, cobrar", exact: true }).click();
    await expect.poll(ingresos).toBe(antes + 1);
    expect(
      await pagina.getByRole("button", { name: "Cobrar $ 300,00", exact: true }).isDisabled(),
    ).toBe(true);
    // La persona recarga: la pantalla pregunta primero y muestra el cobro que ya entró.
    await pagina.goto(hoja);
    await pagina.getByText("Cobro registrado", { exact: true }).waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(await ingresos()).toBe(antes + 1);

    // Ahora el pedido NO llega: se pregunta, no había entrado, se cambia lo marcado y se cobra una vez.
    await pagina.goto(hoja);
    await pagina.waitForLoadState("networkidle");
    let primera = true;
    await pagina.route("**/caja/cobrar-deuda/**", async (ruta) => {
      const pedido = ruta.request();
      if (primera && (pedido.postData() ?? "").includes('"cobros"')) {
        primera = false;
        return ruta.abort();
      }
      return ruta.continue();
    });
    await pagina.getByRole("textbox", { name: "Importe" }).fill("200");
    const cobrar = pagina.getByRole("button", { name: "Cobrar $ 200,00", exact: true });
    await cobrar.click();
    await pagina.getByRole("button", { name: "Sí, cobrar", exact: true }).click();
    await expect.poll(() => primera).toBe(false);
    await expect.poll(() => cobrar.isEnabled()).toBe(true);
    await pagina
      .getByText("Todavía no figura el cobro. Volvé a tocar “Cobrar”", { exact: false })
      .waitFor();
    expect(await ingresos()).toBe(antes + 1);
    await pagina.getByRole("checkbox").nth(1).check();
    await cobrar.click();
    await pagina.getByRole("button", { name: "Sí, cobrar", exact: true }).click();
    await pagina.getByText("Cobro registrado", { exact: true }).waitFor();
    expect(await ingresos()).toBe(antes + 2);
    await pagina.unroute("**/caja/cobrar-deuda/**");
    // Los cortes provocados dejan errores de red en la consola: son los buscados.
    vigilante.tomar();
  });

  it("aviso de cobro reciente y dos usuarios en el mismo navegador: el intento sin respuesta de uno no lo ve ni lo reintenta el otro", async () => {
    await sembrarTicketsACuenta(mundo, {
      precio: "1000.00",
      cantidad: 1,
      mismoCliente: { clienteId: sembrado.clienteId, clienteNombre: sembrado.clienteNombre },
    });
    const antes = await ingresos();
    await pagina.goto(`${mundo.url}${RUTA_DE_COBRAR_DEUDA}`);
    await pagina.waitForLoadState("networkidle");
    await abrirLaDeuda();
    const hoja = pagina.url();

    // Al cliente se le cobró recién (los pasos anteriores): avisa, «No, volver» no cobra.
    await pagina.getByRole("textbox", { name: "Importe" }).fill("100");
    await pagina.getByRole("button", { name: "Cobrar $ 100,00", exact: true }).click();
    await pagina.getByText("¿Es otro pago?", { exact: false }).waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await pagina.getByRole("button", { name: "No, volver", exact: true }).click();
    expect(await ingresos()).toBe(antes);

    // «Sí, cobrar» con la red cortada antes de llegar: queda un intento sin respuesta guardado en el dispositivo.
    await pagina.route("**/caja/cobrar-deuda/**", async (ruta) => {
      const cuerpo = ruta.request().postData() ?? "";
      if (cuerpo.includes('"cobros"') || cuerpo.includes('"claveIdempotencia"')) {
        return ruta.abort();
      }
      return ruta.continue();
    });
    await pagina.getByRole("button", { name: "Cobrar $ 100,00", exact: true }).click();
    await pagina.getByRole("button", { name: "Sí, cobrar", exact: true }).click();
    const guardadas = () =>
      pagina.evaluate<[string, string][]>(`Object.entries({ ...localStorage })`);
    await expect.poll(async () => (await guardadas()).length).toBe(1);
    const [nombreDeLaClave, clave] = (await guardadas())[0] as [string, string];
    // Solo identificadores opacos y la clave: ni nombre, ni correo, ni datos del cliente.
    expect(nombreDeLaClave).toMatch(
      /^pedernal:intento-de-cobro:[0-9a-f-]{36}:[0-9a-f-]{36}:[0-9a-f-]{36}$/,
    );
    expect(clave).toMatch(/^[0-9a-f-]{36}$/);
    await pagina.unroute("**/caja/cobrar-deuda/**");
    expect(await ingresos()).toBe(antes);

    // Entra OTRA persona en el mismo navegador.
    const otra = await ingresarEn(mundo.mundo, HOST_DEL_RECORRIDO);
    const segunda = await personaVinculada(mundo.mundo, otra.sesion);
    await crearMembresiaDeBase(mundo.mundo.dueno, mundo.empresa, segunda, "OPERADOR");
    const sucursal = (
      await consulta<{ id: string }>("select id from sucursal where empresa_id = $1 limit 1", [
        mundo.empresa,
      ])
    )[0]?.id as string;
    await crearAsignacionDeBase(mundo.mundo.dueno, mundo.empresa, segunda, sucursal);
    const elegida = (await contexto.cookies()).find((c) => c.name === "pd_empresa");
    await contexto.clearCookies();
    await contexto.addCookies([
      ...otra.navegador.cookiesDe(HOST_DEL_RECORRIDO).map((c) => ({
        name: c.nombre,
        value: c.valor,
        domain: HOST_DEL_RECORRIDO,
        path: "/" as const,
        httpOnly: true as const,
        secure: true as const,
      })),
      ...(elegida === undefined ? [] : [elegida]),
    ]);
    const preguntas: string[] = [];
    pagina.on("request", (pedido) => {
      if ((pedido.postData() ?? "").includes(clave)) preguntas.push(pedido.url());
    });
    await pagina.goto(hoja);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByText("Total que debe", { exact: true }).waitFor();
    expect(await pagina.getByText("Cobro registrado", { exact: true }).count()).toBe(0);
    await pagina.getByRole("textbox", { name: "Importe" }).fill("50");
    await pagina.getByRole("button", { name: "Cobrar $ 50,00", exact: true }).click();
    await pagina.getByRole("button", { name: "Sí, cobrar", exact: true }).click();
    await pagina.getByText("Cobro registrado", { exact: true }).waitFor();
    expect(preguntas).toEqual([]);
    expect(await ingresos()).toBe(antes + 1);
    // El intento de la primera persona sigue guardado, sin tocar.
    expect(await guardadas()).toEqual([[nombreDeLaClave, clave]]);
    vigilante.tomar();
  });
});
