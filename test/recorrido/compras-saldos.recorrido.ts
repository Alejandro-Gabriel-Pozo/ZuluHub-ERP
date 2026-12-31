import { randomUUID } from "node:crypto";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { PREFIJO_DE_NAVEGADOR } from "../../src/capacidades/autenticacion/host-de-autenticacion";
import { crearCasosDeUsoDeCaja } from "../../src/modulos/caja/publico";
import { empresaId, personaId, sucursalId } from "../../src/primitivas/identificadores/marca";
import { proveedorDeBase, claveDeCompra, huellaAlAzar } from "../integracion/compras-apoyo";
import { comoEmpresa, crearEntornoDePrueba } from "../integracion/entorno";
import { ahoraDeLaCorrida } from "../integracion/reloj-de-la-corrida";
import { REGLAS_DE_PRUEBA, valorDe } from "../integracion/ventas-apoyo";
import { numeroUnico } from "../integracion/unicos";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";
import { esperarLaAccion, otraPestana } from "./apoyo/accion";
import { abrirElMenuLateral } from "./apoyo/menu";

/**
 * Los saldos de proveedores (Compras CP-5b) de punta a punta en la app REAL con un navegador real y un Postgres real, con la persona como GERENTE:
 *  - «Proveedores con saldo»: desde el menú del área Compras; la fila muestra el nombre completo, lo que se debe y cuántas facturas «vencida»; tocarla abre la cuenta del proveedor (facturas a pagar con «vencida», estado de cuenta, desglose).
 *  - «Ajustar saldo»: sin motivo no se deja; con motivo, dos toques seguidos en «Registrar ajuste» = UN ajuste y UNA auditoría; el estado de cuenta lo muestra con quién y cuándo se registró.
 *  - «Anular» ese ajuste: la hoja pide el motivo y dos toques seguidos = UN registro que anula; el original queda tachado y con «Anulado» (solo él) y el registro nuevo dice «Anulación».
 *  - «Recuperar saldo a favor» (CP-4a): con un anticipo sin aplicar, la hoja no se registra sin medio, importe y motivo; no ofrece efectivo; con todo, dos toques seguidos = UN reintegro y UNA auditoría y el saldo a favor baja;
 *    «Anular» el reintegro: dos toques = UN espejo y el saldo a favor vuelve.
 *  - «Recuperar saldo a favor» en efectivo (CP-4b): sin caja abierta no se ofrece el efectivo; con una caja abierta aparece «Caja», el reintegro en efectivo entra a esa caja (una sola vez aunque se toque dos veces) y al anularlo la
 *    plata sale de la misma sesión.
 * Lo que no ven las pruebas de componentes: las acciones de servidor reales, la página con sus acciones ligadas (clave del intento, proveedor, ruta), la lectura de personas y las lecturas reales del libro.
 */
const base = inject("baseDePruebas");

describe.skipIf(base === null)("recorrido de compras: los saldos de proveedores", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;
  let sucursal = "";
  let persona = "";
  let proveedor = "";

  /** Sigue en una pestaña nueva para releer lo guardado (`apoyo/accion.ts`). */
  const releerEnOtraPestana = async () => {
    ({ pagina, vigilante } = await otraPestana(contexto, vigilante, HOST_DEL_RECORRIDO));
  };
  const ir = async (ruta: string, p: Page = pagina) => {
    await p.goto(`${mundo.url}${ruta}`);
    await p.waitForLoadState("networkidle");
  };
  const contar = async (consulta: string, parametros: unknown[]) =>
    Number((await mundo.mundo.dueno.query<{ n: string }>(consulta, parametros)).rows[0]?.n);
  const auditorias = (accion: string) =>
    contar(
      "select count(*)::text as n from auditoria_empresa where empresa_id = $1 and accion = $2",
      [mundo.empresa, accion],
    );
  const ajustes = () =>
    contar(
      "select count(*)::text as n from asiento_de_saldo where empresa_id = $1 and parte_id = $2 and clase = 'AJUSTE_DE_SALDO' and naturaleza = 'ORIGINAL'",
      [mundo.empresa, proveedor],
    );
  const espejos = () =>
    contar(
      "select count(*)::text as n from asiento_de_saldo where empresa_id = $1 and parte_id = $2 and clase = 'AJUSTE_DE_SALDO' and naturaleza = 'ANULACION'",
      [mundo.empresa, proveedor],
    );

  const reintegros = () =>
    contar(
      "select count(*)::text as n from reintegro_de_proveedor where empresa_id = $1 and proveedor_id = $2 and anula_a is null",
      [mundo.empresa, proveedor],
    );
  const espejosDeReintegro = () =>
    contar(
      "select count(*)::text as n from reintegro_de_proveedor where empresa_id = $1 and proveedor_id = $2 and anula_a is not null",
      [mundo.empresa, proveedor],
    );
  /** Lo que le queda abierto al anticipo (tope menos imputado). */
  const abiertoDelAnticipo = async (): Promise<string> =>
    (
      await mundo.mundo.dueno.query<{ p: string }>(
        `select (s.tope - s.importe_imputado)::text as p from asiento_de_saldo a join saldo_de_asiento s on s.asiento_id = a.id and s.empresa_id = a.empresa_id
          where a.empresa_id = $1 and a.parte_id = $2 and a.clase = 'CREDITO_A_FAVOR' and a.naturaleza = 'ORIGINAL'`,
        [mundo.empresa, proveedor],
      )
    ).rows[0]?.p ?? "-";

  /** Un anticipo de 1.000,00 sin aplicar (un saldo a favor «sin sucursal»), como lo deja «Registrar anticipo» (CP-2a), cargado por SQL del dueño. */
  const anticipoSinAplicar = async (): Promise<void> => {
    const c = mundo.mundo.dueno;
    await c.query("begin");
    try {
      const asiento = await c.query<{ id: string }>(
        `insert into asiento_de_saldo (empresa_id, parte_id, sentido, clase, importe, origen_tipo, origen_id, origen_orden, clave_idempotencia, huella, hecho_en, registrado_por)
         values ($1, $2, 'A_PAGAR', 'CREDITO_A_FAVOR', -1000, 'compras.pago_a_proveedor', $3, 1, $4, $5, now(), $6) returning id`,
        [mundo.empresa, proveedor, randomUUID(), claveDeCompra(), huellaAlAzar(), persona],
      );
      await c.query(
        `insert into distribucion_de_asiento (empresa_id, asiento_id, sucursal_id, importe) values ($1, $2, null, -1000)`,
        [mundo.empresa, asiento.rows[0]?.id],
      );
      await c.query("commit");
    } catch (error) {
      await c.query("rollback");
      throw error;
    }
  };

  /** Una factura A (total 1210,00) VENCIDA con su cargo en el libro, cargada por SQL del dueño, como la deja «Registrar» (L1). */
  const facturaVencida = async (): Promise<void> => {
    const c = mundo.mundo.dueno;
    const comprobanteId = randomUUID();
    await c.query("begin");
    try {
      await c.query(
        `insert into comprobante_de_proveedor (id, empresa_id, proveedor_id, clase, tipo, punto_de_venta, numero, fecha_del_comprobante, neto_gravado, no_gravado, exento,
           iva, tributos_total, credito_fiscal_computable, total_calculado, total_segun_factura, proveedor_razon_social, nivel, clave_idempotencia, huella, registrado_por)
         values ($1, $2, $3, 'FACTURA', 'FACTURA_A', 1, $4, '2026-11-10', 1000, 0, 0, 210, 0, 210, 1210, 1210, 'Carnes del Sur', 'CON_COMPROBANTE', $5, $6, $7)`,
        [
          comprobanteId,
          mundo.empresa,
          proveedor,
          numeroUnico(),
          claveDeCompra(),
          huellaAlAzar(),
          persona,
        ],
      );
      const asiento = await c.query<{ id: string }>(
        `insert into asiento_de_saldo (empresa_id, parte_id, sentido, clase, importe, vence_el, origen_tipo, origen_id, origen_orden, clave_idempotencia, huella, hecho_en, registrado_por)
         values ($1, $2, 'A_PAGAR', 'CARGO_DE_FACTURA_DE_COMPRA', 1210, '2026-11-20', 'compras.factura', $3, 1, $4, $5, now(), $6) returning id`,
        [mundo.empresa, proveedor, comprobanteId, claveDeCompra(), huellaAlAzar(), persona],
      );
      await c.query(
        `insert into distribucion_de_asiento (empresa_id, asiento_id, sucursal_id, importe) values ($1, $2, $3, 1210)`,
        [mundo.empresa, asiento.rows[0]?.id, sucursal],
      );
      await c.query("commit");
    } catch (error) {
      await c.query("rollback");
      throw error;
    }
  };

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulosAdicionales: ["catalogo", "clientes", "compras", "caja"],
      activarModulosEnDesarrollo: true,
    });
    const c = mundo.mundo.dueno;
    sucursal = (
      await c.query<{ id: string }>("select id from sucursal where empresa_id = $1 limit 1", [
        mundo.empresa,
      ])
    ).rows[0]?.id as string;
    persona = (
      await c.query<{ persona_id: string }>(
        "select persona_id from membresia where empresa_id = $1 limit 1",
        [mundo.empresa],
      )
    ).rows[0]?.persona_id as string;
    proveedor = await proveedorDeBase(c, { empresa: mundo.empresa, persona }, "Carnes del Sur");
    await facturaVencida();
    const ejecutable = process.env["PEDERNAL_NAVEGADOR"];
    navegador = await chromium.launch({
      ...(ejecutable === undefined || ejecutable === "" ? {} : { executablePath: ejecutable }),
      args: ["--no-proxy-server"],
    });
    contexto = await navegador.newContext({ ignoreHTTPSErrors: true });
    await contexto.addCookies([
      ...mundo.cookies,
      {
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

  it("«Proveedores con saldo» desde el menú: la fila lleva el nombre completo, lo que se debe y «vencida»; tocarla abre la cuenta con facturas a pagar, estado de cuenta y desglose", async () => {
    // Se entra por el menú del área Compras (la entrada cuelga de un desplegable: el toque va directo al enlace).
    await ir("/");
    const entradaDelMenu = (await abrirElMenuLateral(pagina)).locator(
      'a[href="/compras/proveedores-con-saldo"]',
    );
    await entradaDelMenu.waitFor({ state: "attached" });
    await entradaDelMenu.dispatchEvent("click");
    await pagina.waitForURL(/\/compras\/proveedores-con-saldo$/);
    await pagina.getByRole("heading", { name: "Proveedores con saldo" }).waitFor();
    const fila = pagina.getByRole("link", { name: /Carnes del Sur/ });
    await fila.waitFor();
    await pagina.getByText("Debemos: $ 1.210,00").waitFor();
    await pagina.getByText("1 · vencida").waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await fila.click();
    await pagina.waitForURL(new RegExp(`/compras/proveedores/${proveedor}$`));
    await pagina.getByRole("heading", { name: "Facturas a pagar" }).waitFor();
    // Lo que se debe va antes de los datos que casi no cambian.
    const titulos = await pagina.getByRole("heading", { level: 3 }).allTextContents();
    expect(titulos.indexOf("Facturas a pagar")).toBeGreaterThan(-1);
    expect(titulos.indexOf("Facturas a pagar")).toBeLessThan(titulos.indexOf("Puntos de venta"));
    await pagina
      .getByText(/· vencida/)
      .first()
      .waitFor();
    await pagina.getByRole("heading", { name: "Estado de cuenta" }).waitFor();
    await pagina.getByRole("heading", { name: "Sucursal" }).waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("«Ajustar saldo»: sin motivo no se deja; con motivo, dos toques seguidos = UN ajuste y UNA auditoría; el estado de cuenta lo muestra con quién y cuándo", async () => {
    const antes = await auditorias("AJUSTE_DE_SALDO_REGISTRADO");
    await ir(`/compras/proveedores/${proveedor}`);
    await pagina.getByRole("button", { name: "Ajustar saldo" }).click();
    const hoja = pagina.getByRole("dialog");
    await hoja.getByLabel("Importe").waitFor();
    expect(await hoja.getByRole("button", { name: "Registrar ajuste" }).isDisabled()).toBe(true);
    await hoja.getByLabel("Importe").fill("1000");
    expect(await hoja.getByRole("button", { name: "Registrar ajuste" }).isDisabled()).toBe(true);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await hoja.getByLabel("Motivo").fill("Diferencia de inventario con el proveedor");
    await hoja.getByRole("button", { name: "Registrar ajuste" }).dblclick();
    await expect.poll(ajustes).toBe(1);
    await pagina.getByRole("dialog").waitFor({ state: "detached" });
    expect(await auditorias("AJUSTE_DE_SALDO_REGISTRADO")).toBe(antes + 1);
    expect(await ajustes()).toBe(1);
    await pagina.getByText("Diferencia de inventario con el proveedor").waitFor();
    await pagina
      .getByText(/Registrado \d{2}\/\d{2}\/\d{4} \d{2}:\d{2}/)
      .first()
      .waitFor();
    await pagina.getByText("$ 2.210,00").first().waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("«Anular» el ajuste: la hoja pide el motivo y dos toques seguidos = UN registro que anula; el original queda con «Anulado» (solo él) y el nuevo dice «Anulación»; el saldo vuelve al de antes", async () => {
    const antes = await auditorias("AJUSTE_DE_SALDO_ANULADO");
    await ir(`/compras/proveedores/${proveedor}`);
    await pagina.getByRole("button", { name: "Anular" }).click();
    const hoja = pagina.getByRole("dialog");
    await hoja.getByLabel("Motivo").waitFor();
    expect(await hoja.getByRole("button", { name: "Anular" }).isDisabled()).toBe(true);
    await hoja.getByLabel("Motivo").fill("Se cargó por error");
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await hoja.getByRole("button", { name: "Anular" }).dblclick();
    await expect.poll(espejos).toBe(1);
    await pagina.getByRole("dialog").waitFor({ state: "detached" });
    expect(await auditorias("AJUSTE_DE_SALDO_ANULADO")).toBe(antes + 1);
    expect(await ajustes()).toBe(1);
    // «Anulado» aparece una sola vez (en el original); el registro nuevo dice «Anulación» y sigue el motivo.
    await pagina.getByText(/Anulación ·/).waitFor();
    expect(await pagina.getByText(/· Anulado/).count()).toBe(1);
    await pagina.getByText("Se cargó por error").waitFor();
    // Ya no hay nada que anular: el original está anulado y el registro que anula no se anula.
    expect(await pagina.getByRole("button", { name: "Anular" }).count()).toBe(0);
    await pagina.getByText("$ 1.210,00").first().waitFor();
    expect(vigilante.tomar()).toEqual([]);
  });

  it("«Recuperar saldo a favor»: sin saldo reintegrable no hay botón; con un anticipo, no se registra sin medio, importe y motivo, no ofrece efectivo, y dos toques seguidos = UN reintegro y UNA auditoría; el saldo a favor baja", async () => {
    await ir(`/compras/proveedores/${proveedor}`);
    expect(await pagina.getByRole("button", { name: "Recuperar saldo a favor" }).count()).toBe(0);
    await anticipoSinAplicar();
    const antes = await auditorias("REINTEGRO_DE_PROVEEDOR_REGISTRADO");
    await ir(`/compras/proveedores/${proveedor}`);
    await pagina.getByRole("button", { name: "Recuperar saldo a favor" }).click();
    const hoja = pagina.getByRole("dialog");
    await hoja.getByLabel("Importe").waitFor();
    const registrar = hoja.getByRole("button", { name: "Registrar reintegro" });
    expect(await registrar.isDisabled()).toBe(true);
    // El medio no ofrece efectivo.
    expect(await hoja.getByRole("option", { name: "Efectivo" }).count()).toBe(0);
    await hoja.getByLabel("Medio").selectOption("TRANSFERENCIA");
    await hoja.getByLabel("Importe").fill("300");
    expect(await registrar.isDisabled()).toBe(true);
    await hoja.getByLabel("Motivo").fill("El proveedor devolvió parte del anticipo");
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await esperarLaAccion(pagina, () => registrar.dblclick());
    await expect.poll(reintegros).toBe(1);
    await pagina.getByRole("dialog").waitFor({ state: "detached" });
    expect(await auditorias("REINTEGRO_DE_PROVEEDOR_REGISTRADO")).toBe(antes + 1);
    expect(await reintegros()).toBe(1);
    expect(await abiertoDelAnticipo()).toBe("700.00");
    // La ficha se recarga sola al terminar: el reintegro vigente ofrece «Anular».
    await expect.poll(() => pagina.getByRole("button", { name: "Anular" }).count()).toBe(1);
    expect(vigilante.tomar()).toEqual([]);
    await releerEnOtraPestana();
  });

  it("pedir más de lo que le queda al saldo no se deja: la hoja lo dice y nada queda", async () => {
    await ir(`/compras/proveedores/${proveedor}`);
    await pagina.getByRole("button", { name: "Recuperar saldo a favor" }).click();
    const hoja = pagina.getByRole("dialog");
    await hoja.getByLabel("Importe").waitFor();
    await hoja.getByLabel("Medio").selectOption("TRANSFERENCIA");
    await hoja.getByLabel("Importe").fill("800");
    await hoja.getByLabel("Motivo").fill("Pide de más");
    await hoja.getByRole("button", { name: "Registrar reintegro" }).click();
    await hoja.getByText(/El importe supera el saldo a favor disponible/).waitFor();
    expect(await reintegros()).toBe(1);
    expect(await abiertoDelAnticipo()).toBe("700.00");
  });

  it("«Anular» el reintegro: la hoja pide el motivo y dos toques seguidos = UN registro que anula; el saldo a favor vuelve", async () => {
    const antes = await auditorias("REINTEGRO_DE_PROVEEDOR_ANULADO");
    await ir(`/compras/proveedores/${proveedor}`);
    await pagina.getByRole("button", { name: "Anular" }).click();
    const hoja = pagina.getByRole("dialog");
    await hoja.getByLabel("Motivo").waitFor();
    expect(await hoja.getByRole("button", { name: "Anular" }).isDisabled()).toBe(true);
    await hoja.getByLabel("Motivo").fill("Se cargó por error");
    await hoja.getByRole("button", { name: "Anular" }).dblclick();
    await expect.poll(espejosDeReintegro).toBe(1);
    await pagina.getByRole("dialog").waitFor({ state: "detached" });
    expect(await auditorias("REINTEGRO_DE_PROVEEDOR_ANULADO")).toBe(antes + 1);
    expect(await abiertoDelAnticipo()).toBe("1000.00");
    expect(await pagina.getByRole("button", { name: "Anular" }).count()).toBe(0);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("EN EFECTIVO (CP-4b): con una caja abierta aparece «Caja» y el efectivo entra a esa caja una sola vez aunque se toque dos veces; al anular el reintegro la plata sale de la misma sesión", async () => {
    // Una caja con la sesión abierta, por el camino real (el caso de uso de caja), como la deja «Abrir caja».
    const c = mundo.mundo.dueno;
    await c.query(
      "insert into medio_de_pago (empresa_id, tipo) values ($1, 'EFECTIVO') on conflict do nothing",
      [mundo.empresa],
    );
    const cajaId = (
      await c.query<{ id: string }>(
        "insert into caja (empresa_id, sucursal_id, nombre) values ($1, $2, 'Caja del recorrido') returning id",
        [mundo.empresa, sucursal],
      )
    ).rows[0]?.id as string;
    const entorno = crearEntornoDePrueba(mundo.mundo.propia.base, 4);
    let sesionId = "";
    try {
      const caja = crearCasosDeUsoDeCaja({ transacciones: entorno, reglas: REGLAS_DE_PRUEBA });
      sesionId = valorDe(
        await caja.abrirSesion(
          {
            ...comoEmpresa(empresaId(mundo.empresa), personaId(persona), mundo.mundo.marcaA),
            ahora: ahoraDeLaCorrida(),
          },
          {
            claveDeIdempotencia: `clave-${randomUUID()}`,
            sucursalId: sucursalId(sucursal),
            cajaId,
            fondoInicial: { moneda: "ARS", monto: "5000.00" },
          },
        ),
      ).sesionId;
    } finally {
      await entorno.cerrar();
    }
    const efectivoDeLaCaja = async () =>
      (
        await c.query<{ t: string }>(
          "select coalesce(sum(importe), 0)::text as t from movimiento_caja where sesion_id = $1",
          [sesionId],
        )
      ).rows[0]?.t;
    const antes = await reintegros();
    await ir(`/compras/proveedores/${proveedor}`);
    await pagina.getByRole("button", { name: "Recuperar saldo a favor" }).click();
    const hoja = pagina.getByRole("dialog");
    await hoja.getByLabel("Importe").waitFor();
    expect(await hoja.getByLabel("Caja").count()).toBe(0);
    await hoja.getByLabel("Medio").selectOption("EFECTIVO");
    await hoja.getByLabel("Caja").waitFor();
    const registrar = hoja.getByRole("button", { name: "Registrar reintegro" });
    await hoja.getByLabel("Importe").fill("300");
    await hoja.getByLabel("Motivo").fill("El proveedor devolvió parte del anticipo en efectivo");
    // Sin caja elegida no se registra.
    expect(await registrar.isDisabled()).toBe(true);
    await hoja.getByLabel("Caja").selectOption(cajaId);
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await registrar.dblclick();
    await expect.poll(reintegros).toBe(antes + 1);
    await pagina.getByRole("dialog").waitFor({ state: "detached" });
    expect(await efectivoDeLaCaja()).toBe("5300.00");
    expect(
      await contar(
        "select count(*)::text as n from movimiento_caja where sesion_id = $1 and clase = 'INGRESO_MANUAL'",
        [sesionId],
      ),
    ).toBe(1);
    expect(await abiertoDelAnticipo()).toBe("700.00");
    // Anular el reintegro: la plata sale de la misma sesión.
    const anulaciones = await espejosDeReintegro();
    await expect.poll(() => pagina.getByRole("button", { name: "Anular" }).count()).toBe(1);
    await pagina.getByRole("button", { name: "Anular" }).click();
    const anular = pagina.getByRole("dialog");
    await anular.getByLabel("Motivo").fill("Se cargó por error");
    await anular.getByRole("button", { name: "Anular" }).dblclick();
    await expect.poll(espejosDeReintegro).toBe(anulaciones + 1);
    await pagina.getByRole("dialog").waitFor({ state: "detached" });
    expect(await efectivoDeLaCaja()).toBe("5000.00");
    expect(await abiertoDelAnticipo()).toBe("1000.00");
    expect(vigilante.tomar()).toEqual([]);
  });

  it("la ficha de un proveedor que no existe responde sin los saldos", async () => {
    await ir("/compras/proveedores/0b0b0b0b-1111-4222-8333-444444444444");
    expect(await pagina.getByRole("button", { name: "Ajustar saldo" }).count()).toBe(0);
  });
});
