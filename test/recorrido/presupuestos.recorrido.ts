import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { abrirAreaDelMenu } from "./apoyo/menu";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";

/**
 * Presupuestos (P3) de punta a punta, con la app REAL construida, un navegador y una base real: desde el menú, cargar un presupuesto con DOBLE toque en «Guardar» (queda UNO), editarlo, reemplazar
 * uno enviado y anular con motivo. El módulo sigue «en desarrollo» en el catálogo: acá se lee como disponible SOLO en el proceso de esta app (`activarModulosEnDesarrollo`). Lo escrito se
 * comprueba contra la base. «Enviar» todavía no existe (llega con la firma): el paso a ENVIADO lo hace la base.
 */
const base = inject("baseDePruebas");

describe.skipIf(base === null)("recorrido de presupuestos", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;

  const filas = async <T>(sql: string, parametros: unknown[]) =>
    (await mundo.mundo.dueno.query<T & object>(sql, parametros)).rows;
  const presupuestos = () =>
    filas<{ id: string; numero: number; estado: string; total: string; revision: number }>(
      "select id, numero, estado, total::text, revision from presupuesto where empresa_id = $1 order by numero",
      [mundo.empresa],
    );

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulos: ["facturacion", "presupuestos", "clientes"],
      activarModulosEnDesarrollo: true,
    });
    await mundo.mundo.dueno.query(
      `with persona_de_la_empresa as (select persona_id from membresia where empresa_id = $1 limit 1),
            parte_nueva as (
              insert into parte (id, empresa_id, idempotencia_alta, naturaleza, nombre, documento_tipo, documento_numero, creado_por)
              select gen_random_uuid(), $1, gen_random_uuid(), 'JURIDICA', 'Organismo de Ejemplo', 'CUIT', '30500001735', persona_id from persona_de_la_empresa
              returning id)
       insert into parte_rol (empresa_id, parte_id, rol, activo) select $1, id, 'CUSTOMER', true from parte_nueva`,
      [mundo.empresa],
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

  async function llenarElRenglon(descripcion: string, cantidad: string): Promise<void> {
    await pagina.getByLabel("Descripción", { exact: true }).fill(descripcion);
    await pagina.getByLabel("Cantidad").fill(cantidad);
    await pagina.getByLabel(/^Precio/).fill("100");
    const iva = pagina.getByLabel("IVA", { exact: true });
    if ((await iva.count()) > 0) await iva.selectOption("21");
  }

  it("desde el menú carga un presupuesto con DOBLE toque en «Guardar»: queda UNO", async () => {
    await pagina.goto(`${mundo.url}/`);
    await pagina.waitForLoadState("networkidle");
    const menu = await abrirAreaDelMenu(pagina, "Ventas");
    await menu.getByRole("link", { name: "Presupuestos" }).click();
    await pagina.waitForURL("**/presupuestos");
    await pagina.getByRole("link", { name: "Nuevo presupuesto" }).click();
    await pagina.waitForURL("**/presupuestos/nuevo");
    await pagina.waitForLoadState("networkidle");
    expect(pagina.url()).toBe(`${mundo.url}/presupuestos/nuevo`);
    await pagina
      .getByLabel("Cliente", { exact: true })
      .selectOption({ label: "Organismo de Ejemplo" });
    await pagina.getByLabel("Título", { exact: true }).fill("Cena de fin de año");
    await pagina.getByLabel("Vale hasta").fill("2030-01-31");
    await pagina.getByLabel("Sección", { exact: true }).fill("Restaurante");
    await llenarElRenglon("Menú completo", "2");
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await pagina.getByRole("button", { name: "Guardar" }).dblclick();
    await pagina.waitForURL(/\/presupuestos\/[0-9a-f-]{36}$/);
    const guardados = await presupuestos();
    expect(guardados).toMatchObject([{ numero: 1, estado: "BORRADOR", total: "200.00" }]);
    await pagina.getByRole("heading", { name: "Número 1" }).waitFor();
    expect(vigilante.tomar()).toEqual([]);
  });

  it("edita el borrador y el total cambia en una revisión nueva", async () => {
    await pagina.getByRole("link", { name: "Editar" }).click();
    await pagina.waitForURL("**/editar");
    await pagina.waitForLoadState("networkidle");
    const [borrador] = await presupuestos();
    expect(pagina.url()).toBe(`${mundo.url}/presupuestos/${borrador?.id}/editar`);
    await pagina.getByLabel("Cantidad").fill("3");
    await pagina.getByRole("button", { name: "Guardar" }).click();
    await pagina.waitForURL(/\/presupuestos\/[0-9a-f-]{36}$/);
    expect(await presupuestos()).toMatchObject([{ total: "300.00", revision: 2 }]);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("uno enviado se reemplaza: el anterior queda anulado y el nuevo en borrador", async () => {
    const [primero] = await presupuestos();
    const c = mundo.mundo.dueno;
    await c.query("begin");
    await c.query("select set_config('session_replication_role', 'replica', true)");
    await c.query(
      "update presupuesto set estado = 'ENVIADO', version = version + 1, enviado_por = creado_por, enviado_en = now() where id = $1",
      [primero?.id],
    );
    await c.query("commit");
    await pagina.reload();
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("link", { name: "Hacer otro que lo reemplaza" }).click();
    await pagina.waitForURL("**/reemplazar");
    await pagina.waitForLoadState("networkidle");
    expect(pagina.url()).toBe(`${mundo.url}/presupuestos/${primero?.id}/reemplazar`);
    await pagina.getByLabel("Motivo").fill("Cambió la cantidad");
    await pagina.getByRole("button", { name: "Guardar" }).click();
    await pagina.waitForURL(/\/presupuestos\/[0-9a-f-]{36}$/);
    expect(await presupuestos()).toMatchObject([
      { numero: 1, estado: "ANULADO" },
      { numero: 2, estado: "BORRADOR" },
    ]);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("anula con motivo y deja de ofrecer acciones", async () => {
    await pagina.getByRole("button", { name: "Anular" }).click();
    const hoja = pagina.getByRole("dialog");
    await hoja.getByLabel("Motivo").fill("Se suspendió");
    await hoja.getByRole("button", { name: "Anular" }).click();
    await pagina.getByText("Anulado", { exact: true }).waitFor();
    expect(await presupuestos()).toMatchObject([{ estado: "ANULADO" }, { estado: "ANULADO" }]);
    expect(await pagina.getByRole("button", { name: "Anular" }).count()).toBe(0);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(vigilante.tomar()).toEqual([]);
  });

  /** Sin almacén de archivos en esta app: la imagen de la firma y la primera versión se siembran en la base (todo inventado); la carga de imágenes la cubren las pruebas de integración. */
  it("desde la lista abre la plantilla y la cambia con DOBLE toque en «Guardar»: queda UNA versión nueva", async () => {
    const c = mundo.mundo.dueno;
    await c.query("begin");
    // La base exige la persona de una sesión: la siembra apaga los disparadores solo en esta transacción.
    await c.query("select set_config('session_replication_role', 'replica', true)");
    await c.query(
      `with quien as (select persona_id from membresia where empresa_id = $1 limit 1),
            firma as (
              insert into archivo_de_presupuesto (id, empresa_id, tipo_de_contenido, tamano_en_bytes, huella_sha256, clave_del_objeto, cargado_por)
              select n.id, $1, 'image/png', 10, repeat('a', 64), 'archivos/' || $1::text || '/' || n.id::text, persona_id
                from quien, (select gen_random_uuid() as id) n
              returning id, cargado_por)
       insert into plantilla_de_presupuesto (id, empresa_id, version, firmante, cargo, firma_id, huella, creada_por)
       select gen_random_uuid(), $1, 1, 'Persona de Prueba', 'Gerencia', id, repeat('b', 64), cargado_por from firma`,
      [mundo.empresa],
    );
    await c.query("commit");
    await pagina.goto(`${mundo.url}/presupuestos`);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("link", { name: "Plantilla del documento" }).click();
    await pagina.waitForURL("**/presupuestos/plantilla");
    await pagina.waitForLoadState("networkidle");
    expect(pagina.url()).toBe(`${mundo.url}/presupuestos/plantilla`);
    await pagina.getByLabel("Cargo", { exact: true }).fill("Administración");
    await pagina.getByLabel("CBU", { exact: true }).fill("0000123200000000456780");
    await pagina.getByLabel("Alias", { exact: true }).fill("prueba.alias");
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await pagina.getByRole("button", { name: "Guardar" }).dblclick();
    // Al guardar, la página se vuelve a armar con la versión nueva.
    await expect
      .poll(
        async () =>
          (
            await filas("select 1 from plantilla_de_presupuesto where empresa_id = $1", [
              mundo.empresa,
            ])
          ).length,
      )
      .toBe(2);
    await pagina.waitForLoadState("networkidle");
    await pagina.reload();
    await pagina.waitForLoadState("networkidle");
    expect(
      await filas(
        "select version, cargo, cbu, alias from plantilla_de_presupuesto where empresa_id = $1 order by version",
        [mundo.empresa],
      ),
    ).toEqual([
      { version: 1, cargo: "Gerencia", cbu: null, alias: null },
      {
        version: 2,
        cargo: "Administración",
        cbu: "0000123200000000456780",
        alias: "prueba.alias",
      },
    ]);
    expect(await pagina.getByLabel("Cargo", { exact: true }).inputValue()).toBe("Administración");
    expect(vigilante.tomar()).toEqual([]);
  });

  /** Sin almacén de archivos en esta app: el borrador se dibuja (no necesita imágenes guardadas) y firmar no puede; la firma completa la cubren las pruebas de integración. */
  it("de un borrador baja el PDF sin firma; firmar sin almacén no lo envía", async () => {
    await pagina.goto(`${mundo.url}/presupuestos/nuevo`);
    await pagina.waitForLoadState("networkidle");
    await pagina
      .getByLabel("Cliente", { exact: true })
      .selectOption({ label: "Organismo de Ejemplo" });
    await pagina.getByLabel("Título", { exact: true }).fill("Almuerzo de trabajo");
    await pagina.getByLabel("Vale hasta").fill("2030-01-31");
    await pagina.getByLabel("Sección", { exact: true }).fill("Restaurante");
    await llenarElRenglon("Menú del día", "1");
    await pagina.getByRole("button", { name: "Guardar" }).click();
    await pagina.waitForURL(/\/presupuestos\/[0-9a-f-]{36}$/);
    await pagina.waitForLoadState("networkidle");
    const descarga = pagina.waitForEvent("download");
    await pagina.getByRole("link", { name: "Ver borrador" }).click();
    const archivo = await descarga;
    expect(archivo.suggestedFilename()).toBe("Presupuesto-3-borrador.pdf");
    // Sin firmar ya se puede dejar la orden de compra: doble toque, una sola fila (no hay almacén: el archivo no se prueba acá).
    const orden = pagina.getByRole("region", { name: "Orden de compra" });
    await orden.getByRole("button", { name: "Confirmar sin archivo" }).dblclick();
    await orden.getByText("Confirmado sin archivo").waitFor();
    await pagina.waitForLoadState("networkidle");
    expect(
      await filas("select clase, situacion from referencia_de_presupuesto where empresa_id = $1", [
        mundo.empresa,
      ]),
    ).toEqual([{ clase: "ORDEN_DE_COMPRA", situacion: "CONFIRMADA" }]);
    await pagina.getByRole("button", { name: "Firmar y marcar como enviado" }).dblclick();
    await pagina.getByText("Esta acción no está permitida").waitFor();
    expect((await presupuestos()).at(-1)).toMatchObject({ numero: 3, estado: "BORRADOR" });
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    // Sin firmar se puede registrar la respuesta: doble toque, queda aceptado y no hay PDF definitivo que bajar.
    await pagina.getByRole("button", { name: "Registrar respuesta: aceptado" }).dblclick();
    await expect.poll(async () => (await presupuestos()).at(-1)?.estado).toBe("ACEPTADO");
    await pagina.waitForLoadState("networkidle");
    await pagina.reload();
    await pagina.waitForLoadState("networkidle");
    expect(await pagina.getByRole("link", { name: "Descargar definitivo" }).count()).toBe(0);
  });
});
