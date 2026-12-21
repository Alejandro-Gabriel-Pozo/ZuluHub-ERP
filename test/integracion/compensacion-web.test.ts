import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  crearCompensacion,
  crearConsultasDeLaCompensacion,
} from "../../src/composicion/compensacion";
import {
  anularLaCompensacion,
  compensarLasCuentas,
  hojaDeLaCompensacion,
  type DependenciasDeCompensacionWeb,
} from "../../src/composicion/compensacion-web";
import type { TxDeApp } from "../../src/composicion/conexiones";
import { registrarAsientoEnTx } from "../../src/modulos/saldos_de_partes/publico";
import { ARS } from "../../src/primitivas/dinero/moneda";
import { importeDesdeTexto } from "../../src/primitivas/dinero/importe";
import type { Transacciones } from "../../src/puertos/transacciones";
import { HUELLA, claveNueva } from "./caja-apoyo";
import { cuitUnico, sufijoUnico } from "./unicos";
import {
  REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE,
  cuentaConLinea,
  montarVentas,
  nuevoId,
  valorDe,
  type EscenarioDeVentas,
  type MundoDeVentas,
} from "./ventas-apoyo";

/**
 * «Compensar cuentas», su hoja y «Anular» por la composición web (D; DEC-CCL-023), con base real y roles reales. Previene: compensar con los lados desiguales o por más de lo pendiente saltando la pantalla,
 * compensar o anular dos veces por un reintento (misma clave), ver o tocar las cuentas de otra empresa, anular una compensación que es de otra parte, compensar sin el permiso, y que la hoja muestre otra cosa que lo
 * que hay en el libro (el número del ticket detrás de cada cargo). NO corre sin Postgres 18 (`uuidv7()`).
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const rechazoCon = (codigo: string): { ok: false; error: unknown } => ({
  ok: false,
  error: expect.objectContaining({ codigo }) as unknown,
});
const GENERICO = rechazoCon("CAJA_ACCION_NO_PERMITIDA");
const SIN_PERMISO = rechazoCon("SIN_PERMISO");
const ars = (t: string) => importeDesdeTexto(ARS, t);

describe.skipIf(base === null)("composición web: compensar cuentas (D)", () => {
  let m: MundoDeVentas;
  let e: EscenarioDeVentas;
  let otra: EscenarioDeVentas;
  let d: DependenciasDeCompensacionWeb;
  const registrados: string[] = [];

  beforeAll(async () => {
    if (base === null) return;
    m = await montarVentas(base, { conexiones: 16, cuentaCorriente: true });
    e = await m.escenario();
    otra = await m.escenario();
    // El entorno de ventas no arma las piezas de fiscal ni de compras que nombran sus facturas: acá no hay ninguna factura detrás de un cargo (los tickets sí son reales).
    const transacciones = {
      ejecutar: (
        opciones: Parameters<typeof m.entorno.ejecutar>[0],
        trabajo: (tx: TxDeApp) => Promise<unknown>,
      ) =>
        m.entorno.ejecutar(
          opciones,
          (tx) =>
            trabajo({
              ...tx,
              lecturasDeFacturasParaCargar: { numerosDe: () => Promise.resolve([]) },
              comprobantesDeProveedor: { obtener: () => Promise.resolve(null) },
            } as unknown as TxDeApp) as never,
        ),
    } as unknown as Transacciones<TxDeApp>;
    const reglas = REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE;
    d = {
      casos: () => crearCompensacion({ transacciones, reglas }),
      consultas: () => crearConsultasDeLaCompensacion({ transacciones, reglas }),
      respuesta: { registrar: (x: string) => registrados.push(x) },
    };
  });
  afterAll(async () => {
    if (base !== null) await m.cerrar();
  });

  /** Una parte cliente Y proveedor, con la cuenta corriente habilitada (la hoja se lee de la ficha). */
  const parte = async (de: EscenarioDeVentas = e): Promise<string> => {
    const id = randomUUID();
    await m.dueno.query(
      `insert into parte (id, empresa_id, idempotencia_alta, naturaleza, nombre, documento_tipo, documento_numero, creado_por)
       values ($1, $2, gen_random_uuid(), 'JURIDICA', $3, 'CUIT', $4, $5)`,
      [id, de.empresa, `Parte ${sufijoUnico()}`, cuitUnico(), de.gerente.personaId],
    );
    for (const rol of ["CUSTOMER", "PROVEEDOR"]) {
      await m.dueno.query(
        "insert into parte_rol (empresa_id, parte_id, rol, activo) values ($1, $2, $3, true)",
        [de.empresa, id, rol],
      );
    }
    await m.dueno.query(
      `insert into cuenta_del_cliente (empresa_id, parte_id, plazo_dias, limite, clave_idempotencia, huella, habilitada_por)
       values ($1, $2, 30, '100000.00', $3, $4, $5)`,
      [de.empresa, id, claveNueva(), HUELLA, de.gerente.personaId],
    );
    return id;
  };
  /** Un cargo de `importe` pesos del libro (sin documento conocido). */
  const cargo = async (
    parteId: string,
    lado: "A_COBRAR" | "A_PAGAR",
    importe: string,
    de: EscenarioDeVentas = e,
  ): Promise<string> => {
    const r = await m.entorno.ejecutar({ contexto: de.gerente }, async (tx) =>
      registrarAsientoEnTx(tx as unknown as TxDeApp, de.gerente, {
        parteId,
        sentido: lado,
        clase: lado === "A_COBRAR" ? "CARGO_DE_VENTA_A_CUENTA" : "CARGO_DE_FACTURA_DE_COMPRA",
        importe: ars(importe),
        origen: { tipo: "pruebas.cargo", id: randomUUID(), orden: 1 },
        venceEl: null,
        clave: randomUUID(),
        hechoEn: de.gerente.ahora,
        distribucion: [{ centroDeCosto: de.sucursal, importe: ars(importe) }],
      }),
    );
    if (!r.ok) throw new Error(`no se pudo cargar: ${JSON.stringify(r.error)}`);
    return r.valor.asientoId;
  };
  const pendiente = async (asientoId: string): Promise<string> =>
    (
      await m.filas<{ p: string }>(
        "select (tope - importe_imputado)::text as p from saldo_de_asiento where asiento_id = $1",
        [asientoId],
      )
    )[0]?.p as string;
  const hoja = async (parteId: string, de: EscenarioDeVentas = e) => {
    const h = await hojaDeLaCompensacion(d, de.gerente, { parteId });
    if (!h.ok) throw new Error(`sin hoja: ${JSON.stringify(h.error)} ${registrados.join(" | ")}`);
    return h.dato;
  };
  const pedido = (
    parteId: string,
    cobrar: string,
    pagar: string,
    monto: string,
    clave = claveNueva(),
  ) => ({
    claveIdempotencia: clave,
    parteId,
    monto,
    referencia: null,
    aCobrar: [{ cargoId: cobrar, monto }],
    aPagar: [{ cargoId: pagar, monto }],
  });
  const asientosDeCompensacion = (parteId: string) =>
    m.contar(
      "select count(*) as n from asiento_de_saldo where empresa_id = $1 and parte_id = $2 and clase = 'COMPENSACION'",
      [e.empresa, parteId],
    );

  it("la hoja trae los dos lados con su pendiente, el número del ticket detrás de un cargo y sin compensaciones", async () => {
    const p = await parte();
    const { cuenta } = await cuentaConLinea(m, e, e.gerente);
    const cerrada = valorDe(
      await m.casos.cerrarCuenta(e.gerente, {
        cuentaId: cuenta,
        ejemplarId: nuevoId(),
        clienteId: p,
        totalEsperado: { moneda: "ARS", monto: "1000.00" },
      }),
    );
    expect(cerrada).toBeDefined();
    const pagar = await cargo(p, "A_PAGAR", "250.00");
    const h = await hoja(p);
    expect(h.parte.id).toBe(p);
    expect(h.aCobrar).toHaveLength(1);
    expect(h.aCobrar[0]?.pendiente).toEqual({ moneda: "ARS", monto: "1000.00" });
    expect(h.aCobrar[0]?.documento?.tipo).toBe("TICKET");
    expect(h.aPagar.map((c) => [c.cargoId, c.pendiente.monto, c.documento])).toEqual([
      [pagar, "250.00", null],
    ]);
    expect(h.compensaciones).toEqual([]);
  });

  it("compensar baja las dos facturas; la misma clave otra vez no compensa dos veces; anular las devuelve y es repetible", async () => {
    const p = await parte();
    const cobrar = await cargo(p, "A_COBRAR", "1000.00");
    const pagar = await cargo(p, "A_PAGAR", "700.00");
    const ped = pedido(p, cobrar, pagar, "700.00");
    expect(await compensarLasCuentas(d, e.gerente, ped)).toEqual({
      ok: true,
      dato: { yaExistia: false },
    });
    expect(await compensarLasCuentas(d, e.gerente, ped)).toEqual({
      ok: true,
      dato: { yaExistia: true },
    });
    expect(await asientosDeCompensacion(p)).toBe(2);
    expect(await pendiente(cobrar)).toBe("300.00");
    expect(await pendiente(pagar)).toBe("0.00");
    const despues = await hoja(p);
    expect(despues.aPagar).toEqual([]);
    expect(despues.aCobrar[0]?.pendiente.monto).toBe("300.00");
    expect(despues.compensaciones).toHaveLength(1);
    expect(despues.compensaciones[0]).toMatchObject({
      compensacionId: ped.claveIdempotencia,
      importe: { monto: "700.00" },
      anulada: false,
    });

    const anular = {
      claveIdempotencia: claveNueva(),
      parteId: p,
      compensacionId: ped.claveIdempotencia,
      motivo: "Se cargó mal",
    };
    expect(await anularLaCompensacion(d, e.gerente, anular)).toEqual({
      ok: true,
      dato: { yaExistia: false },
    });
    expect(await anularLaCompensacion(d, e.gerente, anular)).toEqual({
      ok: true,
      dato: { yaExistia: true },
    });
    expect(await pendiente(cobrar)).toBe("1000.00");
    expect(await pendiente(pagar)).toBe("700.00");
    expect((await hoja(p)).compensaciones[0]?.anulada).toBe(true);
  });

  it("saltando la pantalla: lados desiguales, más que lo pendiente, moneda o claves de más: el genérico y nada escrito", async () => {
    const p = await parte();
    const cobrar = await cargo(p, "A_COBRAR", "1000.00");
    const pagar = await cargo(p, "A_PAGAR", "700.00");
    const base0 = pedido(p, cobrar, pagar, "500.00");
    const desiguales = { ...base0, aPagar: [{ cargoId: pagar, monto: "400.00" }] };
    expect(await compensarLasCuentas(d, e.gerente, desiguales)).toEqual(GENERICO);
    const demas = pedido(p, cobrar, pagar, "800.00");
    expect(await compensarLasCuentas(d, e.gerente, demas)).toEqual(GENERICO);
    expect(await compensarLasCuentas(d, e.gerente, { ...base0, moneda: "USD" })).toEqual(GENERICO);
    expect(await compensarLasCuentas(d, e.gerente, { ...base0, empresaId: otra.empresa })).toEqual(
      GENERICO,
    );
    expect(await compensarLasCuentas(d, e.gerente, { ...base0, monto: "5e2" })).toEqual(GENERICO);
    expect(await asientosDeCompensacion(p)).toBe(0);
    expect(await pendiente(cobrar)).toBe("1000.00");
    expect(await pendiente(pagar)).toBe("700.00");
  });

  it("la misma clave con otro contenido se rechaza y no cambia lo compensado", async () => {
    const p = await parte();
    const cobrar = await cargo(p, "A_COBRAR", "1000.00");
    const pagar = await cargo(p, "A_PAGAR", "1000.00");
    const clave = claveNueva();
    expect(
      (await compensarLasCuentas(d, e.gerente, pedido(p, cobrar, pagar, "300.00", clave))).ok,
    ).toBe(true);
    expect(
      await compensarLasCuentas(d, e.gerente, pedido(p, cobrar, pagar, "400.00", clave)),
    ).toEqual(GENERICO);
    expect(await pendiente(cobrar)).toBe("700.00");
  });

  it("dos compensaciones a la vez sobre la misma factura que juntas pasan lo pendiente: una sola entra", async () => {
    const p = await parte();
    const cobrar = await cargo(p, "A_COBRAR", "1000.00");
    const pagarA = await cargo(p, "A_PAGAR", "700.00");
    const pagarB = await cargo(p, "A_PAGAR", "700.00");
    const rs = await Promise.all([
      compensarLasCuentas(d, e.gerente, pedido(p, cobrar, pagarA, "700.00")),
      compensarLasCuentas(d, e.gerente, pedido(p, cobrar, pagarB, "700.00")),
    ]);
    expect(rs.filter((r) => r.ok)).toHaveLength(1);
    expect(rs.filter((r) => !r.ok)).toEqual([GENERICO]);
    expect(await pendiente(cobrar)).toBe("300.00");
    expect(await asientosDeCompensacion(p)).toBe(2);
  });

  it("otra empresa ni ve la hoja ni compensa ni anula las cuentas de esta parte", async () => {
    const p = await parte();
    const cobrar = await cargo(p, "A_COBRAR", "100.00");
    const pagar = await cargo(p, "A_PAGAR", "100.00");
    expect(await hojaDeLaCompensacion(d, otra.gerente, { parteId: p })).toEqual(GENERICO);
    expect(await compensarLasCuentas(d, otra.gerente, pedido(p, cobrar, pagar, "100.00"))).toEqual(
      GENERICO,
    );
    const ped = pedido(p, cobrar, pagar, "100.00");
    expect((await compensarLasCuentas(d, e.gerente, ped)).ok).toBe(true);
    expect(
      await anularLaCompensacion(d, otra.gerente, {
        claveIdempotencia: claveNueva(),
        parteId: p,
        compensacionId: ped.claveIdempotencia,
        motivo: "x",
      }),
    ).toEqual(GENERICO);
    expect(await pendiente(cobrar)).toBe("0.00");
  });

  it("anular con la parte de otra compensación es el genérico; una parte que no es un id también", async () => {
    const p1 = await parte();
    const p2 = await parte();
    const cobrar = await cargo(p1, "A_COBRAR", "100.00");
    const pagar = await cargo(p1, "A_PAGAR", "100.00");
    const ped = pedido(p1, cobrar, pagar, "100.00");
    expect((await compensarLasCuentas(d, e.gerente, ped)).ok).toBe(true);
    expect(
      await anularLaCompensacion(d, e.gerente, {
        claveIdempotencia: claveNueva(),
        parteId: p2,
        compensacionId: ped.claveIdempotencia,
        motivo: "x",
      }),
    ).toEqual(GENERICO);
    expect(await hojaDeLaCompensacion(d, e.gerente, { parteId: "no-es-un-id" })).toEqual(GENERICO);
    expect(await pendiente(cobrar)).toBe("0.00");
  });

  it("sin el permiso de compensar (un operador) dice sin permiso y no escribe", async () => {
    const p = await parte();
    const cobrar = await cargo(p, "A_COBRAR", "100.00");
    const pagar = await cargo(p, "A_PAGAR", "100.00");
    expect(await compensarLasCuentas(d, e.operador, pedido(p, cobrar, pagar, "100.00"))).toEqual(
      SIN_PERMISO,
    );
    expect(await asientosDeCompensacion(p)).toBe(0);
  });
});
