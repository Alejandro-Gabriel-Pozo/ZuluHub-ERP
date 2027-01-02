import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";

/**
 * Lo que hace el dueño, de punta a punta, en la app REAL construida y con un navegador real: cargar los Datos fiscales (con Ingresos
 * Brutos), tener un punto de venta, emitir una Factura B de consumidor final, verla en el listado y en su detalle e imprimirla. ARCA es
 * la simulada (`apoyo/arca-simulada.ts`). Los pasos son SECUENCIALES a propósito: cada uno parte de lo que dejó el anterior, como la
 * persona real. Cada paso responde por lo que el vigilante vio en SU pantalla (consola, 5xx, CSP, pedidos a otros hosts) y por axe.
 *
 * FALLAS CONOCIDAS (`it.fails`): hechos reales que esta prueba encuentra y que todavía no se arreglan. Cada una lleva su motivo; cuando alguien la
 * arregla la prueba se pone roja y obliga a pasarla a `it` común (como pasó con la CSP de la impresión y con el error de campo de «Emitir»).
 */
const base = inject("baseDePruebas");

describe.skipIf(base === null)(
  "recorrido de facturación: de los datos fiscales a la factura impresa",
  () => {
    let mundo: MundoDelRecorrido;
    let navegador: Browser;
    let contexto: BrowserContext;
    let pagina: Page;
    let vigilante: Vigilante;
    /** Lo que el vigilante anotó en las pantallas de impresión (ver la falla conocida de CSP). */
    const deLaImpresion: string[] = [];

    const ir = async (ruta: string) => {
      const respuesta = await pagina.goto(`${mundo.url}${ruta}`);
      await pagina.waitForLoadState("networkidle");
      return respuesta;
    };
    const sinViolacionesDeAxe = async () =>
      expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    const pantallaLimpia = () => expect(vigilante.tomar()).toEqual([]);
    const idDelComprobante = () => /\/comprobantes\/([0-9a-f-]{36})/.exec(pagina.url())?.[1] ?? "";

    beforeAll(async () => {
      if (base === null) return;
      // La empresa carga sola las facturas a cuenta (perillas del plan): sin eso «Emitir» no ofrece cliente ni importe.
      mundo = await armarMundoDelRecorrido(base, {
        perillas: {
          cargar_facturas_a_cuenta: { tipo: "INTERRUPTOR", encendida: true },
          corte_de_cargo_de_facturas: { tipo: "LIMITE", limite: 20260101 },
        },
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

    it("Datos fiscales: se cargan con Ingresos Brutos y se confirman", async () => {
      const r = await ir("/configuracion-fiscal/datos-fiscales");
      expect(r?.status()).toBe(200);
      await pagina.getByLabel("Razón social").fill("Panadería Zulú SA");
      await pagina
        .getByLabel("Condición frente al IVA")
        .selectOption({ label: "IVA Responsable Inscripto" });
      await pagina.getByLabel("Calle").fill("Avenida Siempre Viva");
      await pagina.getByLabel("Número", { exact: true }).fill("742");
      await pagina.getByLabel("Localidad").fill("Rosario");
      await pagina.getByLabel("Provincia").selectOption({ label: "Santa Fe" });
      await pagina.getByLabel("Código postal").fill("2000");
      await pagina.getByLabel("Ingresos Brutos").selectOption({ label: "Número de inscripción" });
      await pagina.getByLabel("Número de inscripción").fill("901-123456-7");
      await pagina.getByLabel("Inicio de actividades").fill("2020-01-01");
      await sinViolacionesDeAxe();
      await pagina.getByRole("button", { name: "Confirmar" }).click();
      await pagina.waitForURL(/\/configuracion-fiscal$/);
      const { rows } = await mundo.mundo.dueno.query<{ iibb_numero: string; estado: string }>(
        "select iibb_numero, estado from datos_fiscales where empresa_id = $1",
        [mundo.empresa],
      );
      expect(rows).toEqual([{ iibb_numero: "901-123456-7", estado: "CONFIRMADA" }]);
      pantallaLimpia();
    });

    it("Puntos de venta: se crea el primero y se activa", async () => {
      await ir("/configuracion-fiscal/puntos-de-venta/nuevo");
      await pagina.getByLabel("Número de punto de venta").fill("1");
      await pagina.getByLabel("Calle").fill("Avenida Siempre Viva");
      await pagina.getByLabel("Número", { exact: true }).fill("742");
      await pagina.getByLabel("Localidad").fill("Rosario");
      await pagina.getByLabel("Provincia").selectOption({ label: "Santa Fe" });
      await pagina.getByLabel("Código postal").fill("2000");
      await sinViolacionesDeAxe();
      await pagina.getByRole("button", { name: "Guardar" }).click();
      await pagina.waitForURL(/\/configuracion-fiscal\/puntos-de-venta$/);
      await pagina.getByRole("link", { name: /^00001/ }).click();
      await pagina.getByRole("button", { name: "Activar" }).click();
      await pagina.getByRole("button", { name: "Desactivar" }).waitFor();
      await sinViolacionesDeAxe();
      pantallaLimpia();
    });

    // Era una falla conocida (2026-11-05, verificada en la app real): «Emitir» dejaba avanzar con un DNI no numérico y un nombre numérico, y el
    // único aviso era genérico y llegaba al final. Lo arregla el marcado de campos (dueño, 2026-11-06, Q21): con el cliente mal escrito
    // la persona no pasa al paso 2 y los campos inválidos se marcan.
    it("Emitir: un documento no numérico y un nombre numérico dan error de campo", async () => {
      await ir("/facturacion/comprobantes/emitir");
      // DEC-FIS-045: la condición de venta se tilda en el paso del cliente (sin ninguna marcada de entrada).
      await pagina.getByRole("checkbox", { name: "Contado" }).check();
      await pagina.getByLabel("Documento").selectOption({ label: "DNI" });
      await pagina.getByRole("textbox", { name: "DNI" }).fill("abc");
      await pagina.getByRole("textbox", { name: "Nombre o razón social" }).fill("12345");
      await pagina
        .getByLabel("Condición frente al IVA")
        .selectOption({ label: "Consumidor Final" });
      await pagina.getByRole("button", { name: "Siguiente" }).click();
      // Con error de campo la persona sigue en el paso 1 (Cliente), con el documento y el nombre marcados.
      await pagina.getByText("Revisá los datos marcados.").first().waitFor();
      expect(await pagina.getByRole("region", { name: "Renglones" }).count()).toBe(0);
      expect(await pagina.getByRole("textbox", { name: "DNI" }).getAttribute("aria-invalid")).toBe(
        "true",
      );
      expect(
        await pagina
          .getByRole("textbox", { name: "Nombre o razón social" })
          .getAttribute("aria-invalid"),
      ).toBe("true");
      await sinViolacionesDeAxe();
      vigilante.tomar();
    });

    it("Emitir: una Factura B de consumidor final termina AUTORIZADA con el CAE de ARCA", async () => {
      await ir("/facturacion/comprobantes/emitir");
      // DEC-FIS-045: sin tildar la condición de venta no se sigue; se tildan dos y la revisión las muestra en el orden de RCEL.
      await pagina.getByRole("button", { name: "Siguiente" }).click();
      await pagina.getByText("Revisá los datos marcados.").first().waitFor();
      await pagina.getByRole("checkbox", { name: "Tarjeta de Débito" }).check();
      await pagina.getByRole("checkbox", { name: "Contado" }).check();
      await sinViolacionesDeAxe();
      await pagina.getByRole("button", { name: "Siguiente" }).click();
      await pagina.getByLabel("Descripción").fill("Medialunas x12");
      await pagina.getByLabel("Precio con IVA").fill("121,00");
      await pagina.getByLabel("IVA", { exact: true }).selectOption({ label: "IVA 21 %" });
      await sinViolacionesDeAxe();
      await pagina.getByRole("button", { name: "Siguiente" }).click();
      // «Revisar» muestra lo tildado, en el orden de RCEL (se espera a que el paso termine de dibujarse).
      await pagina.getByText("Contado, Tarjeta de Débito").first().waitFor();
      await pagina.getByRole("button", { name: "Emitir factura" }).click();
      await pagina.waitForURL(/\/facturacion\/comprobantes\/[0-9a-f-]{36}$/);
      // La emisión sale a ARCA después de responder; la pantalla se actualiza al recargar.
      const limite = Date.now() + 30_000;
      while ((await pagina.getByText("Autorizada", { exact: true }).count()) === 0) {
        if (Date.now() > limite) throw new Error("la factura no llegó a Autorizada en 30 s");
        await pagina.waitForTimeout(1000);
        await pagina.reload();
        await pagina.waitForLoadState("networkidle");
      }
      expect(await pagina.locator("main").innerText()).toMatch(/CAE\s+86410995\d{6}/);
      // ARCA simulada vio una Factura B (tipo 6) de 121,00 con el número siguiente.
      const solicitud = mundo.arca.pedidos.find((p) => p.operacion === "FECAESolicitar");
      expect(solicitud?.cuerpo).toContain("<ar:CbteTipo>6</ar:CbteTipo>");
      expect(solicitud?.cuerpo).toContain("<ar:ImpTotal>121.00</ar:ImpTotal>");
      // Consumidor final sin identificar: DocTipo 99 / DocNro 0, como siempre (lo ya emitido no se rompe).
      expect(solicitud?.cuerpo).toContain("<ar:DocTipo>99</ar:DocTipo>");
      expect(solicitud?.cuerpo).toContain("<ar:DocNro>0</ar:DocNro>");
      const { rows } = await mundo.mundo.dueno.query<{ estado: string }>(
        "select estado from comprobante where empresa_id = $1",
        [mundo.empresa],
      );
      expect(rows).toEqual([{ estado: "AUTORIZADO" }]);
      await sinViolacionesDeAxe();
      pantallaLimpia();
    });

    it("Listado: la factura aparece", async () => {
      await ir("/facturacion/comprobantes");
      const fila = pagina.getByRole("row", {
        name: /Factura B 00001-00000001.*\$ 121,00.*Autorizada/,
      });
      await fila.waitFor();
      await sinViolacionesDeAxe();
      await fila.getByRole("link", { name: "Factura B 00001-00000001" }).click();
      await pagina.waitForURL(/\/facturacion\/comprobantes\/[0-9a-f-]{36}$/);
      pantallaLimpia();
    });

    it("Detalle: muestra el CAE y el total", async () => {
      await pagina.getByText("Autorizada", { exact: true }).waitFor();
      const texto = await pagina.locator("article").innerText();
      expect(texto).toMatch(/CAE\s+86410995\d{6} · vence/);
      expect(texto).toContain("$ 121,00");
      await sinViolacionesDeAxe();
      pantallaLimpia();
    });

    it("Imprimir A4: una hoja con paginador, sin desborde y con el QR cargado", async () => {
      const respuesta = await ir(`/facturacion/comprobantes/${idDelComprobante()}/imprimir`);
      // La CSP real tiene que llegar con la respuesta y admitir el QR (`data:`); sin la cabecera, el navegador no bloquea nada y el
      // resto de las pruebas de esta pantalla pasaría por la razón equivocada. Solo se afirma que existe y lo contiene (la regla vive
      // en `src/capacidades/experiencia/cabeceras.ts`).
      expect((await respuesta?.headerValue("content-security-policy")) ?? "").toContain(
        "img-src 'self' data:",
      );
      expect(await pagina.getByRole("radio", { name: "A4" }).isChecked()).toBe(true);
      // Hay una copia oculta (el medidor de la hoja): se espera la visible.
      await pagina.getByText("Hoja 1 de 1").locator("visible=true").first().waitFor();
      // La condición de venta tildada al emitir sale impresa en el bloque del receptor (versión 7, DEC-FIS-045).
      await pagina
        .getByText("Contado, Tarjeta de Débito")
        .locator("visible=true")
        .first()
        .waitFor();
      // El QR de la factura carga de verdad (no solo está en el HTML): lo bloquearía `img-src` si faltara `data:`.
      const imagenes = await pagina.locator("img").evaluateAll((els) =>
        els.map((e) => {
          const imagen = e as unknown as {
            getAttribute(nombre: string): string | null;
            naturalWidth: number;
          };
          return { src: imagen.getAttribute("src") ?? "", ancho: imagen.naturalWidth };
        }),
      );
      expect(imagenes.length).toBeGreaterThan(0);
      for (const imagen of imagenes) {
        expect(imagen.src.startsWith("data:image/svg+xml")).toBe(true);
        expect(imagen.ancho).toBeGreaterThan(0);
      }
      const desborde = await pagina.evaluate(() => {
        const g = globalThis as unknown as {
          document: { documentElement: { scrollWidth: number; clientWidth: number } };
        };
        return g.document.documentElement.scrollWidth - g.document.documentElement.clientWidth;
      });
      expect(desborde).toBeLessThanOrEqual(0);
      await sinViolacionesDeAxe();
      deLaImpresion.push(...vigilante.tomar());
    });

    it("Imprimir ticket: se arma sin desborde", async () => {
      await pagina.getByRole("radio", { name: "Ticket" }).check();
      const ticket = pagina.locator("[data-ticket]");
      await ticket.waitFor();
      const desborde = await ticket.evaluate(
        (e) =>
          (e as unknown as { scrollWidth: number }).scrollWidth -
          (e as unknown as { clientWidth: number }).clientWidth,
      );
      expect(desborde).toBeLessThanOrEqual(0);
      await sinViolacionesDeAxe();
      deLaImpresion.push(...vigilante.tomar());
    });

    it("Imprimir: nada de lo que se ve ni se carga rompe consola, 5xx ni hosts (la CSP se mira aparte)", () => {
      expect(deLaImpresion.filter((h) => !/CSP|Content Security Policy/.test(h))).toEqual([]);
    });

    // Antes de #193 la vista de impresión usaba estilos en línea que la CSP real bloqueaba (hallazgo de este recorrido, 2026-11-05); #193 lo
    // arregló y esto pasó de falla conocida a prueba común.
    it("Imprimir: la política de contenido no bloquea ningún estilo ni imagen", () => {
      expect(deLaImpresion.filter((h) => /CSP|Content Security Policy/.test(h))).toEqual([]);
    });

    it("Emitir: una Factura A a un responsable inscripto sin domicilio marca el domicilio y con domicilio termina AUTORIZADA", async () => {
      await ir("/facturacion/comprobantes/emitir");
      // DEC-FIS-045: la condición de venta se tilda en el paso del cliente (sin ninguna marcada de entrada).
      await pagina.getByRole("checkbox", { name: "Contado" }).check();
      await pagina.getByLabel("Documento").selectOption({ label: "CUIT" });
      await pagina.getByRole("textbox", { name: "CUIT" }).fill("30-71234567-1");
      await pagina
        .getByRole("textbox", { name: "Nombre o razón social" })
        .fill("Distribuidora Sur SA");
      await pagina
        .getByLabel("Condición frente al IVA")
        .selectOption({ label: "IVA Responsable Inscripto" });
      await pagina.getByRole("button", { name: "Siguiente" }).click();
      await pagina.getByLabel("Descripción").fill("Harina x50");
      await pagina.getByLabel("Precio con IVA").fill("121,00");
      await pagina.getByLabel("IVA", { exact: true }).selectOption({ label: "IVA 21 %" });
      await pagina.getByRole("button", { name: "Siguiente" }).click();
      await pagina.getByRole("button", { name: "Emitir factura" }).click();
      // El servidor exige el domicilio (RG 1415 Anexo II A.II): vuelve al paso del cliente con ese campo marcado.
      await pagina.getByText("Revisá los datos marcados.").first().waitFor();
      expect(
        await pagina.getByRole("textbox", { name: "Domicilio" }).getAttribute("aria-invalid"),
      ).toBe("true");
      await sinViolacionesDeAxe();
      await pagina.getByRole("textbox", { name: "Domicilio" }).fill("Av. Siempreviva 742, Rosario");
      await pagina.getByRole("button", { name: "Siguiente" }).click();
      await pagina.getByRole("button", { name: "Siguiente" }).click();
      await pagina.getByRole("button", { name: "Emitir factura" }).click();
      await pagina.waitForURL(/\/facturacion\/comprobantes\/[0-9a-f-]{36}$/);
      const limite = Date.now() + 30_000;
      while ((await pagina.getByText("Autorizada", { exact: true }).count()) === 0) {
        if (Date.now() > limite) throw new Error("la factura A no llegó a Autorizada en 30 s");
        await pagina.waitForTimeout(1000);
        await pagina.reload();
        await pagina.waitForLoadState("networkidle");
      }
      // ARCA simulada vio una Factura A (tipo 1) al CUIT del cliente.
      const solicitud = mundo.arca.pedidos.filter((p) => p.operacion === "FECAESolicitar").at(-1);
      expect(solicitud?.cuerpo).toContain("<ar:CbteTipo>1</ar:CbteTipo>");
      expect(solicitud?.cuerpo).toContain("<ar:DocNro>30712345671</ar:DocNro>");
      pantallaLimpia();
    });

    /** Emite una Factura A (domicilio ya cargado) y espera a que ARCA simulada la autorice; deja la pantalla en su detalle. */
    const emitirFacturaA = async (cliente: {
      cuit: string;
      nombre: string;
      condicion: string;
      domicilio: string;
    }) => {
      await ir("/facturacion/comprobantes/emitir");
      // DEC-FIS-045: la condición de venta se tilda en el paso del cliente (sin ninguna marcada de entrada).
      await pagina.getByRole("checkbox", { name: "Contado" }).check();
      await pagina.getByLabel("Documento").selectOption({ label: "CUIT" });
      await pagina.getByRole("textbox", { name: "CUIT" }).fill(cliente.cuit);
      await pagina.getByRole("textbox", { name: "Nombre o razón social" }).fill(cliente.nombre);
      await pagina.getByLabel("Condición frente al IVA").selectOption({ label: cliente.condicion });
      await pagina.getByRole("textbox", { name: "Domicilio" }).fill(cliente.domicilio);
      await pagina.getByRole("button", { name: "Siguiente" }).click();
      await pagina.getByLabel("Descripción").fill("Harina x50");
      await pagina.getByLabel("Precio con IVA").fill("121,00");
      await pagina.getByLabel("IVA", { exact: true }).selectOption({ label: "IVA 21 %" });
      await pagina.getByRole("button", { name: "Siguiente" }).click();
      await pagina.getByRole("button", { name: "Emitir factura" }).click();
      await pagina.waitForURL(/\/facturacion\/comprobantes\/[0-9a-f-]{36}$/);
      const limite = Date.now() + 30_000;
      while ((await pagina.getByText("Autorizada", { exact: true }).count()) === 0) {
        if (Date.now() > limite) throw new Error("la factura A no llegó a Autorizada en 30 s");
        await pagina.waitForTimeout(1000);
        await pagina.reload();
        await pagina.waitForLoadState("networkidle");
      }
    };
    /** Lo que la hoja A4 visible del comprobante dice (la copia oculta es el medidor). */
    const textoDeLaHoja = async () => {
      await ir(`/facturacion/comprobantes/${idDelComprobante()}/imprimir`);
      await pagina.getByText("Hoja 1 de 1").locator("visible=true").first().waitFor();
      return pagina.locator("[data-hoja]").locator("visible=true").first().innerText();
    };

    it("Factura A impresa: CUIT, domicilio, leyenda de la condición e IVA discriminado", async () => {
      // La Factura A del paso anterior sigue en pantalla (su detalle).
      const texto = await textoDeLaHoja();
      expect(texto).toContain("IVA RESPONSABLE INSCRITO");
      expect(texto).toContain("30-71234567-1");
      expect(texto).toContain("Av. Siempreviva 742, Rosario");
      expect(texto).toContain("Neto gravado 21 %");
      // El IVA se discrimina: 121,00 con IVA incluido = 100,00 neto + 21,00 de IVA, y ARCA simulada recibió lo mismo.
      expect(texto).toContain("100,00");
      expect(texto).toContain("21,00");
      const solicitud = mundo.arca.pedidos.filter((p) => p.operacion === "FECAESolicitar").at(-1);
      expect(solicitud?.cuerpo).toContain("<ar:ImpNeto>100.00</ar:ImpNeto>");
      expect(solicitud?.cuerpo).toContain("<ar:ImpIVA>21.00</ar:ImpIVA>");
      // A un inscripto no corresponde la leyenda de crédito fiscal del monotributo.
      expect(texto).not.toContain("El crédito fiscal discriminado");
      await sinViolacionesDeAxe();
      vigilante.tomar();
    });

    it("Factura A a un monotributista: sale con la leyenda de su condición y la de crédito fiscal", async () => {
      await emitirFacturaA({
        cuit: "20-12345678-6",
        nombre: "Ana Pérez",
        condicion: "Responsable Monotributo",
        domicilio: "Calle Falsa 123, Rosario",
      });
      const solicitud = mundo.arca.pedidos.filter((p) => p.operacion === "FECAESolicitar").at(-1);
      expect(solicitud?.cuerpo).toContain("<ar:CbteTipo>1</ar:CbteTipo>");
      expect(solicitud?.cuerpo).toContain("<ar:DocNro>20123456786</ar:DocNro>");
      const texto = await textoDeLaHoja();
      expect(texto).toContain("RESPONSABLE MONOTRIBUTO");
      expect(texto).toContain("Calle Falsa 123, Rosario");
      expect(texto).toContain("El crédito fiscal discriminado en el presente comprobante");
      await sinViolacionesDeAxe();
      vigilante.tomar();
    });

    // Pasaporte con letras (dueño, 2026-11-06, Q5): se escribe en un solo campo, se guarda y se imprime tal cual, y a ARCA (simulada) va
    // solo la parte numérica con el tipo 94. NO VERIFICADO contra ARCA real: eso lo prueba el dueño en homologación.
    it("Emitir: una Factura B a un turista con pasaporte ABC123456 termina AUTORIZADA, la hoja lo muestra completo y ARCA recibe solo 123456", async () => {
      await ir("/facturacion/comprobantes/emitir");
      // DEC-FIS-045: la condición de venta se tilda en el paso del cliente (sin ninguna marcada de entrada).
      await pagina.getByRole("checkbox", { name: "Contado" }).check();
      await pagina.getByLabel("Documento").selectOption({ label: "Pasaporte" });
      const campo = pagina.getByRole("textbox", { name: "Pasaporte" });
      expect(await campo.getAttribute("inputmode")).toBe("text");
      // Un pasaporte sin ninguna cifra se rechaza marcando el campo (no avanza).
      await campo.fill("ABCDEF");
      await pagina.getByRole("textbox", { name: "Nombre o razón social" }).fill("Jane Doe");
      await pagina.getByRole("textbox", { name: "Domicilio" }).fill("5th Avenue 1, New York");
      await pagina
        .getByLabel("Condición frente al IVA")
        .selectOption({ label: "Consumidor Final" });
      await pagina.getByRole("button", { name: "Siguiente" }).click();
      await pagina.getByText("Revisá los datos marcados.").first().waitFor();
      expect(await campo.getAttribute("aria-invalid")).toBe("true");
      await sinViolacionesDeAxe();
      // Corregido (en minúsculas: se guarda en mayúsculas), sigue.
      await campo.fill("abc123456");
      await pagina.getByRole("button", { name: "Siguiente" }).click();
      await pagina.getByLabel("Descripción").fill("Souvenir");
      await pagina.getByLabel("Precio con IVA").fill("121,00");
      await pagina.getByLabel("IVA", { exact: true }).selectOption({ label: "IVA 21 %" });
      await pagina.getByRole("button", { name: "Siguiente" }).click();
      await pagina.getByRole("button", { name: "Emitir factura" }).click();
      await pagina.waitForURL(/\/facturacion\/comprobantes\/[0-9a-f-]{36}$/);
      const limite = Date.now() + 30_000;
      while ((await pagina.getByText("Autorizada", { exact: true }).count()) === 0) {
        if (Date.now() > limite) throw new Error("la factura no llegó a Autorizada en 30 s");
        await pagina.waitForTimeout(1000);
        await pagina.reload();
        await pagina.waitForLoadState("networkidle");
      }
      // El detalle muestra el pasaporte completo, en mayúsculas.
      expect(await pagina.locator("article").innerText()).toContain("ABC123456");
      // ARCA simulada: tipo de documento 94 y SOLO la parte numérica.
      const solicitud = mundo.arca.pedidos.filter((p) => p.operacion === "FECAESolicitar").at(-1);
      expect(solicitud?.cuerpo).toContain("<ar:DocTipo>94</ar:DocTipo>");
      expect(solicitud?.cuerpo).toContain("<ar:DocNro>123456</ar:DocNro>");
      expect(solicitud?.cuerpo).not.toContain("ABC123456");
      const { rows } = await mundo.mundo.dueno.query<{ receptor_documento_numero: string }>(
        "select receptor_documento_numero from comprobante where id = $1",
        [idDelComprobante()],
      );
      expect(rows).toEqual([{ receptor_documento_numero: "ABC123456" }]);
      // La hoja y el ticket lo muestran completo.
      await ir(`/facturacion/comprobantes/${idDelComprobante()}/imprimir`);
      await pagina.getByText("Hoja 1 de 1").locator("visible=true").first().waitFor();
      expect(await pagina.locator("main").innerText()).toContain("ABC123456");
      await pagina.getByRole("radio", { name: "Ticket" }).check();
      await pagina.locator("[data-ticket]").waitFor();
      expect(await pagina.locator("[data-ticket]").innerText()).toContain("ABC123456");
      await sinViolacionesDeAxe();
      vigilante.tomar();
    });

    it("Emitir a cuenta corriente: se busca el cliente, se baja el importe y un doble clic emite UNA factura (0276)", async () => {
      const { rows: clientes } = await mundo.mundo.dueno.query<{ id: string }>(
        `insert into parte (id, empresa_id, idempotencia_alta, naturaleza, nombre, creado_por)
         select gen_random_uuid(), $1, gen_random_uuid(), 'JURIDICA', 'Agencia Del Sur SA', persona_id from membresia where empresa_id = $1 limit 1
         returning id`,
        [mundo.empresa],
      );
      const cliente = clientes[0]?.id;
      await mundo.mundo.dueno.query(
        "insert into parte_rol (empresa_id, parte_id, rol, activo) values ($1, $2, 'CUSTOMER', true)",
        [mundo.empresa, cliente],
      );
      await ir("/facturacion/comprobantes/emitir");
      await pagina.getByRole("checkbox", { name: "Cuenta Corriente" }).check();
      await pagina.getByRole("textbox", { name: "Cliente" }).fill("agencia");
      await pagina.getByRole("combobox", { name: "Cuenta Corriente" }).selectOption(cliente ?? "");
      await sinViolacionesDeAxe();
      await pagina.getByRole("button", { name: "Siguiente" }).click();
      await pagina.getByLabel("Descripción").fill("Traslado al aeropuerto");
      await pagina.getByLabel("Precio con IVA").fill("1000,00");
      await pagina.getByLabel("IVA", { exact: true }).selectOption({ label: "IVA 21 %" });
      await pagina.getByRole("button", { name: "Siguiente" }).click();
      await pagina
        .getByRole("region", { name: "Cuenta Corriente" })
        .getByText("Agencia Del Sur SA")
        .waitFor();
      const importe = pagina.getByRole("textbox", { name: "Importe a cuenta corriente" });
      expect(await importe.inputValue()).toBe("1.000,00");
      await importe.fill("400");
      await sinViolacionesDeAxe();
      await pagina.getByRole("button", { name: "Emitir factura" }).dblclick();
      await pagina.waitForURL(/\/facturacion\/comprobantes\/[0-9a-f-]{36}$/);
      const { rows } = await mundo.mundo.dueno.query<{ id: string; a: string; parte: string }>(
        "select id, importe_a_cuenta::text as a, receptor_parte_id as parte from comprobante where empresa_id = $1 and receptor_parte_id is not null",
        [mundo.empresa],
      );
      expect(rows).toEqual([{ id: idDelComprobante(), a: "400.00", parte: cliente }]);
      vigilante.tomar();
    });

    it("el enlace del mail de invitación apunta a una pantalla que existe", async () => {
      const r = await ir("/invitacion?t=token-que-no-existe");
      expect(r?.status()).not.toBe(404);
      vigilante.tomar();
    });

    it("Emitir servicios: la fecha al revés frena en los renglones y el rechazo del servidor devuelve ahí, sin comprobante", async () => {
      const comprobantes = async () =>
        Number(
          (
            await mundo.mundo.dueno.query<{ n: string }>(
              "select count(*)::text as n from comprobante where empresa_id = $1",
              [mundo.empresa],
            )
          ).rows[0]?.n,
        );
      const antes = await comprobantes();
      await ir("/facturacion/comprobantes/emitir");
      await pagina.getByRole("checkbox", { name: "Contado" }).check();
      await pagina.getByRole("button", { name: "Siguiente" }).click();
      await pagina.getByLabel("Concepto").selectOption({ label: "Servicios" });
      await pagina.getByLabel("Descripción").fill("Corte");
      await pagina.getByLabel("Precio con IVA").fill("121,00");
      await pagina.getByLabel("IVA", { exact: true }).selectOption({ label: "IVA 21 %" });
      const hoy = await pagina.getByLabel("Hasta", { exact: true }).inputValue();
      await pagina.getByLabel("Desde", { exact: true }).fill("2031-01-01");
      await pagina.getByRole("button", { name: "Siguiente" }).click();
      await pagina.getByText("«Desde» no puede ser posterior a «Hasta».").waitFor();
      await sinViolacionesDeAxe();
      await pagina.getByLabel("Desde", { exact: true }).fill(hoy);
      await pagina.getByRole("button", { name: "Siguiente" }).click();
      // Como si la pantalla hubiera quedado abierta pasada la medianoche: al servidor le llega un vencimiento de un día ya pasado.
      await pagina.route("**/*", async (ruta) => {
        const pedido = ruta.request();
        const cuerpo = pedido.postData();
        if (pedido.method() !== "POST" || cuerpo === null) return ruta.fallback();
        return ruta.fallback({
          postData: cuerpo.replace(
            `"vencimientoDePago":"${hoy}"`,
            '"vencimientoDePago":"2020-01-01"',
          ),
        });
      });
      await pagina.getByRole("button", { name: "Emitir factura" }).click();
      await pagina.getByText("El vencimiento de pago no puede ser anterior a hoy.").waitFor();
      await pagina.unroute("**/*");
      expect(await comprobantes()).toBe(antes);
      await pagina.getByRole("button", { name: "Siguiente" }).click();
      await pagina.getByRole("button", { name: "Emitir factura" }).click();
      await pagina.waitForURL(/\/facturacion\/comprobantes\/[0-9a-f-]{36}$/);
      expect(await comprobantes()).toBe(antes + 1);
      vigilante.tomar();
    });
  },
);
