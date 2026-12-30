import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { precioDeBase, productoDeBase } from "../integracion/catalogo-apoyo";
import { existenciaDe } from "../integracion/stock-apoyo";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";
import { fijarElCorteDelRecorrido } from "./apoyo/corte-de-jornada";

/**
 * (DEC-STK-011) Además, vender sin existencias: con el control en AVISAR (nace así), la venta rápida avisa «Va a quedar en negativo. ¿Confirmás?» antes de cobrar y no escribe nada; «Cancelar»
 * vuelve al cobro sin cobrar; «Confirmar» (con DOBLE toque) cobra una sola vez, deja el stock en negativo y la excepción auditada con la persona.
 *
 * El tilde «Se controla el stock» de la ficha del producto, de punta a punta en la app REAL construida y con un navegador real (PR-3 de Catálogo): el gerente abre un insumo, marca la casilla, guarda
 * (con un DOBLE toque), recarga y sigue marcada; la desmarca, guarda, recarga y sigue desmarcada. Un producto vendible no la muestra. Lo que esta prueba ve y las de componentes no: la página en el
 * servidor (permisos, lectura de la base), la acción de servidor con sus dos transacciones, las cabeceras de la app (CSP) y que ningún componente rompa en el navegador (React #441). Lo que queda
 * escrito (un artículo, una sola auditoría) lo comprueba contra la base.
 */
const base = inject("baseDePruebas");
const stockAbierto = (CATALOGO_DE_MODULOS.stock.estado as string) === "disponible";

describe.skipIf(base === null || !stockAbierto)(
  "recorrido del tilde «Se controla el stock»",
  () => {
    let mundo: MundoDelRecorrido;
    let navegador: Browser;
    let contexto: BrowserContext;
    let pagina: Page;
    let vigilante: Vigilante;
    let insumo = "";
    let plato = "";

    const contar = async (sql: string, producto: string) =>
      Number(
        (await mundo.mundo.dueno.query<{ n: string }>(sql, [mundo.empresa, producto])).rows[0]?.n,
      );
    const articulosActivos = (producto: string) =>
      contar(
        "select count(*)::text as n from articulo_de_stock where empresa_id = $1 and producto_id = $2 and activo",
        producto,
      );
    const auditorias = (accion: string, producto: string) =>
      contar(
        `select count(*)::text as n from auditoria_empresa a join articulo_de_stock s on s.id::text = a.entidad_id::text where a.empresa_id = $1 and s.producto_id = $2 and a.accion = '${accion}'`,
        producto,
      );
    // Cambiar la casilla pide confirmación (DEC-0813): se toca y se confirma en el diálogo.
    const cambiarYConfirmar = async (marcada: boolean) => {
      await casilla().click();
      await pagina.getByRole("button", { name: "Confirmar" }).click();
      await casilla().waitFor();
      expect(await casilla().isChecked()).toBe(marcada);
    };
    const casilla = () => pagina.getByRole("checkbox", { name: "Se controla el stock" });
    const abrir = async (producto: string) => {
      const r = await pagina.goto(`${mundo.url}/catalogo/productos/${producto}`);
      await pagina.waitForLoadState("networkidle");
      expect(r?.status()).toBe(200);
    };
    const guardarDosVeces = async () => {
      // Se espera la respuesta de la acción antes de seguir: si no, recargar la página corta el envío en curso y la prueba lee la base antes de que se escriba.
      const respuesta = pagina.waitForResponse((r) => r.request().method() === "POST");
      await pagina.getByRole("button", { name: "Guardar", exact: true }).dblclick();
      await respuesta;
      // Y que la página termine de volver a pintarse (el botón deja de estar ocupado): recargar en medio de esa navegación la aborta.
      await pagina.locator('button[aria-busy="true"]').waitFor({ state: "detached" });
      await pagina.waitForLoadState("networkidle");
    };

    beforeAll(async () => {
      if (base === null) return;
      mundo = await armarMundoDelRecorrido(base, {
        modulos: ["facturacion", "catalogo", "stock"],
        modulosAdicionales: ["caja", "ventas"],
        perillas: { lotes: { tipo: "INTERRUPTOR", encendida: true } },
        activarModulosEnDesarrollo: true,
      });
      insumo = await productoDeBase(mundo.mundo.dueno, mundo.empresa, {
        nombre: "Harina",
        clase: "INSUMO",
      });
      plato = await productoDeBase(mundo.mundo.dueno, mundo.empresa, { nombre: "Milanesa" });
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

    it("la ficha de un insumo muestra la casilla sin tildar; ningún componente rompe", async () => {
      await abrir(insumo);
      await casilla().waitFor();
      expect(await casilla().isChecked()).toBe(false);
      expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
      expect(vigilante.tomar()).toEqual([]);
    });

    it("marcar y guardar con DOBLE TOQUE: queda UN artículo y UNA auditoría, y al recargar sigue marcada", async () => {
      await cambiarYConfirmar(true);
      await guardarDosVeces();
      await abrir(insumo);
      expect(await casilla().isChecked()).toBe(true);
      expect(await articulosActivos(insumo)).toBe(1);
      expect(await auditorias("ARTICULO_CONTROLADO", insumo)).toBe(1);
      expect(vigilante.tomar()).toEqual([]);
    });

    it("«Controlar por lote» desde la ficha: con DOBLE TOQUE queda UN control; destildar y guardar lo apaga sin borrarlo", async () => {
      const lote = () => pagina.getByRole("checkbox", { name: "Controlar por lote" });
      const activos = () =>
        contar(
          "select count(*)::text as n from control_de_lote c join articulo_de_stock s on s.id = c.articulo_id where s.empresa_id = $1 and s.producto_id = $2 and c.activo",
          insumo,
        );
      await lote().click();
      await guardarDosVeces();
      await abrir(insumo);
      expect(await lote().isChecked()).toBe(true);
      expect(await activos()).toBe(1);
      expect(await auditorias("LOTE_CONTROLADO", insumo)).toBe(1);
      expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
      await lote().click();
      await guardarDosVeces();
      await abrir(insumo);
      expect(await lote().isChecked()).toBe(false);
      expect(await activos()).toBe(0);
      expect(await auditorias("LOTE_DEJADO_DE_CONTROLAR", insumo)).toBe(1);
      expect(vigilante.tomar()).toEqual([]);
    });

    it("desmarcar y guardar: al recargar sigue desmarcada y el artículo queda inactivo", async () => {
      await cambiarYConfirmar(false);
      await guardarDosVeces();
      await abrir(insumo);
      expect(await casilla().isChecked()).toBe(false);
      expect(await articulosActivos(insumo)).toBe(0);
      expect(await auditorias("ARTICULO_DEJADO_DE_CONTROLAR", insumo)).toBe(1);
      expect(vigilante.tomar()).toEqual([]);
    });

    it("un producto vendible (un plato) no ofrece la casilla", async () => {
      await abrir(plato);
      await pagina.getByRole("button", { name: "Guardar", exact: true }).waitFor();
      expect(await pagina.getByRole("checkbox", { name: "Se controla el stock" }).count()).toBe(0);
      expect(await articulosActivos(plato)).toBe(0);
    });

    it("vender sin existencias (DEC-STK-011): avisa «Va a quedar en negativo. ¿Confirmás?» y no cobra nada; «Cancelar» vuelve al cobro; «Confirmar» con DOBLE toque cobra UNA vez y deja la excepción auditada", async () => {
      const c = mundo.mundo.dueno;
      const empresa = mundo.empresa;
      const sucursal = (
        await c.query<{ id: string }>("select id from sucursal where empresa_id = $1 limit 1", [
          empresa,
        ])
      ).rows[0]?.id as string;
      const persona = (
        await c.query<{ persona_id: string }>(
          "select persona_id from membresia where empresa_id = $1 limit 1",
          [empresa],
        )
      ).rows[0]?.persona_id as string;
      // Una gaseosa de reventa con su artículo de stock, a $ 800, SIN existencias, con el depósito de venta de la sucursal, que nació solo al controlar el insumo (la empresa no tiene fila de nivel: el control nace en AVISAR).
      const gaseosa = await productoDeBase(c, empresa, { nombre: "Gaseosa", clase: "REVENTA" });
      await precioDeBase(c, {
        empresa,
        producto: gaseosa,
        precio: "800.00",
        desde: "2026-01-01T00:00:00.000Z",
      });
      const articulo = (
        await c.query<{ id: string }>(
          `insert into articulo_de_stock (empresa_id, producto_id, unidad_de_stock_id, dimension)
           values ($1, $2, 'UNIDAD', 'CONTEO') returning id`,
          [empresa, gaseosa],
        )
      ).rows[0]?.id as string;
      const deposito = (
        await c.query<{ id: string }>(
          "select id from deposito where empresa_id = $1 and sucursal_id = $2 and de_venta",
          [empresa, sucursal],
        )
      ).rows[0]?.id as string;
      // La caja con su sesión abierta de hoy y el efectivo (abrirla es otra pantalla; ver `cobrar.recorrido.ts`).
      const caja = (
        await c.query<{ id: string }>(
          "insert into caja (empresa_id, sucursal_id, nombre) values ($1, $2, 'Caja 1') returning id",
          [empresa, sucursal],
        )
      ).rows[0]?.id;
      await c.query(
        "insert into medio_de_pago (empresa_id, tipo) values ($1, 'EFECTIVO') on conflict do nothing",
        [empresa],
      );
      const corte = await fijarElCorteDelRecorrido(c, empresa);
      try {
        await c.query("begin");
        await c.query("set local session_replication_role = replica");
        await c.query(
          `insert into sesion_caja (empresa_id, caja_id, fecha_negocio, hora_de_corte, zona_horaria, abierta_en, abierta_por, clave_idempotencia, huella)
           values ($1, $2, ((now() at time zone 'America/Argentina/Buenos_Aires') - $6::time::interval)::date, $6::time, 'America/Argentina/Buenos_Aires', now(), $3, $4, $5)`,
          [empresa, caja, persona, `recorrido-${"b".repeat(20)}`, "0".repeat(64), corte],
        );
        await c.query("commit");
      } catch (error) {
        await c.query("rollback");
        throw error;
      }
      const contarDe = async (tabla: string) =>
        Number(
          (
            await c.query<{ n: string }>(
              `select count(*)::text as n from ${tabla} where empresa_id = $1`,
              [empresa],
            )
          ).rows[0]?.n,
        );
      const excepciones = async () =>
        Number(
          (
            await c.query<{ n: string }>(
              `select count(*)::text as n from auditoria_empresa
                where empresa_id = $1 and accion = 'CONTROL_EXCEPCION' and despues->>'control' = 'stock.existencia_negativa'`,
              [empresa],
            )
          ).rows[0]?.n,
        );

      await pagina.goto(`${mundo.url}/ventas/venta-rapida`);
      await pagina.waitForLoadState("networkidle");
      await pagina.getByRole("button", { name: /^Gaseosa/ }).click();
      await pagina.getByRole("button", { name: "Cobrar", exact: true }).click();
      await pagina.getByRole("heading", { name: "Cobro", level: 2 }).waitFor();
      // Pasada la espera de apertura del cobro (500 ms), «Cobrar» manda el pedido.
      await pagina.waitForTimeout(700);
      await pagina.getByRole("button", { name: "Cobrar", exact: true }).click();
      await pagina.getByText("Va a quedar en negativo. ¿Confirmás?").waitFor();
      expect(await pagina.getByRole("button", { name: "Confirmar", exact: true }).count()).toBe(1);
      expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
      // No se cobró nada: ni ticket, ni cobro, ni movimiento de stock.
      expect([
        await contarDe("ticket"),
        await contarDe("cobro"),
        await contarDe("movimiento_de_stock"),
      ]).toEqual([0, 0, 0]);

      // «Cancelar»: el aviso se va y sigue sin cobrarse nada.
      await pagina.getByRole("button", { name: "Cancelar", exact: true }).click();
      await pagina.getByText("Va a quedar en negativo. ¿Confirmás?").waitFor({ state: "detached" });
      expect(await contarDe("ticket")).toBe(0);

      // Otra vez «Cobrar» y ahora «Confirmar» con DOBLE toque: una sola venta.
      await pagina.getByRole("button", { name: "Cobrar", exact: true }).click();
      await pagina.getByText("Va a quedar en negativo. ¿Confirmás?").waitFor();
      await pagina.getByRole("button", { name: "Confirmar", exact: true }).dblclick();
      await pagina.getByText("Ticket N.º 1").waitFor();
      expect([
        await contarDe("ticket"),
        await contarDe("cobro"),
        await contarDe("movimiento_de_stock"),
      ]).toEqual([1, 1, 1]);
      expect(await existenciaDe(c, deposito, articulo)).toBe("-1.0000");
      expect(await excepciones()).toBe(1);
      const quien = await c.query<{ actor_persona_id: string }>(
        `select actor_persona_id from auditoria_empresa
          where empresa_id = $1 and accion = 'CONTROL_EXCEPCION' and despues->>'control' = 'stock.existencia_negativa'`,
        [empresa],
      );
      expect(quien.rows[0]?.actor_persona_id).toBe(persona);
      expect(vigilante.tomar()).toEqual([]);
    });
  },
);
