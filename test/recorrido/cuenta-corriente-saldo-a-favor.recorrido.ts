import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import {
  RUTA_DE_LA_CUENTA_CORRIENTE,
  rutaDeLaFichaDeCuenta,
  RUTA_DE_COBRAR_DEUDA,
} from "../../apps/web/ui/plantillas/cuenta-corriente/rutas-de-cuenta-corriente";
import { crearAsignacionDeBase } from "../integracion/fixtures-identidad";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { sembrarTicketsACuenta, type TicketsACuentaSembrados } from "./apoyo/tickets-a-cuenta";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";
import { esperarLaAccion, otraPestana } from "./apoyo/accion";

/**
 * «APLICAR SALDO A FAVOR», «DESHACER» y «ANULAR COBRANZA A CUENTA» de punta a punta en la app REAL con un navegador real (T1b-2b). Dos tickets de $1.000 a cuenta; un cobro a cuenta de $2.500 los
 * salda y deja $500 a favor; después, una deuda nueva de $1.000. Desde la ficha: «Aplicar saldo a favor» → $300 a la deuda que queda, con DOBLE CLIC (una sola imputación) → «Deshacer» → la ficha → «Anular cobranza» de la
 * fila del cobro, con motivo y doble clic: un solo espejo en el libro y las dos deudas vuelven a quedar abiertas. Lo que no ven las pruebas de componentes ni las de servidor: las páginas y acciones
 * reales, el relectura de la página después de aplicar y que ningún componente rompa en el navegador.
 */
const base = inject("baseDePruebas");

describe.skipIf(base === null)(
  "recorrido de cuenta corriente: saldo a favor y anular la cobranza",
  () => {
    let mundo: MundoDelRecorrido;
    let navegador: Browser;
    let contexto: BrowserContext;
    let pagina: Page;
    let vigilante: Vigilante;
    let sembrado: TicketsACuentaSembrados;

    /** Sigue en una pestaña nueva para releer lo guardado (`apoyo/accion.ts`). */
    const releerEnOtraPestana = async () => {
      ({ pagina, vigilante } = await otraPestana(contexto, vigilante, HOST_DEL_RECORRIDO));
    };
    const ir = async (ruta: string) => {
      const respuesta = await pagina.goto(`${mundo.url}${ruta}`);
      await pagina.waitForLoadState("networkidle");
      return respuesta;
    };
    const consulta = async <T extends Record<string, unknown>>(texto: string, p: unknown[] = []) =>
      (await mundo.mundo.dueno.query<T>(texto, p)).rows;
    const imputadoAFavor = async () =>
      (
        await consulta<{ v: string }>(
          `select coalesce(sum(i.importe), 0)::text as v from imputacion_de_saldo i join asiento_de_saldo a on a.id = i.saldante_id and a.empresa_id = i.empresa_id
          where a.empresa_id = $1 and a.parte_id = $2 and a.clase = 'CREDITO_A_FAVOR'`,
          [mundo.empresa, sembrado.clienteId],
        )
      )[0]?.v;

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

    it("cobrar $2.500, aplicar $300 del saldo a favor (doble clic), deshacerlo y anular la cobranza (doble clic)", async () => {
      const c = sembrado.clienteId;
      // El cobro a cuenta que deja $500 a favor.
      await ir(`${RUTA_DE_LA_CUENTA_CORRIENTE}/${c}/cobrar-a-cuenta`);
      await pagina.getByRole("textbox", { name: "Importe" }).fill("2500");
      await pagina.getByText("$ 500,00", { exact: true }).waitFor();
      await pagina.getByRole("button", { name: "Cobrar $ 2.500,00", exact: true }).click();
      await pagina.getByText("Cobro registrado", { exact: true }).waitFor();

      // Una deuda nueva, cargada DESPUÉS del cobro: el saldo a favor y la deuda conviven.
      const nueva = await sembrarTicketsACuenta(mundo, {
        precio: "1000.00",
        cantidad: 1,
        mismoCliente: { clienteId: c, clienteNombre: sembrado.clienteNombre },
      });

      // Desde la ficha: «Aplicar saldo a favor».
      await ir(rutaDeLaFichaDeCuenta(c));
      await pagina.getByRole("link", { name: "Aplicar saldo a favor", exact: true }).click();
      await pagina.waitForURL(`**${RUTA_DE_LA_CUENTA_CORRIENTE}/${c}/saldo-a-favor`);
      await pagina.waitForLoadState("networkidle");
      expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
      const tercero = nueva.tickets[0];
      if (tercero === undefined) throw new Error("no se sembró la deuda nueva");
      const opcion = pagina.getByRole("option", { name: new RegExp(`^${tercero.numero} · `) });
      await pagina
        .getByRole("combobox", { name: "Deuda a la que se aplica" })
        .selectOption((await opcion.getAttribute("value")) ?? "");
      // El saldo a favor se elige a mano: la hoja ofrece el único que hay y no lo deja elegido.
      const saldoAFavor = pagina.getByRole("combobox", { name: "Saldo a favor", exact: true });
      const unico = pagina.getByRole("option", { name: /^\d{2}\/\d{2}\/\d{4} · \$ 500,00$/ });
      await saldoAFavor.selectOption((await unico.getAttribute("value")) ?? "");
      await pagina.getByRole("textbox", { name: "Importe a aplicar" }).fill("300");
      await pagina.getByRole("button", { name: "Aplicar", exact: true }).dblclick();
      // La página se relee después de aplicar: el saldo a favor nuevo ($200) dice que ya es la hoja nueva.
      await pagina.getByText("$ 200,00", { exact: true }).waitFor();
      await expect.poll(imputadoAFavor).toBe("300.00");
      // En el celular la tabla se desliza sola: la página no se corre hacia el costado.
      await pagina.setViewportSize({ width: 390, height: 844 });
      expect(
        await pagina.evaluate<number>("document.documentElement.scrollWidth"),
      ).toBeLessThanOrEqual(390);
      await pagina.setViewportSize({ width: 1280, height: 720 });
      expect(await violacionesGravesDeAxe(pagina)).toEqual([]);

      // «Deshacer»: vuelve todo (y la hoja relee $500 a favor).
      await esperarLaAccion(pagina, () =>
        pagina.getByRole("button", { name: "Deshacer", exact: true }).click(),
      );
      await pagina.getByText("$ 500,00", { exact: true }).waitFor();
      await expect.poll(imputadoAFavor).toBe("0.00");
      expect(await pagina.getByRole("button", { name: "Deshacer", exact: true }).count()).toBe(0);

      await releerEnOtraPestana();
      // La ficha → «Anular cobranza» de la fila del cobro a cuenta.
      await ir(rutaDeLaFichaDeCuenta(c));
      await pagina.getByRole("link", { name: "Anular cobranza", exact: true }).first().click();
      await pagina.waitForURL(`**${RUTA_DE_LA_CUENTA_CORRIENTE}/${c}/anular-cobranza/**`);
      await pagina.waitForLoadState("networkidle");
      const ingresoId = new URL(pagina.url()).pathname.split("/").at(-1) ?? "";
      await pagina
        .getByRole("textbox", { name: "Motivo de la anulación (obligatorio)" })
        .fill("Se cargó por error");
      await pagina.getByRole("button", { name: "Anular cobranza", exact: true }).dblclick();
      await pagina.getByText("Anulado", { exact: true }).waitFor();
      expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
      const espejos = await consulta<{ n: string }>(
        `select count(*)::text as n from asiento_de_saldo where empresa_id = $1 and parte_id = $2 and naturaleza = 'ANULACION' and origen_tipo = 'caja.movimiento_de_dinero'`,
        [mundo.empresa, c],
      );
      // Un espejo por asiento de la cobranza (COBRANZA y CREDITO_A_FAVOR), no dos por el doble clic; las tres deudas vuelven a quedar abiertas.
      expect(espejos).toEqual([{ n: "2" }]);
      const pendiente = await consulta<{ v: string }>(
        `select sum(importe)::text as v from asiento_de_saldo where empresa_id = $1 and parte_id = $2`,
        [mundo.empresa, c],
      );
      expect(pendiente).toEqual([{ v: "3000.00" }]);
      // La dirección escrita entera (constante y plantilla): así la lee la regla de recorrido por pantalla.
      await ir(`${RUTA_DE_LA_CUENTA_CORRIENTE}/${c}/saldo-a-favor`);
      await ir(`${RUTA_DE_LA_CUENTA_CORRIENTE}/${c}/anular-cobranza/${ingresoId}`);
      expect(vigilante.tomar()).toEqual([]);
    });

    it("recepción (A-119): menú → «Cobrar deuda» → «Aplicar saldo a favor»; aplica, no puede deshacer y no se le ofrece la cuenta", async () => {
      const c = sembrado.clienteId;
      // El gerente deja $500 a favor y una deuda nueva: las tres de antes suman $3.000.
      await ir(`${RUTA_DE_LA_CUENTA_CORRIENTE}/${c}/cobrar-a-cuenta`);
      await pagina.getByRole("textbox", { name: "Importe" }).fill("3500");
      await pagina.getByRole("button", { name: "Cobrar $ 3.500,00", exact: true }).click();
      await pagina.getByText("Cobro registrado", { exact: true }).waitFor();
      await sembrarTicketsACuenta(mundo, {
        precio: "1000.00",
        cantidad: 1,
        mismoCliente: { clienteId: c, clienteNombre: sembrado.clienteNombre },
      });
      const imputadoAntes = Number(await imputadoAFavor());

      // Desde acá la persona es OPERADOR de la sucursal.
      const [fila] = await consulta<{ persona_id: string; sucursal: string }>(
        `select m.persona_id, s.id as sucursal from membresia m join sucursal s on s.empresa_id = m.empresa_id
          where m.empresa_id = $1 limit 1`,
        [mundo.empresa],
      );
      const dueno = mundo.mundo.dueno;
      await dueno.query("begin");
      await dueno.query("set local session_replication_role = replica");
      await dueno.query(
        "update membresia set rol = 'OPERADOR' where empresa_id = $1 and persona_id = $2",
        [mundo.empresa, fila?.persona_id],
      );
      await dueno.query("commit");
      await crearAsignacionDeBase(
        dueno,
        mundo.empresa,
        fila?.persona_id as string,
        fila?.sucursal as string,
      );

      await releerEnOtraPestana();
      await ir(RUTA_DE_COBRAR_DEUDA);
      await pagina.getByRole("searchbox", { name: "Buscar cliente" }).fill("agencia");
      await pagina.getByRole("button", { name: "Buscar", exact: true }).click();
      await pagina.getByRole("link", { name: sembrado.clienteNombre, exact: true }).click();
      await pagina.getByRole("link", { name: "Aplicar saldo a favor", exact: true }).click();
      await pagina.waitForURL(`**${RUTA_DE_COBRAR_DEUDA}/${c}/saldo-a-favor`);
      await pagina.waitForLoadState("networkidle");
      expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
      expect(await pagina.getByRole("link", { name: "Ver cuenta" }).count()).toBe(0);
      const saldoAFavor = pagina.getByRole("combobox", { name: "Saldo a favor", exact: true });
      const unico = pagina.getByRole("option", { name: /^\d{2}\/\d{2}\/\d{4} · \$ 500,00$/ });
      await saldoAFavor.selectOption((await unico.getAttribute("value")) ?? "");
      const deuda = pagina.getByRole("combobox", { name: "Deuda a la que se aplica" });
      await deuda.selectOption({ index: 1 });
      await pagina.getByRole("textbox", { name: "Importe a aplicar" }).fill("300");
      await pagina.getByRole("button", { name: "Aplicar", exact: true }).dblclick();
      await pagina.getByText("$ 200,00", { exact: true }).waitFor();
      await expect.poll(async () => Number(await imputadoAFavor())).toBe(imputadoAntes + 300);
      expect(
        await pagina.getByRole("button", { name: "Deshacer", exact: true }).first().isDisabled(),
      ).toBe(true);
      // «Volver» regresa a la hoja de ese cliente (no a la ficha, que no puede ver) y ahí se cobra el resto.
      await pagina.getByRole("link", { name: "Volver", exact: true }).click();
      await pagina.waitForURL(`**${RUTA_DE_COBRAR_DEUDA}/${c}`);
      await pagina.getByText("Total que debe", { exact: true }).waitFor();
      await pagina.waitForLoadState("networkidle");
      await pagina.getByRole("textbox", { name: "Importe" }).fill("100");
      await pagina.getByRole("button", { name: "Cobrar $ 100,00", exact: true }).click();
      const otraVez = pagina.getByRole("button", { name: "Sí, cobrar", exact: true });
      await otraVez
        .or(pagina.getByText("Cobro registrado", { exact: true }))
        .first()
        .waitFor();
      if (await otraVez.isVisible()) await otraVez.click();
      await pagina.getByText("Cobro registrado", { exact: true }).waitFor();
      expect(vigilante.tomar()).toEqual([]);
    });

    it("dos pestañas: la segunda pide más de lo que quedó; el rechazo queda a la vista con el saldo nuevo y lo elegido", async () => {
      const ruta = `${RUTA_DE_COBRAR_DEUDA}/${sembrado.clienteId}/saldo-a-favor`;
      const elegirYEscribir = async (p: Page, monto: string) => {
        const combo = p.getByRole("combobox", { name: "Saldo a favor", exact: true });
        await combo.selectOption({ index: 1 });
        await p
          .getByRole("combobox", { name: "Deuda a la que se aplica" })
          .selectOption({ index: 1 });
        await p.getByRole("textbox", { name: "Importe a aplicar" }).fill(monto);
      };
      // Quedan $200 a favor; las dos pestañas se abren con ese saldo.
      await ir(ruta);
      const segunda = await contexto.newPage();
      await segunda.goto(`${mundo.url}${ruta}`);
      await segunda.waitForLoadState("networkidle");
      await elegirYEscribir(segunda, "200");
      await elegirYEscribir(pagina, "150");
      await pagina.getByRole("button", { name: "Aplicar", exact: true }).click();
      await pagina.getByText("$ 50,00", { exact: true }).waitFor();
      const imputado = await imputadoAFavor();

      await segunda.getByRole("button", { name: "Aplicar", exact: true }).click();
      await segunda.getByText("$ 50,00", { exact: true }).waitFor();
      await segunda.getByRole("alert").first().waitFor();
      expect(
        await segunda.getByRole("textbox", { name: "Importe a aplicar" }).inputValue(),
      ).toContain("200");
      expect(await imputadoAFavor()).toBe(imputado);
      await segunda.close();
    });
  },
);
