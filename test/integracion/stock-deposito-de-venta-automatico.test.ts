import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearCasosDeUsoDeEmpresas } from "../../src/modulos/empresas/publico";
import { crearGanchoDeSucursalDeStock } from "../../src/modulos/stock/publico";
import { fechaDeNegocio } from "../../src/primitivas/tiempo/fecha-de-negocio";
import { productoDeBase } from "./catalogo-apoyo";
import { agotadaEnElResultado, repetirSiAgotada } from "./concurrencia-apoyo";
import {
  montarStock,
  nombreDeDeposito,
  nuevoId,
  RONDAS,
  valorDe,
  type EscenarioDeStock,
  type MontajeDeStock,
} from "./stock-casos-apoyo";

/**
 * El depósito «De venta» que nace solo: al crear una sucursal (gancho) y al empezar a controlar un producto (las sucursales que no tienen
 * ningún depósito). Base real: idempotencia, dos a la vez, aislamiento entre empresas y lo que NO se toca.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

describe.skipIf(base === null)("stock: depósito «De venta» automático", () => {
  let c: MontajeDeStock;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarStock(base);
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const depositos = (empresa: string) =>
    c.filas<{ sucursal_id: string; nombre: string; uso: string; de_venta: boolean }>(
      "select sucursal_id, nombre, uso, de_venta from deposito where empresa_id = $1 order by sucursal_id, nombre",
      [empresa],
    );
  const producto = (e: EscenarioDeStock) =>
    productoDeBase(c.dueno, e.empresa, { clase: "MATERIA_PRIMA" });
  const controlar = (e: EscenarioDeStock, productoId: string) =>
    c.casos.controlarArticulo(e.gerente, { productoId });
  const automatico = (sucursal: string) => ({
    sucursal_id: sucursal,
    nombre: "De venta",
    uso: "NORMAL",
    de_venta: true,
  });
  const porSucursal = <T extends { sucursal_id: string }>(filas: T[]) =>
    [...filas].sort((a, b) => a.sucursal_id.localeCompare(b.sucursal_id));
  const unoEnCadaSucursal = (e: EscenarioDeStock) =>
    porSucursal([automatico(e.sucursal), automatico(e.otraSucursal)]);
  /** El pedido se repite si pierde por agotamiento: es el mismo pedido, seguro por su identidad. */
  const firme = <R extends { readonly ok: boolean }>(trabajo: () => Promise<R>) =>
    repetirSiAgotada(trabajo, { esAgotada: (r) => agotadaEnElResultado(r as never) });
  const sucursales = () =>
    crearCasosDeUsoDeEmpresas({
      transacciones: c.entorno,
      reglas: c.reglas,
      ganchosDeSucursal: [crearGanchoDeSucursalDeStock(c.reglas)],
      ganchosAlDesactivarSucursal: [],
      fechaDeNegocio,
    });

  describe("al controlar un producto", () => {
    it("cada sucursal sin depósitos recibe el suyo, auditado; repetir o controlar otro producto no suma ninguno", async () => {
      const e = await c.escenario();
      const otra = await c.escenario();
      const primero = await producto(e);
      valorDe(await controlar(e, primero));
      valorDe(await controlar(e, primero));
      valorDe(await controlar(e, await producto(e)));

      expect(await depositos(e.empresa)).toEqual(unoEnCadaSucursal(e));
      expect(await depositos(otra.empresa)).toEqual([]);
      const registros = await c.auditoria(e.empresa, "DEPOSITO_CREADO");
      expect(registros).toHaveLength(2);
      expect(registros[0]).toMatchObject({
        actor_persona_id: e.personaDelGerente,
        despues: { deVenta: true, origen: "automático" },
      });
    });

    it("una sucursal que ya tiene algún depósito (aunque no sea de venta) no se toca, ni una cerrada", async () => {
      const e = await c.escenario();
      await c.deposito(e, { deVenta: false });
      await c.dueno.query("update sucursal set activa = false where id = $1", [e.otraSucursal]);
      valorDe(await controlar(e, await producto(e)));

      expect((await depositos(e.empresa)).map((d) => d.de_venta)).toEqual([false]);
    });

    it("un rechazo no deja ningún depósito", async () => {
      const e = await c.escenario();
      const id = await producto(e);
      expect((await c.casos.controlarArticulo(e.operador, { productoId: id })).ok).toBe(false);
      expect(await depositos(e.empresa)).toEqual([]);
    });

    it("dos personas controlando dos productos a la vez: un solo «De venta» por sucursal", async () => {
      for (let ronda = 0; ronda < RONDAS; ronda++) {
        const e = await c.escenario();
        const [uno, dos] = [await producto(e), await producto(e)];
        c.armarBarrera(2);
        const resultados = await Promise.all([uno, dos].map((id) => firme(() => controlar(e, id))));
        c.soltarBarrera();

        expect(resultados.map((r) => r.ok)).toEqual([true, true]);
        expect(await depositos(e.empresa)).toEqual(unoEnCadaSucursal(e));
        expect(await c.auditoria(e.empresa, "DEPOSITO_CREADO")).toHaveLength(2);
      }
    });

    it("a la vez que alguien carga a mano el depósito de venta: queda uno solo de venta", async () => {
      for (let ronda = 0; ronda < RONDAS; ronda++) {
        const e = await c.escenario();
        const id = await producto(e);
        const nombre = nombreDeDeposito("Barra");
        c.armarBarrera(2);
        const [control, manual] = await Promise.all([
          firme(() => controlar(e, id)),
          firme(() =>
            c.casos.crearDeposito(e.administrador, {
              id: nuevoId(),
              sucursalId: e.sucursal,
              nombre,
              uso: "NORMAL",
              deVenta: true,
            }),
          ),
        ]);
        c.soltarBarrera();

        expect(control.ok).toBe(true);
        const deLaSucursal = (await depositos(e.empresa)).filter(
          (d) => d.sucursal_id === e.sucursal,
        );
        expect(deLaSucursal.filter((d) => d.de_venta)).toHaveLength(1);
        expect(deLaSucursal).toHaveLength(1);
        expect(deLaSucursal[0]?.nombre).toBe(manual.ok ? nombre : "De venta");
        // La carga a mano que pierde recibe el error de negocio, nunca el de la base.
        if (!manual.ok) expect(manual.error).toBe("YA_HAY_DEPOSITO_DE_VENTA");
      }
    });
  });

  describe("al crear una sucursal", () => {
    it("nace con su «De venta»; repetir el alta, incluso a la vez, no suma otro", async () => {
      for (let ronda = 0; ronda < RONDAS; ronda++) {
        const e = await c.escenario();
        const nombre = nombreDeDeposito("Anexo");
        const alta = () => firme(() => sucursales().crearSucursal(e.gerente, { nombre }));
        c.armarBarrera(2);
        const resultados = await Promise.all([alta(), alta()]);
        c.soltarBarrera();
        const ids = resultados.map((r) => valorDe(r).sucursalId);
        valorDe(await alta());

        expect(ids[0]).toBe(ids[1]);
        expect(await depositos(e.empresa)).toEqual([automatico(ids[0] as string)]);
      }
    });

    it("dos sucursales creadas a la vez: cada una con su «De venta», sin error", async () => {
      for (let ronda = 0; ronda < RONDAS; ronda++) {
        const e = await c.escenario();
        const [uno, dos] = [nombreDeDeposito("Este"), nombreDeDeposito("Oeste")];
        c.armarBarrera(2);
        const resultados = await Promise.all(
          [uno, dos].map((nombre) =>
            firme(() => sucursales().crearSucursal(e.gerente, { nombre })),
          ),
        );
        c.soltarBarrera();
        const ids = resultados.map((r) => valorDe(r).sucursalId);

        expect(await depositos(e.empresa)).toEqual(porSucursal(ids.map((id) => automatico(id))));
      }
    });

    it("con el módulo de stock apagado no nace ningún depósito", async () => {
      const e = await c.escenario();
      c.apagarModulo("stock");
      try {
        valorDe(await sucursales().crearSucursal(e.gerente, { nombre: nombreDeDeposito("Sur") }));
      } finally {
        c.encenderModulos();
      }
      expect(await depositos(e.empresa)).toEqual([]);
    });
  });
});
