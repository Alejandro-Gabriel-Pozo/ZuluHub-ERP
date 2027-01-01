import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { type DependenciasDeCobrarDeudaWeb } from "../../src/composicion/cobrar-deuda-web";
import {
  crearCobranzaACuenta,
  crearLecturasDeCobrarDeuda,
} from "../../src/composicion/cobranza-a-cuenta";
import type { TxDeApp } from "../../src/composicion/conexiones";
import { armarPiezasDeNotasEnTx } from "../../src/composicion/piezas-de-notas";
import type { Transacciones } from "../../src/puertos/transacciones";
import { apoyoDeRefacturar, pesos } from "./ventas-refacturar-apoyo";
import { claveNueva } from "./caja-apoyo";
import {
  REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE,
  cuentaConLinea,
  montarVentas,
  nuevoId,
  valorDe,
  type MundoDeVentas,
} from "./ventas-apoyo";
import {
  crearFiscalDePrueba,
  escenarioFacturable,
  type EscenarioDeFacturacionDeTickets,
} from "./ventas-facturar-apoyo";

/**
 * El tope de devolución en caja de un ticket que se volvió a facturar, con los casos de uso, el trabajo de la nota y la base reales: con factura vigente cuentan solo SUS notas de crédito.
 * Previene: devolver con la nota de la factura reemplazada quedando la factura nueva vigente.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

type Apoyo = ReturnType<typeof apoyoDeRefacturar>;

describe.skipIf(base === null)("ventas: tope de devolución de un ticket vuelto a facturar", () => {
  let m: MundoDeVentas;
  let e: EscenarioDeFacturacionDeTickets;
  let fiscal: ReturnType<typeof crearFiscalDePrueba>;
  let venta: Apoyo["venta"];
  let facturarAntesDeCobrar: Apoyo["facturarAntesDeCobrar"];
  let facturar: Apoyo["facturar"];
  let autorizada: Apoyo["autorizada"];
  let nota: Apoyo["nota"];
  let aplicar: Apoyo["aplicar"];
  let facturarYAnular: Apoyo["facturarYAnular"];
  let cobrarEnCaja: Apoyo["cobrarEnCaja"];

  beforeAll(async () => {
    if (base === null) return;
    m = await montarVentas(base, {
      facturacion: true,
      cuentaCorriente: true,
      conexiones: 16,
      ajustarTx: (tx) => ({ ...tx, ...armarPiezasDeNotasEnTx(tx.db) }),
    });
    e = await escenarioFacturable(m);
    fiscal = crearFiscalDePrueba(m);
    fiscal.adelantar();
    const transacciones = m.entorno as unknown as Transacciones<TxDeApp>;
    const reglas = REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE;
    const cobro: DependenciasDeCobrarDeudaWeb = {
      cobranza: () => crearCobranzaACuenta({ transacciones, reglas }),
      lecturas: () => crearLecturasDeCobrarDeuda({ transacciones, reglas }),
      cajas: () => m.consultas,
      respuesta: { registrar: () => undefined },
    };
    ({
      venta,
      facturarAntesDeCobrar,
      facturar,
      autorizada,
      nota,
      aplicar,
      facturarYAnular,
      cobrarEnCaja,
    } = apoyoDeRefacturar(m, e, fiscal, cobro));
  });
  afterAll(async () => {
    if (base === null) return;
    await fiscal.cerrar();
    await m.cerrar();
  });

  /** Una venta de mostrador (sin cliente), emitida. */
  const mostrador = async () => {
    const { cuenta } = await cuentaConLinea(m, e, e.gerente);
    const ejemplarId = nuevoId();
    const t = valorDe(
      await m.casos.cerrarCuenta(e.gerente, {
        cuentaId: cuenta,
        ejemplarId,
        totalEsperado: pesos("1000.00"),
      }),
    );
    return { ticketId: t.ticketId, ejemplarId };
  };
  const devolvedor =
    (c: Awaited<ReturnType<Apoyo["cobrarEnCaja"]>>) =>
    (monto = "1000.00", clave = claveNueva()) =>
      m.caja.devolverDinero(e.gerente, {
        claveDeIdempotencia: clave,
        cajaId: c.caja.cajaId,
        cobranzaId: c.cobranzaId,
        motivo: "Producto en mal estado",
        lineas: [{ medioDePagoId: c.efectivo, cuentaDeCobroId: null, importe: pesos(monto) }],
      });
  const superaElTope = { ok: false, error: { error: "DEVOLUCION_SUPERA_EL_TOPE" } };
  const egresos = (cobranzaId: string) =>
    m.contar("select count(*) as n from movimiento_de_dinero where devuelve_origen_id = $1", [
      cobranzaId,
    ]);

  describe.each([
    ["mostrador", () => mostrador()],
    ["a cuenta", () => venta()],
  ])("%s", (_, vender) => {
    it.each([
      ["ya aplicada", true],
      ["sin aplicar", false],
    ])("facturada de nuevo con la nota vieja %s: esa nota no habilita devolver", async (__, ya) => {
      await facturarAntesDeCobrar(true);
      const v = await vender();
      const c = await cobrarEnCaja(v);
      const vieja = await nota(await autorizada(v.ticketId));
      if (ya) await aplicar(vieja);
      valorDe(await facturar(v.ticketId));
      if (!ya) await aplicar(vieja);
      expect(await devolvedor(c)()).toEqual({
        ok: false,
        error: "DEVOLUCION_REQUIERE_NOTA_DE_CREDITO",
      });
      expect(await egresos(c.cobranzaId)).toBe(0);
    });

    it("la nota de la factura vigente sí habilita: dos devoluciones a la vez y repetidas devuelven una sola vez", async () => {
      await facturarAntesDeCobrar(true);
      const v = await vender();
      const c = await cobrarEnCaja(v);
      await facturarYAnular(v.ticketId);
      const nueva = await nota(await autorizada(v.ticketId));
      const devolver = devolvedor(c);
      const clave = claveNueva();
      // La nota nueva todavía no llegó a la cuenta: el respaldo es el de la factura vigente.
      m.armarBarrera(2);
      const dos = await Promise.all([
        devolver("1000.00", clave),
        devolver("1000.00", claveNueva()),
      ]).finally(m.soltarBarrera);
      expect(dos.filter((r) => r.ok)).toHaveLength(1);
      expect(await egresos(c.cobranzaId)).toBe(1);
      await aplicar(nueva);
      expect(await devolver("1.00")).toMatchObject(superaElTope);
      expect(await egresos(c.cobranzaId)).toBe(1);
    });

    it("sin factura reemplazada no cambia: con su nota se devuelve y el doble toque no repite", async () => {
      await facturarAntesDeCobrar(true);
      const v = await vender();
      const c = await cobrarEnCaja(v);
      const unica = await nota(await autorizada(v.ticketId));
      const devolver = devolvedor(c);
      const clave = claveNueva();
      valorDe(await devolver("1000.00", clave));
      expect((await devolver("1000.00", clave)).ok).toBe(true);
      expect(await egresos(c.cobranzaId)).toBe(1);
      await aplicar(unica);
      expect(await devolver("1.00")).toMatchObject(superaElTope);
    });
  });
});
