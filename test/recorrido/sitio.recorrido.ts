import { randomBytes, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium, type Browser, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { cartaDeBase } from "../integracion/carta-publica-apoyo";
import { crearDominio, crearDominioDeEmpresa } from "../integracion/marcas-apoyo";
import { cuitUnico, nombreUnico } from "../integracion/unicos";
import { esperarLaAccion } from "./apoyo/accion";
import { levantarFachadaHttps, type FachadaHttps } from "./apoyo/fachada-https";
import { abrirElMenuLateral } from "./apoyo/menu";
import { armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import {
  levantarProveedorDeImagenesSimulado,
  type ProveedorDeImagenesSimulado,
} from "./apoyo/proveedor-de-imagenes-simulado";
import { violacionesGravesDeAxe } from "./apoyo/vigilante";

/**
 * EL SITIO DE LA EMPRESA de punta a punta en la app REAL: el gerente entra por el menú («Sitio»), carga título y texto, guarda con doble toque (un sitio, una auditoría),
 * ve que todavía no está publicado (el host responde la página neutra), lo publica y lo ve en su dominio con la grilla de tarjetas del portal; otra empresa en otro
 * dominio no muestra nada de la primera; sin JavaScript se lee igual; al dejar de publicarlo vuelve la neutra. Con `PEDERNAL_CAPTURAS` deja las capturas en esa carpeta.
 */
const base = inject("baseDePruebas");
const HOST_A = "sitio.posada.localhost";
const HOST_B = "sitio.otra.localhost";
const HOST_DE_CARTA = "carta.posada.localhost";
/** La ruta que la app le pide al proveedor por la foto de la tarjeta. */
const FOTO = "/mi-cuenta/image/upload/c_fill,ar_4:3,w_480,f_webp,q_80/v1700000000/sitio/frente.jpg";
const CAPTURAS = process.env["PEDERNAL_CAPTURAS"] ?? "";

describe.skipIf(base === null)("recorrido del sitio de la empresa", () => {
  const tipo = randomUUID();
  const habitacion = randomUUID();
  let mundo: MundoDelRecorrido;
  let proveedor: ProveedorDeImagenesSimulado;
  let fachadaA: FachadaHttps;
  let fachadaB: FachadaHttps;
  let navegador: Browser;

  const capturar = async (pagina: Page, nombre: string): Promise<void> => {
    if (CAPTURAS === "") return;
    mkdirSync(CAPTURAS, { recursive: true });
    await pagina.screenshot({ path: join(CAPTURAS, `${nombre}.png`), fullPage: true });
  };
  const visitar = async (
    url: string,
    ancho: number,
    javaScriptEnabled = true,
  ): Promise<{ pagina: Page; estado: number | undefined }> => {
    const contexto = await navegador.newContext({
      ignoreHTTPSErrors: true,
      javaScriptEnabled,
      viewport: { width: ancho, height: 800 },
      deviceScaleFactor: 2,
    });
    const pagina = await contexto.newPage();
    const respuesta = await pagina.goto(url);
    return { pagina, estado: respuesta?.status() };
  };
  /** 390 y 360 con letra de 16, 28 y 34: sin corrimiento lateral (medido contra el ancho pedido) y sin violaciones graves de axe. */
  const medir = async (pagina: Page, donde: string): Promise<void> => {
    for (const ancho of [390, 360]) {
      for (const letra of [16, 28, 34]) {
        await pagina.setViewportSize({ width: ancho, height: 800 });
        await pagina.evaluate(`document.documentElement.style.fontSize = "${String(letra)}px"`);
        expect(
          await pagina.evaluate("document.documentElement.scrollWidth"),
          `${donde} ${String(ancho)}px, letra ${String(letra)}`,
        ).toBeLessThanOrEqual(ancho);
        expect(await violacionesGravesDeAxe(pagina), `${donde} ${String(letra)}`).toEqual([]);
        if (ancho === 360 && letra === 28) await capturar(pagina, `${donde}-360-letra-28`);
      }
    }
    await pagina.evaluate(`document.documentElement.style.fontSize = ""`);
    await pagina.setViewportSize({ width: 390, height: 844 });
  };
  /** La persona del recorrido pasa a un rol propio con exactamente esas acciones. */
  const conRolPropio = async (nombre: string, acciones: readonly string[]): Promise<void> => {
    const c = mundo.mundo.dueno;
    const { persona_id: persona } = (
      await c.query<{ persona_id: string }>(
        "select persona_id from membresia where empresa_id = $1 limit 1",
        [mundo.empresa],
      )
    ).rows[0] as { persona_id: string };
    const rol = randomUUID();
    await c.query("begin");
    await c.query("set local session_replication_role = replica");
    await c.query(
      "insert into rol_de_empresa (id, empresa_id, nombre, nombre_clave) values ($1, $2, $3, lower($3))",
      [rol, mundo.empresa, nombre],
    );
    await c.query(
      "insert into version_de_rol (empresa_id, rol_id, numero, acciones, creado_por, creado_en) values ($1, $2, 1, $3::text[], $4, now())",
      [mundo.empresa, rol, acciones, persona],
    );
    await c.query(
      "insert into asignacion_sucursal (empresa_id, persona_id, sucursal_id) select $1, $2, id from sucursal where empresa_id = $1 on conflict do nothing",
      [mundo.empresa, persona],
    );
    await c.query(
      "update membresia set rol = 'PROPIO', rol_propio_id = $3 where empresa_id = $1 and persona_id = $2",
      [mundo.empresa, persona, rol],
    );
    await c.query("commit");
  };
  const contar = async (consulta: string): Promise<number> =>
    (await mundo.mundo.dueno.query(consulta, [mundo.empresa])).rowCount ?? 0;

  beforeAll(async () => {
    if (base === null) return;
    proveedor = await levantarProveedorDeImagenesSimulado();
    mundo = await armarMundoDelRecorrido(base, {
      modulosAdicionales: ["catalogo", "vidriera", "administracion", "reservas"],
      perillas: { vidriera_por_qr: { tipo: "INTERRUPTOR", encendida: true } },
      activarModulosEnDesarrollo: true,
      proveedorDeImagenes: proveedor.puerto,
    });
    const dueno = mundo.mundo.dueno;
    await crearDominio(dueno, mundo.mundo.marcaA, {
      host: HOST_DE_CARTA,
      superficie: "CARTA",
      canonico: true,
    });
    await crearDominioDeEmpresa(dueno, mundo.empresa, { host: HOST_A, superficie: "SITIO" });

    // El portal de la empresa: de sus tarjetas salen las sucursales del sitio.
    const sucursal = (
      await dueno.query<{ id: string }>("select id from sucursal where empresa_id = $1 limit 1", [
        mundo.empresa,
      ])
    ).rows[0]?.id as string;
    await cartaDeBase(dueno, mundo.empresa, sucursal, { nombre: "Casa central" });
    const portal = (
      await dueno.query<{ id: string }>(
        "insert into portal_de_empresa (empresa_id, codigo) values ($1, $2) returning id",
        [mundo.empresa, randomBytes(16).toString("base64url")],
      )
    ).rows[0]?.id as string;
    await dueno.query(
      `insert into portal_tarjeta (portal_id, sucursal_id, empresa_id, orden, nombre, telefono, foto_proveedor, foto_cuenta, foto_id_publico, foto_version, foto_extension)
       values ($1, $2, $3, 0, 'Casa central', '299123456', 'CLOUDINARY', 'mi-cuenta', 'sitio/frente', '1700000000', 'jpg')`,
      [portal, sucursal, mundo.empresa],
    );
    await dueno.query(
      `insert into cuenta_de_imagen_declarada (empresa_id, proveedor, cuenta, clave_idempotencia, huella, declarada_por)
       values ($1, 'CLOUDINARY', 'mi-cuenta', $2, $3, (select id from persona limit 1))`,
      [mundo.empresa, randomBytes(16).toString("base64url"), "a".repeat(64)],
    );
    proveedor.servir(FOTO);

    // Un tipo de habitación con una habitación activa en esa sucursal (lo carga Reservas).
    const persona = "(select id from persona limit 1)";
    await dueno.query("begin");
    await dueno.query("set local session_replication_role = replica");
    await dueno.query(
      `insert into categoria_de_recurso (id, empresa_id, sucursal_id, nombre, encuadre, creada_en, creada_por) values ($1, $2, $3, 'Cabaña', 'HOSPEDAJE', now(), ${persona})`,
      [tipo, mundo.empresa, sucursal],
    );
    await dueno.query(
      `insert into capacidad_de_categoria (empresa_id, categoria_id, vigente_desde, maximo_adultos, maximo_menores, plazas, plazas_en_cama_compartida, maximo_camas_extra, maximo_cunas, cargada_en, cargada_por)
       values ($1, $2, '2026-01-01', 4, 0, 4, 0, 0, 0, now(), ${persona})`,
      [mundo.empresa, tipo],
    );
    await dueno.query(
      `insert into recurso (id, empresa_id, sucursal_id, nombre, activo_desde, creado_por, dado_de_alta_en) values ($1, $2, $3, 'Habitación 101', '2026-01-01', ${persona}, now())`,
      [habitacion, mundo.empresa, sucursal],
    );
    await dueno.query(
      `insert into categoria_del_recurso (empresa_id, sucursal_id, recurso_id, categoria_id, vigente_desde, asignada_en, asignada_por) values ($1, $2, $3, $4, '2026-01-01', now(), ${persona})`,
      [mundo.empresa, sucursal, habitacion, tipo],
    );
    await dueno.query("commit");

    // Otra empresa, en otro dominio, con su sitio ya publicado.
    const otra = (
      await dueno.query<{ id: string }>(
        `insert into empresa (tenant_id, cuit, razon_social, estado)
         select tenant_id, $2, $3, 'ACTIVE' from empresa where id = $1 returning id`,
        [mundo.empresa, cuitUnico(), nombreUnico("otra")],
      )
    ).rows[0]?.id as string;
    await dueno.query(
      "insert into modulo_de_empresa (empresa_id, modulo) values ($1, 'vidriera')",
      [otra],
    );
    await dueno.query(
      "insert into sitio_de_empresa (empresa_id, titulo, publicado, creado_por) values ($1, 'Hostería del Cerro', true, (select id from persona limit 1))",
      [otra],
    );
    await crearDominioDeEmpresa(dueno, otra, { host: HOST_B, superficie: "SITIO" });

    fachadaA = await levantarFachadaHttps(HOST_A, mundo.app.puerto);
    fachadaB = await levantarFachadaHttps(HOST_B, mundo.app.puerto);
    const ejecutable = process.env["PEDERNAL_NAVEGADOR"];
    navegador = await chromium.launch({
      ...(ejecutable === undefined || ejecutable === "" ? {} : { executablePath: ejecutable }),
      args: ["--no-proxy-server"],
    });
  });
  afterAll(async () => {
    await navegador?.close();
    await fachadaA?.cerrar();
    await fachadaB?.cerrar();
    await mundo?.cerrar();
    await proveedor?.cerrar();
  });

  it("del menú al sitio público: guardar, publicar, verlo, no mezclar empresas y apagarlo", async () => {
    if (base === null) return;
    const urlA = `https://${HOST_A}:${String(fachadaA.puerto)}/`;
    const urlB = `https://${HOST_B}:${String(fachadaB.puerto)}/`;
    const contexto = await navegador.newContext({
      ignoreHTTPSErrors: true,
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
    });
    await contexto.addCookies([...mundo.cookies]);
    const pagina = await contexto.newPage();
    await pagina.goto(`${mundo.url}/`);
    const menu = await abrirElMenuLateral(pagina);
    const entrada = menu.locator('a[href="/catalogo/sitio"]');
    await entrada.waitFor({ state: "attached" });
    await entrada.dispatchEvent("click");
    await pagina.waitForURL(/\/catalogo\/sitio$/);

    await pagina.getByLabel("Título del sitio").fill("Posada del Río");
    await pagina.getByLabel("Título de las sucursales").fill("Nuestras casas");
    await pagina
      .getByLabel("Texto", { exact: true })
      .fill("Tres lugares, una misma manera de recibir.\n\nCiudad, costa y montaña.");
    await capturar(pagina, "1-editor-sin-guardar");
    await esperarLaAccion(pagina, () => pagina.getByRole("button", { name: "Guardar" }).dblclick());
    await expect.poll(() => contar("select 1 from sitio_de_empresa where empresa_id = $1")).toBe(1);
    expect(
      await contar(
        "select 1 from auditoria_empresa where empresa_id = $1 and accion = 'SITIO_CREADO'",
      ),
    ).toBe(1);
    await pagina.getByText("No publicado", { exact: true }).waitFor();

    // Guardado pero sin publicar: el dominio responde la página neutra.
    const apagado = await visitar(urlA, 390);
    expect(apagado.estado).toBe(404);
    expect(await apagado.pagina.content()).not.toContain("Posada del Río");
    await capturar(apagado.pagina, "2-apagado-neutra");

    // Con algo sin guardar no se publica (saldría lo anterior): lo dice y apaga el botón.
    const publicar = pagina.getByRole("button", { name: "Publicar el sitio" });
    await pagina.getByLabel("Título del sitio").fill("Posada del Río, sin guardar");
    await pagina.getByText("Para publicar, primero guardá los cambios.").waitFor();
    expect(await publicar.isDisabled()).toBe(true);
    await capturar(pagina, "14-sin-guardar-no-publica");
    await pagina.getByLabel("Título del sitio").fill("Posada del Río");
    await pagina.getByLabel("Título del sitio").fill("hola@posada.com");
    await pagina.getByText("No se puede usar: @").waitFor();
    await pagina.getByLabel("Título del sitio").fill("Posada del Río");
    const campoDeTexto = pagina.getByLabel("Texto", { exact: true });
    const escrito = await campoDeTexto.inputValue();
    await campoDeTexto.fill("<b>Hola</b>");
    await pagina.getByText("No se puede usar: <").waitFor();
    expect(await pagina.getByRole("button", { name: "Guardar" }).isDisabled()).toBe(true);
    await capturar(pagina, "15-signo-que-no-sirve");
    await campoDeTexto.fill("raro\u200Bcero");
    await pagina.getByText("Hay un carácter invisible en «Texto»").waitFor();
    await capturar(pagina, "18-caracter-invisible");
    // Pasado de largo dice cuánto, no «signo o largo».
    await campoDeTexto.fill("a".repeat(1501));
    await pagina.getByText("«Texto» tiene 1501 letras; el máximo es 1500.").waitFor();
    expect(await pagina.getByRole("button", { name: "Guardar" }).isDisabled()).toBe(true);
    await capturar(pagina, "21-demasiado-largo");
    // Justo en el tope se guarda entero, también por la app real.
    for (const largo of ["a".repeat(1500), "🌲".repeat(1500)]) {
      await campoDeTexto.fill(largo);
      await esperarLaAccion(pagina, () => pagina.getByRole("button", { name: "Guardar" }).click());
      await expect
        .poll(
          async () =>
            (
              await mundo.mundo.dueno.query<{ texto: string }>(
                "select texto from sitio_de_empresa where empresa_id = $1",
                [mundo.empresa],
              )
            ).rows[0]?.texto,
        )
        .toBe(largo);
    }
    // El mail, las comillas, las viñetas y los emojis van y vuelven: se guardan y se leen igual afuera.
    const libre =
      "Escribinos: hola@posada.com\n“Volver” — siempre\n- Desayuno\n• Pileta… 🌲👨‍👩‍👧 1️⃣\n+54 299 123456";
    // La tabulación que llega al pegar no molesta: se guarda como un espacio.
    await campoDeTexto.fill(libre.replace("hola@", "\thola@").replace(": \t", ":\t"));
    await esperarLaAccion(pagina, () => pagina.getByRole("button", { name: "Guardar" }).click());
    await expect
      .poll(
        async () =>
          (
            await mundo.mundo.dueno.query<{ texto: string }>(
              "select texto from sitio_de_empresa where empresa_id = $1",
              [mundo.empresa],
            )
          ).rows[0]?.texto,
      )
      .toBe(libre);
    await esperarLaAccion(pagina, () => publicar.click());
    const conSignos = await visitar(urlA, 390);
    for (const renglon of libre.split("\n"))
      await conSignos.pagina.getByText(renglon, { exact: false }).waitFor();
    await capturar(conSignos.pagina, "16-sitio-con-signos");
    await esperarLaAccion(pagina, () =>
      pagina.getByRole("button", { name: "Dejar de publicar" }).click(),
    );
    await campoDeTexto.fill(escrito);
    await esperarLaAccion(pagina, () => pagina.getByRole("button", { name: "Guardar" }).click());

    await esperarLaAccion(pagina, () => publicar.click());
    await pagina.getByText("Publicado", { exact: true }).waitFor();
    await capturar(pagina, "3-editor-publicado");

    for (const [ancho, nombre] of [
      [390, "4-sitio-celular"],
      [360, "5-sitio-360"],
      [1280, "6-sitio-escritorio"],
    ] as const) {
      const { pagina: sitio, estado } = await visitar(urlA, ancho);
      expect(estado).toBe(200);
      expect(await sitio.locator("h1").allTextContents()).toEqual(["Posada del Río"]);
      await sitio.getByRole("heading", { name: "Nuestras casas" }).waitFor();
      expect(await sitio.locator('a[href="tel:299123456"]').count()).toBe(1);
      expect(
        await sitio
          .getByRole("link", { name: "Ver la carta de Casa central" })
          .getAttribute("href"),
      ).toMatch(new RegExp(`^https://${HOST_DE_CARTA.replaceAll(".", "\\.")}/`));
      await expect
        .poll(() => sitio.evaluate("document.querySelector('img').naturalWidth"))
        .toBeGreaterThan(0);
      // El documento no es más ancho que la pantalla pedida: sin corrimiento lateral.
      expect(await sitio.evaluate("document.documentElement.scrollWidth")).toBeLessThanOrEqual(
        ancho,
      );
      expect(await sitio.content()).not.toContain("Hostería del Cerro");
      await capturar(sitio, nombre);
    }

    // Los tipos de habitación nacen apagados: la página es la neutra hasta prenderlos.
    expect((await visitar(`${urlA}alojamiento`, 390)).estado).toBe(404);
    await esperarLaAccion(pagina, () =>
      pagina.getByRole("button", { name: "Mostrar tipos de habitación" }).click(),
    );
    await pagina.getByRole("button", { name: "Dejar de mostrar tipos de habitación" }).waitFor();
    const conEnlace = await visitar(urlA, 390);
    await conEnlace.pagina.getByRole("link", { name: "Ver alojamiento" }).click();
    await conEnlace.pagina.getByRole("heading", { name: "Alojamiento" }).waitFor();
    await conEnlace.pagina.getByText("Hasta 4 personas").waitFor();
    const html = await conEnlace.pagina.content();
    for (const interno of [habitacion, tipo, "Habitación 101"]) expect(html).not.toContain(interno);
    await capturar(conEnlace.pagina, "12-alojamiento");
    await medir(conEnlace.pagina, "alojamiento");

    const publico = await visitar(urlA, 390);
    await medir(publico.pagina, "sitio");
    await medir(pagina, "editor");

    // Dos personas: la segunda pestaña guarda sobre lo viejo, conserva lo escrito, ve lo que quedó y puede volver a guardar sin recargar.
    const otra = await contexto.newPage();
    await otra.goto(pagina.url());
    await pagina.getByLabel("Título del sitio").fill("Posada del Río y del Cerro");
    await esperarLaAccion(pagina, () => pagina.getByRole("button", { name: "Guardar" }).click());
    await otra.getByLabel("Título del sitio").fill("Posada de la Costa");
    await esperarLaAccion(otra, () => otra.getByRole("button", { name: "Guardar" }).click());
    await otra.getByText("Lo que está guardado ahora").waitFor();
    await otra.getByText("Posada del Río y del Cerro", { exact: true }).waitFor();
    expect(await otra.getByLabel("Título del sitio").inputValue()).toBe("Posada de la Costa");
    await capturar(otra, "8-dos-personas-aviso");
    await esperarLaAccion(otra, () => otra.getByRole("button", { name: "Guardar" }).click());
    await expect
      .poll(
        async () =>
          (
            await mundo.mundo.dueno.query<{ titulo: string }>(
              "select titulo from sitio_de_empresa where empresa_id = $1",
              [mundo.empresa],
            )
          ).rows[0]?.titulo,
      )
      .toBe("Posada de la Costa");
    await pagina.reload();

    // Lo de otra persona no se pisa aunque esta pantalla haya quedado vieja y lo primero que se toque sea otro botón.
    await otra.reload();
    const textoDeB = "Lo escribió otra persona, y tiene que quedar.";
    await otra.getByLabel("Texto", { exact: true }).fill(textoDeB);
    await esperarLaAccion(otra, () => otra.getByRole("button", { name: "Guardar" }).click());
    await esperarLaAccion(pagina, () =>
      pagina.getByRole("button", { name: "Dejar de mostrar tipos de habitación" }).click(),
    );
    // Un solo aviso, con salida, y sin mandar a actualizar (eso borraría lo escrito); no se cambió nada.
    await pagina.getByText("Otra persona cambió el sitio y no se hizo nada.").waitFor();
    expect(await pagina.getByText("Actualizá la pantalla", { exact: false }).count()).toBe(0);
    expect(
      await contar("select 1 from sitio_de_empresa where empresa_id = $1 and mostrar_alojamiento"),
    ).toBe(1);
    await capturar(pagina, "19-choque-desde-otro-boton");
    await expect
      .poll(() => pagina.getByLabel("Texto", { exact: true }).inputValue())
      .toBe(textoDeB);
    // Con un borrador propio que choca: el mismo y único aviso junto al botón, lo guardado al lado y el borrador intacto.
    await otra.reload();
    await otra.getByLabel("Título del sitio").fill("Posada de B");
    await pagina.getByLabel("Título del sitio").fill("Posada de A");
    await esperarLaAccion(otra, () => otra.getByRole("button", { name: "Guardar" }).click());
    await esperarLaAccion(pagina, () =>
      pagina.getByRole("button", { name: "Dejar de mostrar tipos de habitación" }).click(),
    );
    await pagina.getByText("Lo que está guardado ahora").waitFor();
    await pagina.getByText("Posada de B", { exact: true }).waitFor();
    expect(await pagina.locator("main").getByRole("alert").count()).toBe(1);
    expect(await pagina.getByLabel("Título del sitio").inputValue()).toBe("Posada de A");
    await capturar(pagina, "20-choque-con-borrador");
    // Volver a tocar, ya con lo nuevo a la vista, sí lo hace y el aviso se va.
    await esperarLaAccion(pagina, () =>
      pagina.getByRole("button", { name: "Dejar de mostrar tipos de habitación" }).click(),
    );
    await pagina.getByRole("button", { name: "Mostrar tipos de habitación" }).waitFor();
    await expect
      .poll(() => pagina.getByText("Otra persona cambió el sitio y no se hizo nada.").count())
      .toBe(0);
    await esperarLaAccion(pagina, () =>
      pagina.getByRole("button", { name: "Mostrar tipos de habitación" }).click(),
    );
    await pagina.getByLabel("Título del sitio").fill("Posada del Sur");
    await esperarLaAccion(pagina, () => pagina.getByRole("button", { name: "Guardar" }).click());
    await expect
      .poll(
        async () =>
          (
            await mundo.mundo.dueno.query<{ titulo: string; texto: string }>(
              "select titulo, texto from sitio_de_empresa where empresa_id = $1",
              [mundo.empresa],
            )
          ).rows[0],
      )
      .toEqual({ titulo: "Posada del Sur", texto: textoDeB });
    await pagina
      .getByLabel("Texto", { exact: true })
      .fill("Tres lugares, una misma manera de recibir.\n\nCiudad, costa y montaña.");
    await esperarLaAccion(pagina, () => pagina.getByRole("button", { name: "Guardar" }).click());

    const sinJs = await visitar(urlA, 390, false);
    await sinJs.pagina.getByText("Ciudad, costa y montaña.").waitFor();

    const deB = await visitar(urlB, 390);
    expect(deB.estado).toBe(200);
    expect(await deB.pagina.locator("h1").textContent()).toBe("Hostería del Cerro");
    const contenidoDeB = await deB.pagina.content();
    for (const deA of ["Posada del Río", "Casa central", "299123456"])
      expect(contenidoDeB).not.toContain(deA);
    await capturar(deB.pagina, "7-otra-empresa-otro-dominio");

    await esperarLaAccion(pagina, () =>
      pagina.getByRole("button", { name: "Dejar de publicar" }).click(),
    );
    await pagina.getByText("No publicado", { exact: true }).waitFor();
    expect((await visitar(urlA, 390)).estado).toBe(404);

    // Sin Reservas activo no se ofrecen los tipos de habitación.
    const reservas = async (activo: boolean): Promise<void> => {
      const c = mundo.mundo.dueno;
      await c.query("begin");
      await c.query("set local session_replication_role = replica");
      await c.query(
        activo
          ? "insert into modulo_de_empresa (empresa_id, modulo) values ($1, 'reservas')"
          : "delete from modulo_de_empresa where empresa_id = $1 and modulo = 'reservas'",
        [mundo.empresa],
      );
      await c.query("commit");
    };
    await reservas(false);
    await pagina.reload();
    await pagina.getByRole("button", { name: "Guardar" }).waitFor();
    expect(await pagina.getByRole("button", { name: /tipos de habitación/ }).count()).toBe(0);
    await capturar(pagina, "17-sin-reservas");
    await reservas(true);

    // Con «ver» y sin «administrar»: se mira todo apagado y dice qué permiso pedir.
    await conRolPropio("Mira", ["permisos.ver_propios", "vidrieras.ver"]);
    await pagina.reload();
    await pagina.getByText("Administrar el portal de la empresa").waitFor();
    expect(await pagina.getByRole("button", { name: "Guardar" }).isDisabled()).toBe(true);
    expect(await pagina.getByRole("button", { name: "Publicar el sitio" }).isDisabled()).toBe(true);
    expect(await pagina.getByLabel("Título del sitio").isDisabled()).toBe(true);
    await capturar(pagina, "9-solo-mirar");

    // Puede administrar pero no opera todas las sucursales: al tocar, dice qué falta y quién lo resuelve.
    await conRolPropio("Administra una", [
      "permisos.ver_propios",
      "vidrieras.ver",
      "vidrieras.administrar_portal",
    ]);
    await pagina.reload();
    await esperarLaAccion(pagina, () =>
      pagina.getByRole("button", { name: "Publicar el sitio" }).click(),
    );
    await pagina.getByText("Guardar el sitio pide acceso a todas las sucursales.").waitFor();
    await capturar(pagina, "13-sin-todas-las-sucursales");

    // Sin «ver»: la entrada no está en el menú y, por la dirección, dice qué permiso falta.
    await conRolPropio("Sin vidriera", ["permisos.ver_propios"]);
    await pagina.goto(`${mundo.url}/`);
    const sinPermiso = await abrirElMenuLateral(pagina);
    expect(await sinPermiso.locator('a[href="/catalogo/sitio"]').count()).toBe(0);
    await capturar(pagina, "10-menu-sin-permiso");
    await pagina.goto(`${mundo.url}/catalogo/sitio`);
    await pagina.getByText("No tenés permiso para hacer esto", { exact: false }).waitFor();
    expect(await pagina.getByLabel("Título del sitio").count()).toBe(0);
    await capturar(pagina, "11-direccion-sin-permiso");
  });
});
