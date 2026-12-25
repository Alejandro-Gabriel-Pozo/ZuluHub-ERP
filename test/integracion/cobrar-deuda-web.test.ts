import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  crearCobranzaACuenta,
  crearLecturasDeCobrarDeuda,
} from "../../src/composicion/cobranza-a-cuenta";
import {
  buscarDeudores,
  cobrarLaDeuda,
  hojaDeCobrarDeuda,
  type DependenciasDeCobrarDeudaWeb,
} from "../../src/composicion/cobrar-deuda-web";
import type { TxDeApp } from "../../src/composicion/conexiones";
import type { Transacciones } from "../../src/puertos/transacciones";
import { HUELLA, claveNueva } from "./caja-apoyo";
import { cuitUnico, sufijoUnico } from "./unicos";
import {
  REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE,
  cuentaConLinea,
  montarVentas,
  nuevaClave,
  nuevoId,
  valorDe,
  type EscenarioDeVentas,
  type MundoDeVentas,
} from "./ventas-apoyo";

/**
 * «Cobrar deuda» de punta a punta por la composición web (DEC-CCL-030 a 032), con base y roles reales y como el OPERADOR: buscar por nombre, la hoja (solo lo que hace falta) y el cobro. Previene:
 * que se vea de más (otra empresa, límite, saldo), un pedido con claves de más (el alcance o el tope puestos desde afuera) y un cobro doble.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

describe.skipIf(base === null)("composición web: cobrar deuda", () => {
  let m: MundoDeVentas;
  let e: EscenarioDeVentas;
  let otra: EscenarioDeVentas;
  let d: DependenciasDeCobrarDeudaWeb;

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
      cobranza: () => crearCobranzaACuenta({ transacciones, reglas }),
      lecturas: () => crearLecturasDeCobrarDeuda({ transacciones, reglas }),
      cajas: () => m.consultas,
      respuesta: { registrar: () => undefined },
    };
  });
  afterAll(async () => {
    if (base !== null) await m.cerrar();
  });

  const cliente = async (nombre: string, de: EscenarioDeVentas = e): Promise<string> => {
    const id = randomUUID();
    await m.dueno.query(
      `insert into parte (id, empresa_id, idempotencia_alta, naturaleza, nombre, documento_tipo, documento_numero, creado_por)
       values ($1, $2, gen_random_uuid(), 'JURIDICA', $3, 'CUIT', $4, $5)`,
      [id, de.empresa, nombre, cuitUnico(), de.gerente.personaId],
    );
    await m.dueno.query(
      "insert into parte_rol (empresa_id, parte_id, rol, activo) values ($1, $2, 'CUSTOMER', true)",
      [de.empresa, id],
    );
    await m.dueno.query(
      `insert into cuenta_del_cliente (empresa_id, parte_id, plazo_dias, limite, clave_idempotencia, huella, habilitada_por)
       values ($1, $2, 30, '100000.00', $3, $4, $5)`,
      [de.empresa, id, claveNueva(), HUELLA, de.gerente.personaId],
    );
    return id;
  };
  const aCuenta = async (clienteId: string, de: EscenarioDeVentas = e) => {
    const { cuenta } = await cuentaConLinea(m, de, de.gerente);
    return valorDe(
      await m.casos.cerrarCuenta(de.gerente, {
        cuentaId: cuenta,
        ejemplarId: nuevoId(),
        clienteId,
        totalEsperado: { moneda: "ARS", monto: "1000.00" },
      }),
    );
  };

  it("buscar: solo por nombre (sin tildes ni mayúsculas), con al menos tres letras, solo quien debe y solo id y nombre; otra empresa no aparece", async () => {
    const marca = sufijoUnico();
    const conDeuda = await cliente(`Ñandú ${marca}`);
    await aCuenta(conDeuda);
    await cliente(`Ñandú sin deuda ${marca}`);
    await aCuenta(await cliente(`Ñandú ajeno ${marca}`, otra), otra);
    const r = await buscarDeudores(d, e.operador, `nandu ${marca}`);
    expect(r).toEqual({
      ok: true,
      dato: { corta: false, clientes: [{ clienteId: conDeuda, nombre: `Ñandú ${marca}` }] },
    });
    expect(await buscarDeudores(d, e.operador, "ña")).toEqual({
      ok: true,
      dato: { corta: true, clientes: [] },
    });
  });

  it("la hoja: las deudas con su ticket y el total, sin más datos de la cuenta; una sucursal que no se ve es rechazo y un cliente de otra empresa no existe", async () => {
    const c = await cliente(`Hoja ${sufijoUnico()}`);
    const ticket = await aCuenta(c);
    await m.cajaAbierta(e);
    const hoja = await hojaDeCobrarDeuda(d, e.operador, e.sucursal, c);
    expect(hoja.ok, JSON.stringify(hoja)).toBe(true);
    if (!hoja.ok) return;
    expect(Object.keys(hoja.dato).sort()).toEqual([
      "cajas",
      "cliente",
      "deudas",
      "hayDeudaEnOtraSucursal",
      "jornadaActual",
      "opciones",
      "sucursal",
      "tieneSaldoAFavor",
      "total",
    ]);
    expect(hoja.dato.total).toEqual({ moneda: "ARS", monto: "1000.00" });
    expect(hoja.dato.deudas).toMatchObject([
      { documento: { tipo: "TICKET" }, ticketId: ticket.ticketId },
    ]);
    expect([hoja.dato.hayDeudaEnOtraSucursal, hoja.dato.tieneSaldoAFavor]).toEqual([false, false]);
    expect((await hojaDeCobrarDeuda(d, e.operador, e.otraSucursal, c)).ok).toBe(false);
    const ajeno = await cliente(`Ajeno ${sufijoUnico()}`, otra);
    expect((await hojaDeCobrarDeuda(d, e.operador, e.sucursal, ajeno)).ok).toBe(false);
  });

  it("cobrar: un pedido con claves de más no cobra; el mismo pedido dos veces cobra una; lo que cambió se dice", async () => {
    const c = await cliente(`Cobro ${sufijoUnico()}`);
    await aCuenta(c);
    const caja = await m.cajaAbierta(e);
    const pedido = {
      claveIdempotencia: nuevaClave(),
      clienteId: c,
      cajaId: caja.cajaId,
      cobros: [
        { medioDePagoId: caja.medios.EFECTIVO as string, cuentaDeCobroId: null, monto: "400.00" },
      ],
    };
    const ingresos = () =>
      m.contar(
        "select count(*) as n from asiento_de_saldo where parte_id = $1 and clase = 'COBRANZA'",
        [c],
      );
    for (const extra of [{ alcanceDeLaDeuda: "TODA_O_NADA" }, { sucursalId: e.sucursal }]) {
      expect((await cobrarLaDeuda(d, e.operador, { ...pedido, ...extra })).ok).toBe(false);
    }
    expect(await ingresos()).toBe(0);
    const primera = await cobrarLaDeuda(d, e.operador, pedido);
    expect(primera.ok, JSON.stringify(primera)).toBe(true);
    const segunda = await cobrarLaDeuda(d, e.operador, pedido);
    expect(segunda).toMatchObject({ ok: true, dato: { yaExistia: true } });
    expect(await ingresos()).toBe(1);
    expect(
      await cobrarLaDeuda(d, e.operador, {
        ...pedido,
        claveIdempotencia: nuevaClave(),
        primero: [randomUUID()],
      }),
    ).toMatchObject({ ok: false, error: { codigo: "VENTAS_DEUDA_CAMBIO" } });
    expect(await ingresos()).toBe(1);
  });
});
