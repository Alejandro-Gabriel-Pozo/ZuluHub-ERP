import { randomUUID } from "node:crypto";
import { chromium, type Browser, type BrowserContext, type Locator, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { abrirAreaDelMenu } from "./apoyo/menu";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";
import { esperarLaAccion, otraPestana } from "./apoyo/accion";
import { auditarPantallaChica } from "./apoyo/pantalla-chica";
import { empresaId, personaId } from "../../src/primitivas/identificadores/marca";
import { sumarDiasCiviles } from "../../src/primitivas/tiempo/fecha-civil";
import { productoDeBase } from "../integracion/catalogo-apoyo";
import { comoEmpresa } from "../integracion/entorno";
import { hoyDeNegocio } from "../integracion/reloj-de-la-corrida";
import { armarCasosDeReservas, crearEntornoDeReservas } from "../integracion/reservas-apoyo";

/**
 * PR-RES-1, «Bloqueos», «Armados», «Camas», «Calendario», «Cargar reserva» y «Reserva» (desde «Ver reserva» del Calendario: reprogramar una habitación desde el menú con doble toque y una pestaña vieja, DEC-RES-049; entrada, salida y cancelar con motivo; y, para el huésped que ya se alojó, el aviso y «Crear cliente a partir de este huésped», que pasa por Clientes y vuelve con las habitaciones vinculadas, DEC-RES-048): «Habitaciones», «Tipos de habitación», «Bloqueos», «Armados», «Camas», «Calendario» y «Cargar reserva» de punta a punta, con la app REAL construida, un navegador real y una base real. El módulo `reservas` sigue «en desarrollo» en el catálogo:
 * acá se lee como disponible SOLO en el proceso de esta app (`activarModulosEnDesarrollo`). El gerente entra a «Habitaciones» sin ningún tipo y la pantalla lo manda a «Tipos de habitación»;
 * agrega «Doble» con un DOBLE toque en «Guardar» (queda UN tipo), vuelve, agrega la habitación «101» (queda con el tipo y las horas de siempre) y la da de baja desde mañana. Lo que esta prueba
 * ve y las de componentes no: la página en el servidor (permisos, módulo, sucursal), las acciones de servidor, la revalidación y las cabeceras de la app. Lo escrito lo comprueba contra la base.
 */
const base = inject("baseDePruebas");

describe.skipIf(base === null)("recorrido de tipos de habitación y habitaciones", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;

  const contar = async (sql: string, parametros: unknown[]) =>
    Number((await mundo.mundo.dueno.query<{ n: string }>(sql, parametros)).rows[0]?.n);
  const tipos = (nombre: string) =>
    contar(
      "select count(*)::text as n from categoria_de_recurso where empresa_id = $1 and nombre = $2",
      [mundo.empresa, nombre],
    );
  const habitaciones = (nombre: string) =>
    contar("select count(*)::text as n from recurso where empresa_id = $1 and nombre = $2", [
      mundo.empresa,
      nombre,
    ]);

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulos: ["facturacion", "reservas", "clientes"],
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

  /** Abre la ventana del botón, espera lo que no deja confirmar recién abierta (decisión 171) y confirma con DOBLE toque. */
  /** Abre la pregunta, la mira en el celular y vuelve sin hacer nada. */
  const mirarLaPreguntaEnCelular = async (donde: Locator, boton: string): Promise<void> => {
    await donde.getByRole("button", { name: boton }).click();
    const ventana = pagina.getByRole("dialog");
    await ventana.waitFor();
    await enCelular(async (ancho) => {
      expect(await pagina.evaluate<number>("document.documentElement.scrollWidth")).toBe(ancho);
      expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
      await ventana.getByRole("button", { name: boton }).scrollIntoViewIfNeeded();
    });
    await ventana.getByRole("button", { name: "Volver" }).click();
    await ventana.waitFor({ state: "detached" });
  };
  const confirmarEnLaVentana = async (donde: Locator, boton: string): Promise<void> => {
    await donde.getByRole("button", { name: boton }).click();
    const ventana = pagina.getByRole("dialog");
    await ventana.waitFor();
    await pagina.waitForTimeout(600);
    await ventana.getByRole("button", { name: boton }).dblclick();
  };

  it("sin tipos, «Habitaciones» lleva a «Tipos de habitación» en lugar de ofrecer agregar", async () => {
    const r = await pagina.goto(`${mundo.url}/reservas/habitaciones`);
    await pagina.waitForLoadState("networkidle");
    expect(r?.status()).toBe(200);
    const principal = pagina.getByRole("main");
    expect(await principal.getByRole("button", { name: "Agregar habitación" }).count()).toBe(0);
    // «Tipos de habitación» figura dos veces: como pestaña (en la navegación de Reservas) y como el enlace que reemplaza a «Agregar habitación». Se distinguen por región y por el aspecto de acción.
    const pestanas = principal.getByRole("navigation", { name: "Reservas" });
    expect(await pestanas.getByRole("link", { name: "Tipos de habitación" }).count()).toBe(1);
    await principal
      .locator("a[data-variante='primaria']", { hasText: "Tipos de habitación" })
      .click();
    await pagina.waitForURL("**/reservas/tipos-de-habitacion");
    expect(pagina.url()).toBe(`${mundo.url}/reservas/tipos-de-habitacion`);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("agrega un tipo con DOBLE toque en «Guardar»: queda UNO y aparece en la lista", async () => {
    await pagina.getByRole("button", { name: "Agregar tipo de habitación" }).click();
    const ventana = pagina.getByRole("dialog");
    await ventana.getByLabel("Nombre", { exact: true }).fill("Doble");
    await ventana.getByLabel("Hospedaje", { exact: true }).check();
    await ventana.getByLabel("Adultos como máximo").fill("2");
    await ventana.getByLabel("Menores como máximo").fill("1");
    await ventana.getByLabel("Plazas", { exact: true }).fill("2");
    await ventana.getByLabel("Plazas en cama compartida").fill("2");
    await ventana.getByLabel("Camas extra como máximo").fill("1");
    await ventana.getByLabel("Cunas como máximo").fill("1");
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    const respuesta = pagina.waitForResponse((r) => r.request().method() === "POST");
    await ventana.getByRole("button", { name: "Guardar" }).dblclick();
    await respuesta;
    await pagina.getByText("Hospedaje · 2 adultos · 1 menor · 2 plazas · 0 habitaciones").waitFor();
    expect(await tipos("Doble")).toBe(1);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("agrega un tipo de la empresa con DOBLE toque, lo asigna al tipo «Doble» y, en uso, no se puede dar de baja", async () => {
    await pagina.getByRole("button", { name: "Agregar tipo de la empresa" }).click();
    const alta = pagina.getByRole("dialog");
    await alta.getByLabel("Nombre", { exact: true }).fill("Doble de la empresa");
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    const creado = pagina.waitForResponse((r) => r.request().method() === "POST");
    await alta.getByRole("button", { name: "Guardar" }).dblclick();
    await creado;
    await pagina.getByText("Sin tipo de la empresa", { exact: true }).waitFor();
    expect(
      await contar(
        "select count(*)::text as n from tipo_de_habitacion_de_empresa where empresa_id = $1",
        [mundo.empresa],
      ),
    ).toBe(1);

    await pagina.getByRole("button", { name: "Editar tipo", exact: true }).click();
    const editar = pagina.getByRole("dialog");
    await editar.getByLabel("Tipo de la empresa").selectOption({ label: "Doble de la empresa" });
    await editar.getByRole("button", { name: "Guardar" }).click();
    await pagina.getByText("Tipo de la empresa: Doble de la empresa").waitFor();

    await pagina.getByRole("button", { name: "Dar de baja", exact: true }).click();
    const baja = pagina.getByRole("dialog");
    await baja.getByRole("button", { name: "Dar de baja", exact: true }).click();
    await baja.getByText("Hay sucursales que usan este tipo.").waitFor();
    await baja.getByRole("button", { name: "Cancelar" }).click();
    expect(vigilante.tomar()).toEqual([]);
  });

  it("agrega la habitación «101» con el tipo y las horas de siempre, y la da de baja desde mañana", async () => {
    await pagina.goto(`${mundo.url}/reservas/habitaciones`);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("button", { name: "Agregar habitación" }).click();
    const alta = pagina.getByRole("dialog");
    await alta.getByLabel("Nombre", { exact: true }).fill("101");
    await alta.getByRole("button", { name: "Guardar" }).click();
    await pagina.getByText("Doble · entrada 14:00 · salida 10:00").waitFor();
    expect(await habitaciones("101")).toBe(1);

    await pagina.getByRole("button", { name: "Dar de baja" }).click();
    const baja = pagina.getByRole("dialog");
    const desde = baja.getByLabel("Desde el día");
    await desde.fill((await desde.getAttribute("min")) ?? "");
    await baja.getByRole("button", { name: "Dar de baja" }).click();
    await pagina.getByText(/^Se da de baja el \d{2}\/\d{2}\/\d{4}$/).waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("bloquea la habitación «101» con DOBLE toque en «Guardar»: queda UN bloqueo con su ocupación; después lo levanta", async () => {
    // El día de hoy en Argentina y tres noches desde hoy (la «101» está dada de baja desde mañana, pero esa baja no impide bloquear hoy).
    const dia = (desplazamiento: number): string => {
      const ahora = new Date(Date.now() - 3 * 3_600_000 + desplazamiento * 86_400_000);
      return ahora.toISOString().slice(0, 10);
    };
    await pagina.goto(`${mundo.url}/reservas/bloqueos`);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByText("No hay bloqueos vigentes.").waitFor();
    await pagina.getByRole("button", { name: "Bloquear habitación" }).click();
    const alta = pagina.getByRole("dialog");
    await alta.getByRole("textbox", { name: "Desde" }).fill(dia(0));
    await alta.getByRole("textbox", { name: "Hasta" }).fill(dia(3));
    await alta
      .getByText(/^3 noches\. La habitación vuelve a estar libre el \d{2}\/\d{2}\/\d{4}\.$/)
      .waitFor();
    await alta.getByLabel("Motivo", { exact: true }).fill("Pintura");
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    const respuesta = pagina.waitForResponse((r) => r.request().method() === "POST");
    await alta.getByRole("button", { name: "Guardar" }).dblclick();
    await respuesta;
    await pagina.getByText("Pintura", { exact: true }).waitFor();
    expect(
      await contar(
        `select count(*)::text as n from bloqueo b join recurso r on r.id = b.recurso_id
          where b.empresa_id = $1 and r.nombre = '101' and b.motivo = 'Pintura'`,
        [mundo.empresa],
      ),
    ).toBe(1);
    expect(
      await contar(
        "select count(*)::text as n from ocupacion_de_agenda where empresa_id = $1 and vigente",
        [mundo.empresa],
      ),
    ).toBe(1);

    await pagina.getByRole("button", { name: "Levantar" }).click();
    const levantar = pagina.getByRole("dialog");
    await levantar.getByText("El bloqueo está en curso: se levanta desde hoy.").waitFor();
    await levantar.getByRole("button", { name: "Levantar" }).click();
    await pagina.getByText("No hay bloqueos vigentes.").waitFor();
    expect(
      await contar(
        `select count(*)::text as n from bloqueo where empresa_id = $1 and motivo = 'Pintura' and levantado_desde is not null`,
        [mundo.empresa],
      ),
    ).toBe(1);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("agrega la cama «Twin» con DOBLE toque en «Guardar»: queda UNA; después la desactiva con el interruptor «Activa»", async () => {
    await pagina.goto(`${mundo.url}/reservas/camas`);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("button", { name: "Agregar cama" }).click();
    const alta = pagina.getByRole("dialog");
    await alta.getByLabel("Nombre", { exact: true }).fill("Twin");
    await alta.getByLabel("Descripción", { exact: true }).fill("2 camas individuales");
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    const respuesta = pagina.waitForResponse((r) => r.request().method() === "POST");
    await alta.getByRole("button", { name: "Guardar" }).dblclick();
    await respuesta;
    await pagina.getByText("2 camas individuales", { exact: true }).waitFor();
    const camas = `select count(*)::text as n from cama where empresa_id = $1 and nombre = 'Twin'`;
    expect(await contar(camas, [mundo.empresa])).toBe(1);

    const activa = pagina.getByLabel("Activa", { exact: true });
    expect(await activa.isChecked()).toBe(true);
    const cambio = pagina.waitForResponse((r) => r.request().method() === "POST");
    // El interruptor sigue mostrando lo que dice el servidor: cambia cuando vuelve la lista, no al tocarlo.
    await activa.click();
    await cambio;
    await expect.poll(() => activa.isChecked()).toBe(false);
    expect(await contar(`${camas} and not activa`, [mundo.empresa])).toBe(1);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("reactiva la cama, agrega el armado «Doble twin» con esa cama y lo admite en la «101» desde «Habitaciones»", async () => {
    await pagina.goto(`${mundo.url}/reservas/camas`);
    await pagina.waitForLoadState("networkidle");
    await esperarLaAccion(pagina, () => pagina.getByLabel("Activa", { exact: true }).click());
    await expect.poll(() => pagina.getByLabel("Activa", { exact: true }).isChecked()).toBe(true);

    ({ pagina, vigilante } = await otraPestana(contexto, vigilante, HOST_DEL_RECORRIDO));
    await pagina.goto(`${mundo.url}/reservas/armados`);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("button", { name: "Agregar armado" }).click();
    const alta = pagina.getByRole("dialog");
    await alta.getByLabel("Nombre", { exact: true }).fill("Doble twin");
    await alta.getByLabel("Plazas", { exact: true }).fill("2");
    await alta.getByLabel("Twin · 2 camas individuales").check();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    const respuesta = pagina.waitForResponse((r) => r.request().method() === "POST");
    await alta.getByRole("button", { name: "Guardar" }).dblclick();
    await respuesta;
    await pagina.getByText("2 plazas · Twin · 0 habitaciones lo admiten").waitFor();
    expect(
      await contar(
        "select count(*)::text as n from armado where empresa_id = $1 and nombre = 'Doble twin'",
        [mundo.empresa],
      ),
    ).toBe(1);
    expect(
      await contar("select count(*)::text as n from armado_cama where empresa_id = $1 and activa", [
        mundo.empresa,
      ]),
    ).toBe(1);

    await pagina.goto(`${mundo.url}/reservas/habitaciones`);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByText("Sin armados", { exact: true }).waitFor();
    await pagina.getByRole("button", { name: "Armados" }).click();
    const ventana = pagina.getByRole("dialog");
    await ventana.getByLabel("Doble twin · 2 plazas").check();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    const guardado = pagina.waitForResponse((r) => r.request().method() === "POST");
    await ventana.getByRole("button", { name: "Guardar" }).click();
    await guardado;
    await pagina.getByText("Doble twin", { exact: true }).waitFor();
    expect(
      await contar(
        "select count(*)::text as n from habitacion_armado where empresa_id = $1 and activa",
        [mundo.empresa],
      ),
    ).toBe(1);

    await pagina.goto(`${mundo.url}/reservas/armados`);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByText("2 plazas · Twin · 1 habitación lo admite").waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("el calendario muestra la semana de hoy con el bloqueo cargado en «Bloqueos»; abre el resumen del día y la ventana del bloqueo y navega por semana y por mes", async () => {
    // Un bloqueo vigente (hoy y dos noches más) cargado desde la pantalla «Bloqueos».
    const dia = (desplazamiento: number): string =>
      new Date(Date.now() - 3 * 3_600_000 + desplazamiento * 86_400_000).toISOString().slice(0, 10);
    await pagina.goto(`${mundo.url}/reservas/bloqueos`);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("button", { name: "Bloquear habitación" }).click();
    const alta = pagina.getByRole("dialog");
    await alta.getByRole("textbox", { name: "Desde" }).fill(dia(0));
    await alta.getByRole("textbox", { name: "Hasta" }).fill(dia(2));
    await alta.getByLabel("Motivo", { exact: true }).fill("Arreglo");
    const guardado = pagina.waitForResponse((r) => r.request().method() === "POST");
    await alta.getByRole("button", { name: "Guardar" }).click();
    await guardado;
    await pagina.getByText("Arreglo", { exact: true }).waitFor();

    const r = await pagina.goto(`${mundo.url}/reservas/calendario`);
    await pagina.waitForLoadState("networkidle");
    expect(r?.status()).toBe(200);
    const principal = pagina.getByRole("main");
    const grilla = principal.getByRole("region", { name: "Calendario" });
    await grilla.getByText("Doble", { exact: true }).first().waitFor();
    expect(await grilla.locator("b", { hasText: /^101$/ }).count()).toBe(1);
    // Los cuadros de hoy no traen «Opciones abiertas» y el único que no filtra es el de la ocupación.
    expect(await principal.getByRole("button", { name: /^Ocupación de hoy/ }).count()).toBe(1);
    expect(await principal.getByText("Opciones abiertas").count()).toBe(0);
    expect(await principal.getByRole("link", { name: "Nueva reserva" }).getAttribute("href")).toBe(
      "/reservas/cargar-reserva",
    );
    // El bloqueo se dibuja en la «101» y su ventana lleva el motivo y el enlace a «Bloqueos», sin acciones.
    await grilla.getByRole("button", { name: /^Bloqueo.*Arreglo.*101/ }).click();
    const bloqueo = pagina.getByRole("dialog", { name: "Bloqueo · 101" });
    await bloqueo.getByText("Arreglo", { exact: true }).waitFor();
    expect(await bloqueo.getByRole("link", { name: "Bloqueos" }).getAttribute("href")).toBe(
      "/reservas/bloqueos",
    );
    expect(await bloqueo.getByRole("button", { name: "Levantar" }).count()).toBe(0);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await bloqueo.getByRole("button", { name: "Cerrar" }).click();
    await bloqueo.waitFor({ state: "hidden" });
    // Tocar un día abre el resumen: todo el hotel y cada tipo.
    await grilla
      .getByRole("button", { name: /Resumen del día · / })
      .first()
      .click();
    const resumen = pagina.getByRole("dialog", { name: /^Resumen del día · / });
    await resumen.getByText("Todo el hotel", { exact: true }).waitFor();
    await resumen.getByText("Doble", { exact: true }).waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await resumen.getByRole("button", { name: "Cerrar" }).click();
    await resumen.waitFor({ state: "hidden" });
    // La búsqueda y los tipos filtran en pantalla, sin pedir nada al servidor.
    await principal.getByLabel("Buscar huésped o habitación").fill("zzz");
    await principal.getByRole("button", { name: "Doble", exact: true }).click();
    expect(
      await principal
        .getByRole("button", { name: "Doble", exact: true })
        .getAttribute("aria-pressed"),
    ).toBe("true");

    // Navegar es pedir otra semana o el mes: por enlace, con la vista y el día en la dirección.
    await principal.getByLabel("Fecha", { exact: true }).fill("2027-01-20");
    await pagina.waitForURL(/\/reservas\/calendario\?vista=semana&desde=2027-01-20$/);
    await principal.getByRole("link", { name: "Semana siguiente" }).click();
    await pagina.waitForURL(/\/reservas\/calendario\?vista=semana&desde=\d{4}-\d{2}-\d{2}$/);
    await principal.getByRole("link", { name: "Mes", exact: true }).click();
    await pagina.waitForURL(/vista=mes/);
    await principal.getByRole("link", { name: "Hoy", exact: true }).click();
    await pagina.waitForURL(/\/reservas\/calendario\?vista=mes$/);
    // «Bloquear una habitación» es un enlace a la pantalla «Bloqueos».
    await principal.getByRole("link", { name: "Bloquear una habitación" }).click();
    await pagina.waitForURL("**/reservas/bloqueos");
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("carga una reserva de DOS habitaciones desde «Cargar reserva» con DOBLE toque en «Guardar»: queda UNA reserva con dos estadías, vuelve al Calendario y las dos barras figuran; repetir las noches da el texto de «ocupada» y no guarda nada", async () => {
    // Dos habitaciones nuevas que admiten el armado «Doble twin», desde «Habitaciones».
    for (const nombre of ["102", "103"]) {
      await pagina.goto(`${mundo.url}/reservas/habitaciones`);
      await pagina.waitForLoadState("networkidle");
      await pagina.getByRole("button", { name: "Agregar habitación" }).click();
      const alta = pagina.getByRole("dialog");
      await alta.getByLabel("Nombre", { exact: true }).fill(nombre);
      await alta.getByRole("button", { name: "Guardar" }).click();
      await pagina.getByText(nombre, { exact: true }).waitFor();
      await pagina
        .getByRole("listitem")
        .filter({ hasText: nombre })
        .getByRole("button", { name: "Armados" })
        .click();
      const armados = pagina.getByRole("dialog");
      await armados.getByLabel("Doble twin · 2 plazas").check();
      const admitido = pagina.waitForResponse((r) => r.request().method() === "POST");
      await armados.getByRole("button", { name: "Guardar" }).click();
      await admitido;
      await armados.waitFor({ state: "hidden" });
    }

    const r = await pagina.goto(`${mundo.url}/reservas/cargar-reserva`);
    await pagina.waitForLoadState("networkidle");
    expect(r?.status()).toBe(200);
    const principal = pagina.getByRole("main");
    const guardar = principal.getByRole("button", { name: "Guardar" });
    // Sin titular no se ofrece «Guardar».
    expect(await guardar.isDisabled()).toBe(true);
    await principal.getByLabel("Titular", { exact: true }).fill("Pérez, Ana");
    await principal.getByLabel("Tipo de documento").selectOption({ label: "DNI" });
    await principal.getByLabel("Número de documento").fill("12345678");
    await principal.getByLabel("Nota", { exact: true }).fill("Llega tarde");
    const primera = principal.getByRole("group", { name: "Habitación 1" });
    await primera.getByLabel("Habitación", { exact: true }).selectOption({ label: "102 · Doble" });
    await primera.getByText("2 noches").waitFor();
    await principal.getByRole("button", { name: "Agregar habitación" }).click();
    const segunda = principal.getByRole("group", { name: "Habitación 2" });
    await segunda.getByLabel("Habitación", { exact: true }).selectOption({ label: "103 · Doble" });
    // El producto es el de SU habitación; la cama es la única del armado y viene completa.
    expect(await primera.getByLabel("Producto").locator("option:checked").textContent()).toBe(
      "Habitación Doble Doble twin",
    );
    expect(await segunda.getByLabel("Cama").isDisabled()).toBe(true);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(await guardar.isDisabled()).toBe(false);
    const respuesta = pagina.waitForResponse((r) => r.request().method() === "POST");
    await guardar.dblclick();
    await respuesta;
    await pagina.waitForURL("**/reservas/calendario");
    expect(
      await contar("select count(*)::text as n from reserva where empresa_id = $1", [
        mundo.empresa,
      ]),
    ).toBe(1);
    expect(
      await contar(
        `select count(*)::text as n from estadia e join recurso r on r.id = e.recurso_id
          where e.empresa_id = $1 and e.titular = 'Pérez, Ana' and r.nombre in ('102', '103')
            and e.armado_id is not null and e.cama_id is not null and e.reserva_id is not null`,
        [mundo.empresa],
      ),
    ).toBe(2);
    expect(
      await contar(
        "select count(*)::text as n from estadia where empresa_id = $1 and importe_pactado is not null",
        [mundo.empresa],
      ),
    ).toBe(0);
    // El Calendario las muestra: una barra por habitación con el titular.
    await pagina.waitForLoadState("networkidle");
    const grilla = pagina.getByRole("main").getByRole("region", { name: "Calendario" });
    await grilla
      .getByRole("button", { name: /^Pérez, Ana/ })
      .first()
      .waitFor();
    expect(await grilla.getByRole("button", { name: /^Pérez, Ana/ }).count()).toBe(2);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);

    // Las mismas noches otra vez: sale el texto de «ocupada» y no queda nada más.
    await pagina.goto(`${mundo.url}/reservas/cargar-reserva`);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("main").getByLabel("Titular", { exact: true }).fill("Gómez, Luis");
    await pagina
      .getByRole("main")
      .getByRole("group", { name: "Habitación 1" })
      .getByLabel("Habitación", { exact: true })
      .selectOption({ label: "102 · Doble" });
    const rechazo = pagina.waitForResponse((r) => r.request().method() === "POST");
    await pagina.getByRole("main").getByRole("button", { name: "Guardar" }).click();
    await rechazo;
    await pagina.getByText("La habitación ya está ocupada o bloqueada en esas noches").waitFor();
    expect(
      await contar("select count(*)::text as n from reserva where empresa_id = $1", [
        mundo.empresa,
      ]),
    ).toBe(1);
    expect(pagina.url()).toBe(`${mundo.url}/reservas/cargar-reserva`);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("«Reserva», modificar una habitación (DEC-RES-049): desde el menú, «Calendario» → «Ver reserva» → «Reprogramar» la «103» un día más con DOBLE toque (UN cambio, se ve reflejado); otra pestaña con la versión vieja recibe «Los datos cambiaron…» y no pisa", async () => {
    const reprogramadas = () =>
      contar(
        "select count(*)::text as n from auditoria_empresa where empresa_id = $1 and accion = 'ESTADIA_REPROGRAMADA'",
        [mundo.empresa],
      );
    const salidaDe103 = async () =>
      (
        await mundo.mundo.dueno.query<{ salida: string }>(
          `select e.salida::text as salida from estadia e join recurso r on r.id = e.recurso_id
            where e.empresa_id = $1 and r.nombre = '103' and e.estado = 'CONFIRMADA'`,
          [mundo.empresa],
        )
      ).rows[0]?.salida;
    await pagina.goto(`${mundo.url}/reservas/cargar-reserva`);
    await pagina.waitForLoadState("networkidle");
    const menu = await abrirAreaDelMenu(pagina, "Ventas");
    await menu.getByRole("link", { name: "Calendario", exact: true }).click();
    await pagina.waitForURL("**/reservas/calendario");
    await pagina.waitForLoadState("networkidle");
    await pagina
      .getByRole("main")
      .getByRole("region", { name: "Calendario" })
      .getByRole("button", { name: /^Pérez, Ana/ })
      .first()
      .click();
    await pagina
      .getByRole("dialog", { name: "Pérez, Ana" })
      .getByRole("link", { name: "Ver reserva" })
      .click();
    await pagina.waitForURL(/\/reservas\/reserva\?id=[0-9a-f-]{36}$/);
    await pagina.waitForLoadState("networkidle");
    const direccion = pagina.url();
    // La otra pestaña abre la MISMA reserva antes del cambio: queda con la versión vieja.
    const otra = await contexto.newPage();
    await otra.goto(direccion);
    await otra.waitForLoadState("networkidle");

    const h103 = pagina
      .getByRole("main")
      .getByRole("listitem")
      .filter({ hasText: "Habitación 103" });
    await h103.getByText("2 noches", { exact: false }).waitFor();
    const antes = await salidaDe103();
    if (antes === undefined) throw new Error("sin la 103");
    const unDiaMas = new Date(`${antes}T12:00:00Z`);
    unDiaMas.setUTCDate(unDiaMas.getUTCDate() + 1);
    const nuevaSalida = unDiaMas.toISOString().slice(0, 10);
    await h103.getByRole("button", { name: "Reprogramar" }).click();
    const ventana = pagina.getByRole("dialog", { name: "Reprogramar · Habitación 103" });
    await ventana.getByLabel("Salida", { exact: true }).fill(nuevaSalida);
    await ventana.getByText("3 noches", { exact: true }).waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    const guardado = pagina.waitForResponse((r) => r.request().method() === "POST");
    await ventana.getByRole("button", { name: "Guardar" }).dblclick();
    await guardado;
    await ventana.waitFor({ state: "hidden" });
    await h103.getByText(/· 3 noches ·/).waitFor();
    expect(await salidaDe103()).toBe(nuevaSalida);
    expect(await reprogramadas()).toBe(1);

    // La pestaña vieja intenta otra salida: el servidor rechaza por la versión y no pisa.
    const vieja = otra
      .getByRole("main")
      .getByRole("listitem")
      .filter({ hasText: "Habitación 103" });
    await vieja.getByRole("button", { name: "Reprogramar" }).click();
    const ventanaVieja = otra.getByRole("dialog", { name: "Reprogramar · Habitación 103" });
    unDiaMas.setUTCDate(unDiaMas.getUTCDate() + 1);
    await ventanaVieja
      .getByLabel("Salida", { exact: true })
      .fill(unDiaMas.toISOString().slice(0, 10));
    const rechazo = otra.waitForResponse((r) => r.request().method() === "POST");
    await ventanaVieja.getByRole("button", { name: "Guardar" }).click();
    await rechazo;
    await ventanaVieja
      .getByText(
        "Los datos cambiaron mientras los mirabas. Actualizá la pantalla e intentá de nuevo.",
      )
      .waitFor();
    expect(await salidaDe103()).toBe(nuevaSalida);
    expect(await reprogramadas()).toBe(1);
    await otra.close();
    expect(vigilante.tomar()).toEqual([]);
  });

  it("desde el Calendario, «Ver reserva» abre la reserva: entrada y salida de la «102» (queda Finalizada) y «Cancelar» la «103» con su motivo (queda Cancelada); un id que no existe sale como el genérico", async () => {
    await pagina.goto(`${mundo.url}/reservas/calendario`);
    await pagina.waitForLoadState("networkidle");
    const grilla = pagina.getByRole("main").getByRole("region", { name: "Calendario" });
    await grilla
      .getByRole("button", { name: /^Pérez, Ana/ })
      .first()
      .click();
    const ventana = pagina.getByRole("dialog", { name: "Pérez, Ana" });
    await ventana.getByRole("link", { name: "Ver reserva" }).click();
    await pagina.waitForURL(/\/reservas\/reserva\?id=[0-9a-f-]{36}$/);
    await pagina.waitForLoadState("networkidle");
    const principal = pagina.getByRole("main");
    expect(
      await pagina.getByRole("heading", { level: 1, name: /^Reserva N\.º \d+$/ }).count(),
    ).toBe(1);
    // El huésped y una tarjeta por habitación, las dos confirmadas.
    const huesped = principal.getByRole("region", { name: "Huésped" });
    await huesped.getByText("Pérez, Ana", { exact: true }).waitFor();
    await huesped.getByText("DNI 12345678", { exact: true }).waitFor();
    await huesped.getByText("Llega tarde", { exact: true }).waitFor();
    const tarjeta = (nombre: string) =>
      principal.getByRole("listitem").filter({ hasText: `Habitación ${nombre}` });
    const h102 = tarjeta("102");
    const h103 = tarjeta("103");
    await h102.getByText("Confirmada", { exact: true }).waitFor();
    await h103.getByText("Confirmada", { exact: true }).waitFor();
    // El precio (DEC-RES-082): «Cargar reserva» no lo pide, así que ninguna lo tiene.
    await h102.getByRole("row", { name: "Total Sin precio" }).waitFor();
    await h103.getByRole("row", { name: "Total Sin precio" }).waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    const enEstado = async (nombre: string, valor: string) =>
      contar(
        `select count(*)::text as n from estadia e join recurso r on r.id = e.recurso_id
          where e.empresa_id = $1 and r.nombre = $2 and e.estado = $3`,
        [mundo.empresa, nombre, valor],
      );

    // «102»: «Registrar entrada» con DOBLE toque (el servidor devuelve lo ya hecho) y después «Registrar salida».
    const entrada = pagina.waitForResponse((r) => r.request().method() === "POST");
    await mirarLaPreguntaEnCelular(h102, "Registrar entrada");
    await mirarLaPreguntaEnCelular(h103, "No se presentó");
    await confirmarEnLaVentana(h102, "Registrar entrada");
    await entrada;
    await h102.getByText("En la casa", { exact: true }).waitFor();
    expect(await enEstado("102", "EN_CASA")).toBe(1);
    expect(
      await contar(
        "select count(*)::text as n from auditoria_empresa where empresa_id = $1 and accion = 'ESTADIA_ENTRADA_REGISTRADA'",
        [mundo.empresa],
      ),
    ).toBe(1);
    expect(await h102.getByRole("button", { name: "Registrar entrada" }).count()).toBe(0);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    const salida = pagina.waitForResponse((r) => r.request().method() === "POST");
    await mirarLaPreguntaEnCelular(h102, "Registrar salida");
    await confirmarEnLaVentana(h102, "Registrar salida");
    await salida;
    await h102.getByText("Finalizada", { exact: true }).waitFor();
    expect(await enEstado("102", "FINALIZADA")).toBe(1);
    // Lo único que queda es deshacer: con DOBLE toque vuelve a la casa, una sola vez, y se registra la salida de nuevo.
    expect(await h102.getByRole("button").allTextContents()).toEqual(["Deshacer"]);
    await h102.getByRole("button", { name: "Deshacer" }).click();
    const hoja = pagina.getByRole("dialog");
    await enCelular(async (ancho) => {
      expect(await pagina.evaluate<number>("document.documentElement.scrollWidth")).toBe(ancho);
      expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
      await hoja.getByRole("button", { name: "Deshacer" }).scrollIntoViewIfNeeded();
    });
    await hoja.getByRole("button", { name: "Volver" }).click();
    await confirmarEnLaVentana(h102, "Deshacer");
    await h102.getByText("En la casa", { exact: true }).waitFor();
    expect(
      await contar("select count(*)::text as n from deshacer_de_estadia where empresa_id = $1", [
        mundo.empresa,
      ]),
    ).toBe(1);
    await confirmarEnLaVentana(h102, "Registrar salida");
    await h102.getByText("Finalizada", { exact: true }).waitFor();

    // «103»: «Cancelar» pide el motivo; sin motivo no se ofrece confirmar.
    await h103.getByRole("button", { name: "Cancelar habitación" }).click();
    const cancelar = pagina.getByRole("dialog", { name: "Cancelar · Habitación 103" });
    const confirmar = cancelar.getByRole("button", { name: "Cancelar habitación", exact: true });
    expect(await confirmar.isDisabled()).toBe(true);
    await cancelar.getByLabel("Motivo", { exact: true }).fill("El huésped avisó que no viaja");
    expect(await confirmar.isDisabled()).toBe(false);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    const cancelada = pagina.waitForResponse((r) => r.request().method() === "POST");
    await confirmar.click();
    await cancelada;
    await h103.getByText("Cancelada", { exact: true }).waitFor();
    await h103.getByText("Motivo: El huésped avisó que no viaja", { exact: true }).waitFor();
    expect(await enEstado("103", "CANCELADA")).toBe(1);
    expect(await h103.getByRole("table").count()).toBe(0);
    expect(
      await contar(
        `select count(*)::text as n from ocupacion_de_agenda o join estadia e on e.id = o.estadia_id join recurso r on r.id = e.recurso_id
          where o.empresa_id = $1 and r.nombre = '103' and o.vigente`,
        [mundo.empresa],
      ),
    ).toBe(0);
    expect(await h103.getByRole("button").allTextContents()).toEqual(["Deshacer"]);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);

    // Un id que no existe, o mal escrito, sale como el genérico y sin datos.
    for (const id of ["00000000-0000-4000-8000-000000000000", "no-es-un-id"]) {
      await pagina.goto(`${mundo.url}/reservas/reserva?id=${id}`);
      await pagina.waitForLoadState("networkidle");
      expect(await pagina.getByRole("main").getByText("Pérez, Ana").count()).toBe(0);
      expect(await pagina.getByRole("main").getByText("Habitación 102").count()).toBe(0);
    }
    expect(vigilante.tomar()).toEqual([]);
  });

  it("«Reserva»: el huésped que ya se alojó ve el aviso y «Crear cliente a partir de este huésped» abre Clientes precargado; al guardar vuelve a la reserva con TODAS sus habitaciones vinculadas; las habitaciones de una misma reserva no se avisan entre sí", async () => {
    const telefono = "+54 9 299 412-3456";
    const deLaReserva = async (habitacion: string): Promise<string> =>
      String(
        (
          await mundo.mundo.dueno.query<{ id: string }>(
            `select e.reserva_id as id from estadia e join recurso r on r.id = e.recurso_id
              where e.empresa_id = $1 and r.nombre = $2`,
            [mundo.empresa, habitacion],
          )
        ).rows[0]?.id,
      );
    const sinCliente = async (reservaId: string) =>
      contar(
        "select count(*)::text as n from estadia where empresa_id = $1 and reserva_id = $2 and parte_id is null",
        [mundo.empresa, reservaId],
      );
    const agregarHabitacion = async (nombre: string) => {
      await pagina.goto(`${mundo.url}/reservas/habitaciones`);
      await pagina.waitForLoadState("networkidle");
      await pagina.getByRole("button", { name: "Agregar habitación" }).click();
      const alta = pagina.getByRole("dialog");
      await alta.getByLabel("Nombre", { exact: true }).fill(nombre);
      await alta.getByRole("button", { name: "Guardar" }).click();
      await pagina.getByText(nombre, { exact: true }).waitFor();
      await pagina
        .getByRole("listitem")
        .filter({ hasText: nombre })
        .getByRole("button", { name: "Armados" })
        .click();
      const armados = pagina.getByRole("dialog");
      await armados.getByLabel("Doble twin · 2 plazas").check();
      const admitido = pagina.waitForResponse((r) => r.request().method() === "POST");
      await armados.getByRole("button", { name: "Guardar" }).click();
      await admitido;
      await armados.waitFor({ state: "hidden" });
    };
    const cargarReserva = async (
      titular: string,
      tel: string,
      habitaciones: string[],
      dni?: string,
    ) => {
      await pagina.goto(`${mundo.url}/reservas/cargar-reserva`);
      await pagina.waitForLoadState("networkidle");
      const principal = pagina.getByRole("main");
      await principal.getByLabel("Titular", { exact: true }).fill(titular);
      await principal.getByLabel("Teléfono", { exact: true }).fill(tel);
      if (dni !== undefined) {
        await principal.getByLabel("Tipo de documento").selectOption("DNI");
        await principal.getByLabel("Número de documento").fill(dni);
      }
      for (const [i, nombre] of habitaciones.entries()) {
        if (i > 0) await principal.getByRole("button", { name: "Agregar habitación" }).click();
        const grupo = principal.getByRole("group", { name: `Habitación ${i + 1}` });
        await grupo
          .getByLabel("Habitación", { exact: true })
          .selectOption({ label: `${nombre} · Doble` });
        await grupo.getByText("2 noches").waitFor();
      }
      const respuesta = pagina.waitForResponse((r) => r.request().method() === "POST");
      await principal.getByRole("button", { name: "Guardar" }).click();
      await respuesta;
      await pagina.waitForURL("**/reservas/calendario");
    };
    const abrir = async (reservaId: string) => {
      await pagina.goto(`${mundo.url}/reservas/reserva?id=${reservaId}`);
      await pagina.waitForLoadState("networkidle");
      return pagina.getByRole("main");
    };
    const aviso = (principal: Locator) =>
      principal.getByRole("status").filter({ hasText: "Este huésped ya se alojó antes" });
    const crear = (principal: Locator) =>
      principal.getByRole("link", { name: "Crear cliente a partir de este huésped" });

    for (const nombre of ["104", "105", "106", "107", "108"]) await agregarHabitacion(nombre);

    // «Pérez, Ana» se aloja en la «104» (con su teléfono): ya se alojó antes.
    await cargarReserva("Pérez, Ana", telefono, ["104"]);
    const alojada = await deLaReserva("104");
    let principal = await abrir(alojada);
    const registrar = pagina.waitForResponse((r) => r.request().method() === "POST");
    await confirmarEnLaVentana(principal, "Registrar entrada");
    await registrar;
    await principal.getByText("En la casa", { exact: true }).waitFor();

    // Otra reserva con el MISMO teléfono (la «105»): ve el aviso y la acción.
    await cargarReserva("Pérez, Ana", telefono, ["105"]);
    const nueva = await deLaReserva("105");
    principal = await abrir(nueva);
    await aviso(principal).waitFor();
    await crear(principal).waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    // La que ya está en la casa no se avisa a sí misma: lo único que coincide con ella es la otra, que todavía no se alojó.
    principal = await abrir(alojada);
    expect(await aviso(principal).count()).toBe(0);

    // Una reserva de DOS habitaciones con la primera en la casa: lo único que coincide es SU otra habitación, así que no hay aviso ni acción.
    await cargarReserva("Gómez, Luis", "+54 9 299 555-0000", ["106", "107"]);
    const dosHabitaciones = await deLaReserva("106");
    principal = await abrir(dosHabitaciones);
    const entrada = pagina.waitForResponse((r) => r.request().method() === "POST");
    await confirmarEnLaVentana(
      principal.getByRole("listitem").filter({ hasText: "Habitación 106" }),
      "Registrar entrada",
    );
    await entrada;
    await principal.getByText("En la casa", { exact: true }).waitFor();
    principal = await abrir(dosHabitaciones);
    expect(await aviso(principal).count()).toBe(0);
    expect(await crear(principal).count()).toBe(0);

    // «Crear cliente a partir de este huésped»: Clientes viene precargado (el titular entero en «Nombre», «Persona», el teléfono) y no guarda nada hasta que la persona toca «Guardar».
    principal = await abrir(nueva);
    expect(await sinCliente(nueva)).toBe(1);
    await crear(principal).click();
    await pagina.waitForURL(/\/clientes\/nuevo\?/);
    await pagina.waitForLoadState("networkidle");
    const formulario = pagina.getByRole("main");
    expect(await formulario.getByLabel("Nombre", { exact: true }).inputValue()).toBe("Pérez, Ana");
    expect(await formulario.getByLabel("Teléfono (opcional)").inputValue()).toBe(telefono);
    expect(await formulario.getByLabel("Persona / Empresa").inputValue()).toBe("HUMANA");
    expect(await formulario.getByLabel("Apellido (opcional)").inputValue()).toBe("");
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(await sinCliente(nueva)).toBe(1);
    const guardado = pagina.waitForResponse((r) => r.request().method() === "POST");
    await formulario.getByRole("button", { name: "Guardar", exact: true }).click();
    await guardado;
    // La entrada de la «102», con documento, ya dejó la ficha de «Pérez, Ana» (DEC-RES-105): Clientes avisa el posible duplicado y no escribe hasta «Guardar igual».
    expect(await sinCliente(nueva)).toBe(1);
    const igual = pagina.waitForResponse((r) => r.request().method() === "POST");
    await formulario.getByRole("button", { name: "Guardar igual" }).click();
    await igual;

    // Al guardar vuelve a la reserva (pasando por la página que vincula): todas sus habitaciones quedan con el cliente creado.
    await pagina.waitForURL(`${mundo.url}/reservas/reserva?id=${nueva}`);
    await pagina.waitForLoadState("networkidle");
    expect(await sinCliente(nueva)).toBe(0);
    expect(
      await contar(
        `select count(*)::text as n from estadia e join parte p on p.id = e.parte_id
          where e.empresa_id = $1 and e.reserva_id = $2 and p.nombre = 'Pérez, Ana'`,
        [mundo.empresa, nueva],
      ),
    ).toBe(1);
    expect(
      await contar(
        "select count(*)::text as n from parte where empresa_id = $1 and nombre = 'Pérez, Ana'",
        [mundo.empresa],
      ),
      // La de la entrada con documento y la que se acaba de crear.
    ).toBe(2);
    expect(
      await contar(
        `select count(*)::text as n from auditoria_empresa a join estadia e on e.id::text = a.entidad_id
          where a.empresa_id = $1 and e.reserva_id = $2 and a.accion = 'ESTADIA_VINCULADA_CON_CLIENTE'`,
        [mundo.empresa, nueva],
      ),
    ).toBe(1);
    // Ya vinculada, el aviso queda y la acción no se ofrece más.
    principal = pagina.getByRole("main");
    await aviso(principal).waitFor();
    expect(await crear(principal).count()).toBe(0);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);

    // Con el documento de una ficha que ya existe (la que dejó la entrada de la «102»): en vez de crear otra, «Vincular cliente» con esa, preguntando con su nombre.
    await cargarReserva("Ana P.", "+54 9 299 555-1111", ["108"], "12345678");
    const conDocumento = await deLaReserva("108");
    principal = await abrir(conDocumento);
    expect(await crear(principal).count()).toBe(0);
    await principal.getByRole("button", { name: "Vincular cliente" }).first().click();
    const vincular = pagina.getByRole("dialog", { name: "Vincular cliente" });
    await vincular.getByText("¿Vincular a Pérez, Ana? No se puede deshacer.").waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    const vinculo = pagina.waitForResponse((r) => r.request().method() === "POST");
    await vincular.getByRole("button", { name: "Vincular cliente" }).dblclick();
    await vinculo;
    await vincular.waitFor({ state: "hidden" });
    expect(await sinCliente(conDocumento)).toBe(0);
    expect(
      await contar(
        "select count(*)::text as n from parte where empresa_id = $1 and documento_numero = '12345678'",
        [mundo.empresa],
      ),
    ).toBe(1);

    // La página de vuelta con identificadores que no sirven termina en la ficha con el mensaje general y no vincula nada.
    await pagina.goto(
      `${mundo.url}/reservas/vincular-cliente?reservaId=${dosHabitaciones}&parteId=00000000-0000-4000-8000-000000000000`,
    );
    await pagina.getByText("Esta acción no está permitida").waitFor();
    expect(await sinCliente(dosHabitaciones)).toBe(2);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("«Cortesías»: desde el menú se llega al reporte del mes; el período viaja en la dirección y sin noches sin cargo dice «Sin resultados»", async () => {
    await pagina.goto(`${mundo.url}/reservas/calendario`);
    await pagina.waitForLoadState("networkidle");
    const menu = await abrirAreaDelMenu(pagina, "Ventas");
    await menu.getByRole("link", { name: "Cortesías", exact: true }).click();
    await pagina.waitForURL("**/reservas/cortesias");
    await pagina.goto(`${mundo.url}/reservas/cortesias`);
    await pagina.waitForLoadState("networkidle");
    const principal = pagina.getByRole("main");
    await principal.getByText("Sin resultados", { exact: true }).waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await principal.getByLabel("Desde", { exact: true }).fill("2026-01-01");
    await principal.getByRole("button", { name: "Aplicar filtros" }).click();
    await pagina.waitForURL(/\/reservas\/cortesias\?desde=2026-01-01&hasta=\d{4}-\d{2}-\d{2}$/);
    await principal.getByText("Sin resultados", { exact: true }).waitFor();
    // «Desde» posterior a «Hasta»: se dice, el filtro queda y corrigiendo la fecha vuelve el reporte (DEC-PAN-138).
    const desdeBueno = await principal.getByLabel("Desde", { exact: true }).inputValue();
    await principal.getByLabel("Desde", { exact: true }).fill("2099-01-01");
    await principal.getByRole("button", { name: "Aplicar filtros" }).click();
    await principal.getByText("La fecha «desde» es posterior a «hasta».").waitFor();
    await principal.getByLabel("Desde", { exact: true }).fill(desdeBueno);
    await principal.getByRole("button", { name: "Aplicar filtros" }).click();
    await principal.getByText("Sin resultados", { exact: true }).waitFor();
    expect(vigilante.tomar()).toEqual([]);
  });

  /** Una reserva de dos noches con su precio pactado (200 en total), sembrada con los casos de uso: ninguna pantalla pacta todavía un precio por noche. */
  const sembrarReservaConPrecio = async (): Promise<string> => {
    const { dueno, propia } = mundo.mundo;
    const una = async (sql: string) =>
      (await dueno.query<{ v: string }>(sql, [mundo.empresa])).rows[0]?.v as string;
    const sucursal = await una(
      "select id as v from sucursal where empresa_id = $1 order by creado_en limit 1",
    );
    const persona = await una(
      "select persona_id as v from membresia where empresa_id = $1 and rol = 'GERENTE' limit 1",
    );
    const entorno = crearEntornoDeReservas(propia.base, 2);
    try {
      const casos = armarCasosDeReservas(entorno);
      const ctx = {
        // La puerta por la que entra el gerente es la marca del recorrido.
        ...comoEmpresa(empresaId(mundo.empresa), personaId(persona), mundo.mundo.marcaA),
        ahora: new Date(),
      };
      const valor = <T>(r: { ok: true; valor: T } | { ok: false; error: unknown }): T => {
        if (!r.ok) throw new Error(`se esperaba ok y fue ${JSON.stringify(r.error)}`);
        return r.valor;
      };
      const tipo = valor(
        await casos.crearTipoDeHabitacion(ctx, {
          id: randomUUID(),
          sucursalId: sucursal,
          nombre: "Con precio",
          encuadre: "HOSPEDAJE",
          capacidad: {
            maximoAdultos: 2,
            maximoMenores: 0,
            plazas: 2,
            plazasEnCamaCompartida: 0,
            maximoCamasExtra: 0,
            maximoCunas: 0,
          },
        }),
      ).tipo.id;
      const habitacion = valor(
        await casos.crearHabitacion(ctx, {
          id: randomUUID(),
          sucursalId: sucursal,
          nombre: "301",
          tipoId: tipo,
        }),
      ).habitacion.id;
      const dia = (n: number) => valor(sumarDiasCiviles(hoyDeNegocio(), n));
      const estadiaId = randomUUID();
      const { reserva } = valor(
        await casos.crearReserva(ctx, {
          id: randomUUID(),
          habitaciones: [
            {
              id: estadiaId,
              habitacionId: habitacion,
              entrada: dia(20),
              salida: dia(22),
              titular: "Gómez, Luz",
              adultos: 2,
              menores: 0,
            },
          ],
        }),
      );
      const producto = await productoDeBase(dueno, empresaId(mundo.empresa), {
        nombre: "Alojamiento",
      });
      valor(
        await casos.pactarPrecio(ctx, {
          id: randomUUID(),
          estadiaId,
          productoId: producto,
          total: "200",
        }),
      );
      return reserva.id;
    } finally {
      await entorno.cerrar();
    }
  };

  it("«Reserva», el precio de una noche: «Editar» el importe con su motivo, «Quitar» la otra y «Copiar» la primera; cada cambio queda auditado una vez", async () => {
    const reservaId = await sembrarReservaConPrecio();
    await pagina.goto(`${mundo.url}/reservas/reserva?id=${reservaId}`);
    await pagina.waitForLoadState("networkidle");
    const principal = pagina.getByRole("main");
    const total = (importe: string) => principal.getByRole("row", { name: `Total $ ${importe}` });
    const filas = principal.getByRole("row", { name: /^\d{2}\/\d{2}\/\d{4}/ });
    await total("200,00").waitFor();
    await filas.first().getByRole("button", { name: "Editar" }).click();
    const editar = pagina.getByRole("dialog", { name: /^Editar · Habitación 301 · / });
    // La empresa del recorrido no tiene el catálogo y aun así ve el nombre de lo cobrado (DEC-RES-081).
    await editar.getByLabel("Importe · Alojamiento").fill("150");
    await editar.getByLabel("Motivo", { exact: true }).fill("Temporada");
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await editar.getByRole("button", { name: "Guardar" }).dblclick();
    await total("250,00").waitFor();
    await filas.last().getByRole("button", { name: "Quitar" }).click();
    const quitar = pagina.getByRole("dialog", { name: /^Quitar · Habitación 301 · / });
    await quitar.getByLabel("Motivo", { exact: true }).fill("Error de carga");
    await quitar.getByRole("button", { name: "Quitar" }).click();
    // Con una noche sin precio, la suma se anuncia como parcial.
    const parcial = principal.getByRole("row", { name: "Total parcial $ 150,00" });
    await parcial.waitFor();
    await filas.first().getByRole("button", { name: "Copiar" }).click();
    await total("300,00").waitFor();
    expect(
      await contar(
        "select count(*)::text as n from auditoria_empresa where empresa_id = $1 and accion in ('PRECIO_AJUSTADO', 'PRECIO_QUITADO')",
        [mundo.empresa],
      ),
    ).toBe(2);
    // «Poner precio» a mano a la noche que se quedó sin él, con DOBLE toque: un solo pacto.
    await filas.last().getByRole("button", { name: "Quitar" }).click();
    await quitar.getByLabel("Motivo", { exact: true }).fill("Se cobra aparte");
    await quitar.getByRole("button", { name: "Quitar" }).click();
    await parcial.waitFor();
    await principal.getByRole("button", { name: "Poner precio" }).click();
    const ponerPrecio = pagina.getByRole("dialog", { name: "Poner precio · Habitación 301" });
    await ponerPrecio.getByLabel("Total de las noches sin precio").fill("150");
    // El reparto lo muestra el servidor antes de dejar guardar.
    await ponerPrecio.getByText("1 noche", { exact: true }).waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await ponerPrecio.getByRole("button", { name: "Guardar" }).dblclick();
    await total("300,00").waitFor();
    expect(
      await contar(
        "select count(*)::text as n from auditoria_empresa where empresa_id = $1 and accion = 'PRECIO_PACTADO'",
        [mundo.empresa],
      ),
    ).toBe(3);
    // La cortesía de una noche, con DOBLE toque: queda una y figura en «Cortesías».
    await filas.first().getByRole("button", { name: "Dar una noche de cortesía" }).click();
    const cortesia = pagina.getByRole("dialog", {
      name: /^Dar una noche de cortesía · Habitación 301 · /,
    });
    await cortesia.getByLabel("Motivo", { exact: true }).fill("Aniversario");
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await cortesia.getByRole("button", { name: "Guardar" }).dblclick();
    await total("150,00").waitFor();
    await pagina.goto(`${mundo.url}/reservas/cortesias`);
    await pagina.waitForLoadState("networkidle");
    await pagina
      .getByRole("main")
      .getByRole("row", { name: /1 noche$/ })
      .waitFor();
    expect(vigilante.tomar()).toEqual([]);
  });

  /** 390, 360 y letra de 28: lo que pide Diseño en el celular. Deja la página como estaba. */
  const enCelular = async (mirar: (ancho: number) => Promise<void>): Promise<void> => {
    try {
      for (const [ancho, letra] of [
        [390, ""],
        [360, ""],
        [390, "28px"],
      ] as const) {
        await pagina.setViewportSize({ width: ancho, height: 800 });
        await pagina.evaluate(`document.documentElement.style.fontSize = "${letra}"`);
        await mirar(ancho);
      }
    } finally {
      await pagina.evaluate(`document.documentElement.style.fontSize = ""`);
      await pagina.setViewportSize({ width: 1280, height: 720 });
    }
  };

  it("bloquea la «301» con una reserva: avisa, «Bloquear igual» con DOBLE toque deja UN bloqueo y la reserva queda «Para resolver»", async () => {
    const estadia = (
      await mundo.mundo.dueno.query<{ recurso: string; entrada: string; salida: string }>(
        `select e.recurso_id as recurso, e.entrada::text as entrada, e.salida::text as salida from estadia e join recurso r on r.id = e.recurso_id
          where e.empresa_id = $1 and r.nombre = '301'`,
        [mundo.empresa],
      )
    ).rows[0];
    if (estadia === undefined) throw new Error("falta la reserva de la 301");
    await pagina.goto(`${mundo.url}/reservas/bloqueos`);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("button", { name: "Bloquear habitación" }).click();
    const alta = pagina.getByRole("dialog");
    await alta.getByLabel("Habitación", { exact: true }).selectOption(estadia.recurso);
    await alta.getByRole("textbox", { name: "Desde" }).fill(estadia.entrada);
    await alta.getByRole("textbox", { name: "Hasta" }).fill(estadia.salida);
    await alta.getByLabel("Motivo", { exact: true }).fill("Humedad");
    await alta.getByText(/^Hay 1 reserva en esas noches\./).waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await enCelular(async (ancho) => {
      expect(await pagina.evaluate<number>("document.documentElement.scrollWidth")).toBe(ancho);
      expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
      await alta.getByRole("button", { name: "Bloquear igual" }).scrollIntoViewIfNeeded();
    });
    const respuesta = pagina.waitForResponse((r) => r.request().method() === "POST");
    await alta.getByRole("button", { name: "Bloquear igual" }).dblclick();
    await respuesta;
    await pagina.getByRole("heading", { name: "Para resolver" }).waitFor();
    await pagina.getByText(/^Gómez, Luz · 301 · /).waitFor();
    expect(
      await contar(
        "select count(*)::text as n from bloqueo where empresa_id = $1 and motivo = 'Humedad'",
        [mundo.empresa],
      ),
    ).toBe(1);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    // En el Calendario se ven los dos: la reserva y, en su franja, el bloqueo; los dos se pueden tocar.
    await pagina.goto(`${mundo.url}/reservas/calendario?desde=${estadia.entrada}`);
    await pagina.waitForLoadState("networkidle");
    const grilla = pagina.getByRole("main").getByRole("region", { name: "Calendario" });
    const tocarLasDos = async (): Promise<void> => {
      for (const barra of [/Humedad/, /Gómez, Luz/]) {
        await grilla.getByRole("button", { name: barra }).first().click();
        await pagina.getByRole("dialog").getByRole("button", { name: "Cerrar" }).click();
      }
    };
    await tocarLasDos();
    await enCelular(async (ancho) => {
      expect(await pagina.evaluate<number>("document.documentElement.scrollWidth")).toBe(ancho);
      expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
      await tocarLasDos();
    });
    // La 301 es la única de su tipo: se agrega la 302 para tener adónde cambiar.
    await pagina.goto(`${mundo.url}/reservas/habitaciones`);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("button", { name: "Agregar habitación" }).click();
    const nueva = pagina.getByRole("dialog");
    await nueva.getByLabel("Nombre", { exact: true }).fill("302");
    await nueva.getByLabel("Tipo").selectOption({ label: "Con precio" });
    await nueva.getByRole("button", { name: "Guardar" }).click();
    await pagina.getByText("302", { exact: true }).waitFor();
    // En el celular (390 y 360, y con letra de 28) «Bloqueos» y sus ventanas no se corren de costado.
    try {
      for (const [ancho, letra] of [
        [390, ""],
        [360, ""],
        [390, "28px"],
      ] as const) {
        await pagina.setViewportSize({ width: ancho, height: 800 });
        await pagina.goto(`${mundo.url}/reservas/bloqueos`);
        await pagina.waitForLoadState("networkidle");
        await pagina.evaluate(`document.documentElement.style.fontSize = "${letra}"`);
        expect(await pagina.evaluate<number>("document.documentElement.scrollWidth")).toBe(ancho);
        expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
        await pagina.getByRole("button", { name: "Cambiar habitación" }).click();
        const hoja = pagina.getByRole("dialog");
        await hoja.getByLabel("Habitación", { exact: true }).waitFor();
        expect(await pagina.evaluate<number>("document.documentElement.scrollWidth")).toBe(ancho);
        expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
        await hoja.getByRole("button", { name: "Cancelar" }).click();
      }
    } finally {
      await pagina.setViewportSize({ width: 1280, height: 720 });
    }
    // «Cambiar habitación» desde «Para resolver», con DOBLE toque: sale de la lista.
    await pagina.goto(`${mundo.url}/reservas/bloqueos`);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("button", { name: "Cambiar habitación" }).click();
    const cambiar = pagina.getByRole("dialog", { name: "Cambiar habitación · Gómez, Luz" });
    await cambiar.getByLabel("Habitación", { exact: true }).waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await cambiar.getByRole("button", { name: "Cambiar habitación" }).dblclick();
    await pagina.getByRole("heading", { name: "Para resolver" }).waitFor({ state: "detached" });
    expect(vigilante.tomar()).toEqual([]);
  });

  /** La habitación «401» (de un tipo propio) con una reserva que entra hoy; devuelve el id de la reserva. */
  const sembrarLlegadaDeHoy = async (): Promise<string> => {
    const { dueno, propia } = mundo.mundo;
    const una = async (sql: string) =>
      (await dueno.query<{ v: string }>(sql, [mundo.empresa])).rows[0]?.v as string;
    const sucursal = await una(
      "select sucursal_id as v from recurso where empresa_id = $1 and nombre = '301'",
    );
    const persona = await una(
      "select persona_id as v from membresia where empresa_id = $1 and rol = 'GERENTE' limit 1",
    );
    const entorno = crearEntornoDeReservas(propia.base, 2);
    try {
      const casos = armarCasosDeReservas(entorno);
      const ctx = {
        ...comoEmpresa(empresaId(mundo.empresa), personaId(persona), mundo.mundo.marcaA),
        ahora: new Date(),
      };
      const valor = <T>(r: { ok: true; valor: T } | { ok: false; error: unknown }): T => {
        if (!r.ok) throw new Error(`sembrar: ${JSON.stringify(r.error)}`);
        return r.valor;
      };
      const tipo = valor(
        await casos.crearTipoDeHabitacion(ctx, {
          id: randomUUID(),
          sucursalId: sucursal,
          nombre: "Por horas",
          encuadre: "HOSPEDAJE",
          capacidad: {
            maximoAdultos: 2,
            maximoMenores: 0,
            plazas: 2,
            plazasEnCamaCompartida: 0,
            maximoCamasExtra: 0,
            maximoCunas: 0,
          },
        }),
      ).tipo.id;
      const habitacion = valor(
        await casos.crearHabitacion(ctx, {
          id: randomUUID(),
          sucursalId: sucursal,
          nombre: "401",
          tipoId: tipo,
        }),
      ).habitacion.id;
      const dia = (n: number) => valor(sumarDiasCiviles(hoyDeNegocio(), n));
      const { reserva } = valor(
        await casos.crearReserva(ctx, {
          id: randomUUID(),
          habitaciones: [
            {
              id: randomUUID(),
              habitacionId: habitacion,
              entrada: dia(0),
              salida: dia(1),
              titular: "Ríos, Eva",
              adultos: 1,
              menores: 0,
            },
          ],
        }),
      );
      return reserva.id;
    } finally {
      await entorno.cerrar();
    }
  };

  it("bloquea seis horas desde el menú «Bloqueos»: la entrada se rechaza diciendo cómo seguir; se levanta y la entrada se registra", async () => {
    const reservaId = await sembrarLlegadaDeHoy();
    // Un horario en curso: empezó hace una hora y termina en cinco (puede cruzar la medianoche).
    const enArgentina = (horas: number): { dia: string; hora: string } => {
      const iso = new Date(Date.now() + (horas - 3) * 3_600_000).toISOString();
      return { dia: iso.slice(0, 10), hora: iso.slice(11, 16) };
    };
    const inicio = enArgentina(-1);
    const fin = enArgentina(5);
    await pagina.goto(`${mundo.url}/reservas/calendario`);
    await pagina.waitForLoadState("networkidle");
    const menu = await abrirAreaDelMenu(pagina, "Ventas");
    await menu.getByRole("link", { name: "Bloqueos", exact: true }).click();
    await pagina.waitForURL("**/reservas/bloqueos");
    await pagina.getByRole("button", { name: "Bloquear habitación" }).click();
    const alta = pagina.getByRole("dialog");
    await alta.getByLabel("Habitación", { exact: true }).selectOption({ label: "401" });
    const desde = alta.getByRole("group", { name: "Desde" });
    const hasta = alta.getByRole("group", { name: "Hasta" });
    await desde.getByLabel("Hora", { exact: true }).fill(inicio.hora);
    await desde.getByRole("textbox", { name: "Desde" }).fill(inicio.dia);
    await hasta.getByRole("textbox", { name: "Hasta" }).fill(fin.dia);
    await hasta.getByLabel("Hora", { exact: true }).fill(fin.hora);
    await alta.getByLabel("Motivo", { exact: true }).fill("Fumigación");
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await enCelular(async (ancho) => {
      expect(await pagina.evaluate<number>("document.documentElement.scrollWidth")).toBe(ancho);
      expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    });
    const respuesta = pagina.waitForResponse((r) => r.request().method() === "POST");
    await alta.getByRole("button", { name: /^(Guardar|Bloquear igual)$/ }).dblclick();
    await respuesta;
    await alta.waitFor({ state: "detached" });
    const dma = (dia: string) => dia.split("-").reverse().join("/");
    const renglon = pagina.getByRole("listitem").filter({ hasText: "Fumigación" });
    await renglon
      .getByText(`${dma(inicio.dia)} ${inicio.hora} – ${dma(fin.dia)} ${fin.hora}`)
      .waitFor();
    expect(
      await contar(
        "select count(*)::text as n from bloqueo where empresa_id = $1 and motivo = 'Fumigación'",
        [mundo.empresa],
      ),
    ).toBe(1);

    await pagina.goto(`${mundo.url}/reservas/reserva?id=${reservaId}`);
    await pagina.waitForLoadState("networkidle");
    const principal = pagina.getByRole("main");
    await confirmarEnLaVentana(principal, "Registrar entrada");
    const ventana = pagina.getByRole("dialog");
    await ventana
      .getByText(
        "La habitación está bloqueada. Cambiá de habitación, o pedile a un gerente que levante el bloqueo.",
      )
      .first()
      .waitFor();
    await ventana.getByRole("button", { name: "Volver" }).click();

    await pagina.goto(`${mundo.url}/reservas/bloqueos`);
    await pagina.waitForLoadState("networkidle");
    await renglon.getByRole("button", { name: "Levantar" }).click();
    await pagina.getByRole("dialog").getByRole("button", { name: "Levantar" }).click();
    await pagina.getByRole("dialog").waitFor({ state: "detached" });

    await pagina.goto(`${mundo.url}/reservas/reserva?id=${reservaId}`);
    await pagina.waitForLoadState("networkidle");
    await confirmarEnLaVentana(principal, "Registrar entrada");
    await principal.getByRole("button", { name: "Registrar salida" }).waitFor();
    expect(vigilante.tomar()).toEqual([]);
  });

  it("uno que terminó solo sigue en «Bloqueos», al final, diciendo cuándo y sin «Levantar»", async () => {
    // Ni la pantalla ni el caso de uso cargan uno ya terminado: se escribe por el repositorio, de hace tres horas a hace una, sin esperar al reloj.
    const { dueno, propia } = mundo.mundo;
    const una = async (sql: string) =>
      (await dueno.query<{ v: string }>(sql, [mundo.empresa])).rows[0]?.v as string;
    const enArgentina = (horas: number): { dia: string; hora: string } => {
      const iso = new Date(Date.now() + (horas - 3) * 3_600_000).toISOString();
      return { dia: iso.slice(0, 10), hora: iso.slice(11, 16) };
    };
    const inicio = enArgentina(-3);
    const fin = enArgentina(-1);
    const habitacionId = await una(
      "select id as v from recurso where empresa_id = $1 and nombre = '302'",
    );
    const sucursalId = await una(
      "select sucursal_id as v from recurso where empresa_id = $1 and nombre = '302'",
    );
    const persona = await una(
      "select persona_id as v from membresia where empresa_id = $1 and rol = 'GERENTE' limit 1",
    );
    const empresa = empresaId(mundo.empresa);
    const entorno = crearEntornoDeReservas(propia.base, 2);
    try {
      const contexto = {
        ...comoEmpresa(empresa, personaId(persona), mundo.mundo.marcaA),
        ahora: new Date(),
      };
      const id = randomUUID();
      await entorno.ejecutar({ contexto }, async (tx) => {
        const creado = await tx.bloqueos.insertar(empresa, {
          id,
          sucursalId,
          habitacionId,
          desde: inicio.dia,
          hasta: fin.dia,
          horaDesde: inicio.hora,
          horaHasta: fin.hora,
          sinFin: false,
          motivo: "Desinfección",
          creadoPor: persona,
          dadoDeAltaEn: contexto.ahora,
        });
        if (creado === undefined) throw new Error("sembrar: no se escribió el bloqueo");
        // Si cruza la medianoche saca una noche, como en el alta.
        if (inicio.dia < fin.dia) {
          await tx.bloqueos.ocupar(empresa, {
            sucursalId,
            habitacionId,
            bloqueoId: id,
            desde: inicio.dia,
            hasta: fin.dia,
            creadaEn: contexto.ahora,
          });
        }
        return { ok: true as const, valor: null };
      });
    } finally {
      await entorno.cerrar();
    }
    await pagina.goto(`${mundo.url}/reservas/calendario`);
    await pagina.waitForLoadState("networkidle");
    const menu = await abrirAreaDelMenu(pagina, "Ventas");
    await menu.getByRole("link", { name: "Bloqueos", exact: true }).click();
    await pagina.waitForURL("**/reservas/bloqueos");
    const renglon = pagina.getByRole("listitem").filter({ hasText: "Desinfección" });
    const dma = fin.dia.split("-").reverse().join("/");
    await renglon.getByText(`El bloqueo terminó el ${dma} a las ${fin.hora}.`).waitFor();
    expect(await renglon.getByRole("button").count()).toBe(0);
    await enCelular(async (ancho) => {
      expect(await pagina.evaluate<number>("document.documentElement.scrollWidth")).toBe(ancho);
      expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    });
    expect(vigilante.tomar()).toEqual([]);
  });

  it("«Sin precio»: desde el menú se llega a las habitaciones sin precio y de ahí a la reserva", async () => {
    await pagina.goto(`${mundo.url}/reservas/calendario`);
    await pagina.waitForLoadState("networkidle");
    const menu = await abrirAreaDelMenu(pagina, "Ventas");
    await menu.getByRole("link", { name: "Sin precio", exact: true }).click();
    await pagina.waitForURL("**/reservas/sin-precio");
    await pagina.goto(`${mundo.url}/reservas/sin-precio`);
    await pagina.waitForLoadState("networkidle");
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await pagina.getByRole("main").getByRole("link", { name: "Ver reserva" }).first().click();
    await pagina.waitForURL(/\/reservas\/reserva\?id=/);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("«Cuentas abiertas»: desde el menú se llega a las que salieron con algo pendiente y de ahí a «Ver cuenta»", async () => {
    await pagina.goto(`${mundo.url}/reservas/calendario`);
    await pagina.waitForLoadState("networkidle");
    const menu = await abrirAreaDelMenu(pagina, "Ventas");
    await menu.getByRole("link", { name: "Cuentas abiertas", exact: true }).click();
    await pagina.waitForURL("**/reservas/cuentas-abiertas");
    await pagina.goto(`${mundo.url}/reservas/cuentas-abiertas`);
    await pagina.waitForLoadState("networkidle");
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await pagina.getByRole("main").getByRole("link", { name: "Ver cuenta" }).first().click();
    await pagina.waitForURL(/\/reservas\/cuenta\?estadia=/);
    // Una dirección de página que no sirve: se dice, y la pestaña sigue ahí para volver a empezar.
    await pagina.goto(
      `${mundo.url}/reservas/cuentas-abiertas?despuesEntrada=ayer&despuesEstadia=1`,
    );
    await pagina.getByText("Esta acción no está permitida").waitFor();
    await pagina.getByRole("main").getByRole("link", { name: "Cuentas abiertas" }).click();
    await pagina.getByRole("main").getByRole("link", { name: "Ver cuenta" }).first().waitFor();
    expect(vigilante.tomar()).toEqual([]);
  });

  it("«Configuración»: desde Cuenta, sin el plan «Cobro de señas» no se puede encender; con el plan está encendido sin tocarlo, se apaga con DOBLE toque (UN cambio) y se vuelve a encender", async () => {
    const cambios = () =>
      contar("select count(*)::text as n from interruptor_de_empresa where empresa_id = $1", [
        mundo.empresa,
      ]);
    await pagina.goto(`${mundo.url}/cuenta`);
    await pagina.getByRole("link", { name: "Configuración", exact: true }).first().click();
    await pagina.waitForURL(`${mundo.url}/configuracion`);
    await pagina.waitForLoadState("networkidle");
    // La fila del cobro de señas: la pantalla puede juntar opciones de otros módulos.
    const principal = pagina
      .getByRole("main")
      .getByRole("listitem")
      .filter({ has: pagina.getByRole("heading", { name: "Cobro de señas" }) });
    await principal.getByText("Apagado", { exact: true }).waitFor();
    expect(await principal.getByRole("button", { name: "Encender" }).isDisabled()).toBe(true);
    await principal.getByText("Esta función no está incluida en el plan de la empresa.").waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);

    // La plataforma se la da a la empresa: rige sin que el negocio toque nada.
    await mundo.mundo.dueno.query(
      `insert into ajuste_de_perilla (tenant_id, empresa_id, perilla, numero, valor, vigente_desde, motivo, asignado_por, creado_en)
       select tenant_id, id, 'cobro_de_senas', 1, '1', $2, 'prueba', 'prueba', $2 from empresa where id = $1`,
      [mundo.empresa, "2020-01-01T00:00:00Z"],
    );
    await pagina.reload();
    await pagina.waitForLoadState("networkidle");
    await principal.getByText("Encendido", { exact: true }).waitFor();
    const respuesta = pagina.waitForResponse((r) => r.request().method() === "POST");
    await principal.getByRole("button", { name: "Apagar" }).dblclick();
    await respuesta;
    await principal.getByText("Apagado", { exact: true }).waitFor();
    expect(await cambios()).toBe(1);

    // Pasada la espera del doble toque, se vuelve a encender.
    await pagina.waitForTimeout(700);
    await principal.getByRole("button", { name: "Encender" }).click();
    await principal.getByText("Encendido", { exact: true }).waitFor();
    expect(await cambios()).toBe(2);

    // En el celular, con 390 y 360 de ancho y con letra de 28: sin desplazamiento al costado, botones tocables y sin faltas de accesibilidad.
    const antes = pagina.viewportSize();
    for (const [ancho, letra] of [
      [390, ""],
      [360, ""],
      [360, "28px"],
    ] as const) {
      await pagina.setViewportSize({ width: ancho, height: 800 });
      await pagina.evaluate(`document.documentElement.style.fontSize = "${letra}"`);
      expect(await auditarPantallaChica(pagina), `${ancho} ${letra}`).toEqual([]);
      expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    }
    await pagina.evaluate('document.documentElement.style.fontSize = ""');
    if (antes !== null) await pagina.setViewportSize(antes);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("menú → «Calendario»: un bloqueo de 6 horas dice sus dos horas y uno sin fin, «Sin fecha de fin»; cada ventana lo dice entero; en 390, 360 y letra de 28 no se corre", async () => {
    const { dueno, propia } = mundo.mundo;
    const una = async (sql: string) =>
      (await dueno.query<{ v: string }>(sql, [mundo.empresa])).rows[0]?.v as string;
    const sucursal = await una(
      "select id as v from sucursal where empresa_id = $1 order by creado_en limit 1",
    );
    const persona = await una(
      "select persona_id as v from membresia where empresa_id = $1 and rol = 'GERENTE' limit 1",
    );
    const tipo = await una(
      "select id as v from categoria_de_recurso where empresa_id = $1 and nombre = 'Doble'",
    );
    const manana = sumarDiasCiviles(hoyDeNegocio(), 1);
    if (!manana.ok) throw new Error(manana.error);
    const dia = manana.valor;
    const entorno = crearEntornoDeReservas(propia.base, 2);
    const casos = armarCasosDeReservas(entorno);
    const ctx = {
      ...comoEmpresa(empresaId(mundo.empresa), personaId(persona), mundo.mundo.marcaA),
      ahora: new Date(),
    };
    const ids: string[] = [];
    try {
      // La pantalla «Bloqueos» todavía no carga horas: se siembran con los casos de uso reales.
      for (const [nombre, motivo, horario] of [
        ["601", "Fumigación", { hasta: dia, horaDesde: "10:00", horaHasta: "16:00" }],
        ["602", "Rotura", { sinFin: true }],
      ] as const) {
        const habitacion = await casos.crearHabitacion(ctx, {
          id: randomUUID(),
          sucursalId: sucursal,
          nombre,
          tipoId: tipo,
        });
        if (!habitacion.ok) throw new Error(JSON.stringify(habitacion.error));
        const bloqueoId = randomUUID();
        ids.push(bloqueoId);
        const bloqueo = await casos.crearBloqueo(ctx, {
          id: bloqueoId,
          habitacionId: habitacion.valor.habitacion.id,
          desde: dia,
          motivo,
          ...horario,
        });
        if (!bloqueo.ok) throw new Error(JSON.stringify(bloqueo.error));
      }
    } catch (error) {
      await entorno.cerrar();
      throw error;
    }

    await pagina.goto(`${mundo.url}/reservas/habitaciones`);
    await pagina.waitForLoadState("networkidle");
    const menu = await abrirAreaDelMenu(pagina, "Ventas");
    await menu.getByRole("link", { name: "Calendario", exact: true }).click();
    await pagina.waitForURL("**/reservas/calendario");
    const principal = pagina.getByRole("main");
    // El menú carga la página entera: antes de escribir la fecha, la pantalla tiene que estar hidratada (las medidas de la grilla las pone el navegador recién ahí). Lo escrito antes no navega.
    await principal.locator("[role=region] > [style]").waitFor({ state: "attached" });
    await principal.getByLabel("Fecha", { exact: true }).fill(dia);
    await pagina.waitForURL(new RegExp(`desde=${dia}$`));
    await pagina.waitForLoadState("networkidle");
    const grilla = principal.getByRole("region", { name: "Calendario" });
    const fecha = dia.split("-").reverse().join("/");
    const delDia = grilla.getByRole("button", { name: /Bloqueo, 601/ });
    const sinFin = grilla.getByRole("button", { name: /Sin fecha de fin.*602/ });
    await delDia.getByText("10:00 –", { exact: true }).waitFor();
    await delDia.getByText("16:00", { exact: true }).waitFor();
    const mirarLasDos = async (): Promise<void> => {
      for (const [barra, linea] of [
        [delDia, `${fecha} 10:00 – ${fecha} 16:00`],
        [sinFin, `${fecha} · Sin fecha de fin`],
      ] as const) {
        await barra.click();
        const ventana = pagina.getByRole("dialog");
        await ventana.getByText(linea, { exact: true }).waitFor();
        await ventana.getByRole("link", { name: "Bloqueos" }).waitFor();
        expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
        await ventana.getByRole("button", { name: "Cerrar" }).click();
        await ventana.waitFor({ state: "hidden" });
      }
    };
    await mirarLasDos();
    try {
      for (const [ancho, letra] of [
        [390, ""],
        [360, ""],
        [360, "28px"],
      ] as const) {
        await pagina.setViewportSize({ width: ancho, height: 800 });
        await pagina.evaluate(`document.documentElement.style.fontSize = "${letra}"`);
        expect(await pagina.evaluate<number>("document.documentElement.scrollWidth")).toBe(ancho);
        expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
        await mirarLasDos();
      }
    } finally {
      await pagina.setViewportSize({ width: 1280, height: 720 });
    }
    // Levantados antes de empezar: ya no bloquean, así que no se dibujan ni se anuncia su hora.
    try {
      for (const bloqueoId of ids) {
        const levantado = await casos.levantarBloqueo(ctx, { bloqueoId });
        if (!levantado.ok) throw new Error(JSON.stringify(levantado.error));
      }
    } finally {
      await entorno.cerrar();
    }
    await pagina.reload();
    await pagina.waitForLoadState("networkidle");
    await grilla.getByText("601", { exact: true }).waitFor();
    expect(await delDia.count()).toBe(0);
    expect(await sinFin.count()).toBe(0);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("«Cargar reserva» con un grupo que no entra: dice cuántas habitaciones hacen falta; con un tipo más grande libre lo recomienda y «Elegir» lo deja puesto; se puede «Guardar» igual y «Editar» avisa", async () => {
    const { dueno, propia } = mundo.mundo;
    const una = async (sql: string) =>
      (await dueno.query<{ v: string }>(sql, [mundo.empresa])).rows[0]?.v as string;
    const sucursal = await una(
      "select id as v from sucursal where empresa_id = $1 order by creado_en limit 1",
    );
    const persona = await una(
      "select persona_id as v from membresia where empresa_id = $1 and rol = 'GERENTE' limit 1",
    );
    const doble = await una("select id as v from recurso where empresa_id = $1 and nombre = '102'");
    const capturas = process.env["PEDERNAL_CAPTURAS"];
    const foto = async (nombre: string, ancho: number): Promise<void> => {
      if (capturas === undefined) return;
      await pagina.screenshot({ path: `${capturas}/${nombre}-${ancho}.png`, fullPage: true });
    };
    const dia = (n: number): string => {
      const r = sumarDiasCiviles(hoyDeNegocio(), n);
      if (!r.ok) throw new Error(r.error);
      return r.valor;
    };
    // Con una ventana abierta se saca lo que se ve: la página entera mostraría lo de atrás.
    const fotoDeVentana = async (nombre: string, ancho: number): Promise<void> => {
      if (capturas !== undefined) {
        await pagina.screenshot({ path: `${capturas}/${nombre}-${ancho}.png` });
      }
    };
    const noches = { entrada: dia(40), salida: dia(42) };
    const cargar = async (): Promise<Locator> => {
      await pagina.goto(`${mundo.url}/reservas/cargar-reserva`);
      await pagina.waitForLoadState("networkidle");
      const principal = pagina.getByRole("main");
      await principal.getByLabel("Titular", { exact: true }).fill("Grupo, Tres");
      const tarjeta = principal.getByRole("group", { name: "Habitación 1" });
      await tarjeta.getByLabel("Habitación", { exact: true }).selectOption(doble);
      await tarjeta.getByLabel("Entrada", { exact: true }).fill(noches.entrada);
      await tarjeta.getByLabel("Salida", { exact: true }).fill(noches.salida);
      await tarjeta.getByLabel("Adultos", { exact: true }).fill("3");
      return tarjeta;
    };

    let tarjeta = await cargar();
    await tarjeta
      .getByText("Ninguna habitación sola alcanza. Necesitás 2 de Doble", { exact: false })
      .waitFor();

    const entorno = crearEntornoDeReservas(propia.base, 2);
    try {
      const casos = armarCasosDeReservas(entorno);
      const ctx = {
        ...comoEmpresa(empresaId(mundo.empresa), personaId(persona), mundo.mundo.marcaA),
        ahora: new Date(),
      };
      const valor = <T>(r: { ok: true; valor: T } | { ok: false; error: unknown }): T => {
        if (!r.ok) throw new Error(`sembrar: ${JSON.stringify(r.error)}`);
        return r.valor;
      };
      const tipo = valor(
        await casos.crearTipoDeHabitacion(ctx, {
          id: randomUUID(),
          sucursalId: sucursal,
          nombre: "Cuádruple",
          encuadre: "HOSPEDAJE",
          capacidad: {
            maximoAdultos: 4,
            maximoMenores: 2,
            plazas: 4,
            plazasEnCamaCompartida: 0,
            maximoCamasExtra: 0,
            maximoCunas: 0,
          },
        }),
      ).tipo.id;
      const habitacion = valor(
        await casos.crearHabitacion(ctx, {
          id: randomUUID(),
          sucursalId: sucursal,
          nombre: "901",
          tipoId: tipo,
        }),
      ).habitacion.id;
      const armado = valor(
        await casos.crearArmado(ctx, { id: randomUUID(), nombre: "Familiar", plazas: 4 }),
      ).armado.id;
      const cama = valor(
        await casos.crearCama(ctx, {
          id: randomUUID(),
          nombre: "Cuchetas",
          descripcion: "4 camas",
        }),
      ).cama.id;
      valor(await casos.definirCamasDelArmado(ctx, { armadoId: armado, camaIds: [cama] }));
      valor(
        await casos.definirArmadosDeLaHabitacion(ctx, {
          habitacionId: habitacion,
          armadoIds: [armado],
        }),
      );
    } finally {
      await entorno.cerrar();
    }

    tarjeta = await cargar();
    await tarjeta.getByText("Doble admite hasta 2 adultos", { exact: false }).waitFor();
    await tarjeta.getByText("Recomendado: Cuádruple", { exact: false }).waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await foto("aviso-y-recomendado", 1280);
    await enCelular(async (ancho) => {
      expect(await pagina.evaluate<number>("document.documentElement.scrollWidth")).toBe(ancho);
      expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
      const letra = await pagina.evaluate<string>("document.documentElement.style.fontSize");
      await foto(`aviso-y-recomendado${letra === "" ? "" : "-letra28"}`, ancho);
    });
    // Tampoco se corre con la letra grande, ni con una tipografía más ancha (la del CI no es la de cada equipo).
    try {
      await pagina.evaluate(
        `document.documentElement.style.setProperty("--tipo-familia-cuerpo", "DejaVu Sans")`,
      );
      for (const ancho of [360, 390]) {
        for (const letra of ["16px", "28px", "34px"]) {
          await pagina.setViewportSize({ width: ancho, height: 800 });
          await pagina.evaluate(`document.documentElement.style.fontSize = "${letra}"`);
          expect(await pagina.evaluate<number>("document.documentElement.scrollWidth")).toBe(ancho);
          expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
          await foto(`ancha-letra${letra}`, ancho);
        }
      }
    } finally {
      await pagina.evaluate(
        `document.documentElement.style.fontSize = ""; document.documentElement.style.removeProperty("--tipo-familia-cuerpo")`,
      );
      await pagina.setViewportSize({ width: 1280, height: 720 });
    }
    // Se puede guardar igual: el aviso no apaga «Guardar». Con DOBLE toque queda UNA estadía y su aviso en la constancia.
    const guardar = pagina.getByRole("main").getByRole("button", { name: "Guardar" });
    expect(await guardar.isDisabled()).toBe(false);
    const respuesta = pagina.waitForResponse(
      (r) => r.request().method() === "POST" && pagina.url().endsWith("cargar-reserva"),
    );
    await guardar.dblclick();
    await respuesta;
    await pagina.waitForURL("**/reservas/calendario");
    expect(
      await contar(
        `select count(*)::text as n from auditoria_empresa a join estadia e on e.id::text = a.entidad_id
          where a.empresa_id = $1 and e.titular = 'Grupo, Tres' and a.accion = 'ESTADIA_CREADA'
            and a.despues->'excesoDeCapacidad'->>'plazas' = '2'`,
        [mundo.empresa],
      ),
    ).toBe(1);

    // «Elegir» deja puesta la habitación y el producto recomendados, sin tocar personas ni fechas.
    noches.entrada = dia(45);
    noches.salida = dia(46);
    tarjeta = await cargar();
    await tarjeta.getByRole("button", { name: "Elegir Cuádruple" }).click();
    expect(
      await tarjeta
        .getByLabel("Habitación", { exact: true })
        .locator("option:checked")
        .textContent(),
    ).toBe("901 · Cuádruple");
    expect(await tarjeta.getByLabel("Adultos", { exact: true }).inputValue()).toBe("3");
    await tarjeta.getByText("admite hasta", { exact: false }).waitFor({ state: "detached" });
    // El foco queda en «Habitación», no vuelve al principio.
    expect(await pagina.evaluate<string>("document.activeElement.getAttribute('name')")).toBe(
      "h0.habitacionId",
    );

    // «Editar» la que quedó excedida: avisa dentro de la ventana y no impide guardar.
    const reserva = await una(
      "select reserva_id::text as v from estadia where empresa_id = $1 and titular = 'Grupo, Tres'",
    );
    await pagina.goto(`${mundo.url}/reservas/reserva?id=${reserva}`);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("main").getByRole("button", { name: "Editar", exact: true }).click();
    const ventana = pagina.getByRole("dialog");
    await ventana.getByText("Doble admite hasta 2 adultos", { exact: false }).waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await fotoDeVentana("editar-con-aviso", 1280);
    await enCelular(async (ancho) => {
      expect(await pagina.evaluate<number>("document.documentElement.scrollWidth")).toBe(ancho);
      expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
      const letra = await pagina.evaluate<string>("document.documentElement.style.fontSize");
      await ventana.getByText("Doble admite", { exact: false }).scrollIntoViewIfNeeded();
      await fotoDeVentana(`editar-con-aviso${letra === "" ? "" : "-letra28"}`, ancho);
    });
    expect(await ventana.getByRole("button", { name: "Guardar" }).isDisabled()).toBe(false);
    expect(vigilante.tomar()).toEqual([]);
  });
});
