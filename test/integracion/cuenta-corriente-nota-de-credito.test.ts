import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  crearAuditoriaDePostgres,
  type AuditoriaDb,
} from "../../src/adaptadores/postgres/auditoria";
import { crearTransacciones } from "../../src/adaptadores/postgres/transacciones";
import { armarTxDeSaldos } from "../../src/composicion/libro-de-saldos";
import {
  aplicarNotaDeCreditoEnTx,
  crearRepositoriosDeCuentaCorriente,
  repetirSiLaNotaYaSeAplico,
  type TxDeNotaDeCredito,
} from "../../src/modulos/cuenta_corriente/publico";
import {
  CLASE_DEL_CARGO_DE_VENTA,
  CLASE_DE_LA_COBRANZA_DE_VENTA,
  ORIGEN_DEL_CARGO_DE_VENTA,
  ORIGEN_DE_LA_COBRANZA_DE_VENTA,
  claveDeLaCobranzaDeVenta,
  claveDeLaImputacionDeLaCobranza,
  claveDelCargoDeVenta,
} from "../../src/modulos/cuenta_corriente/dominio/cargo-de-venta";
import {
  conSigno,
  imputarEnTx,
  registrarAsientoEnTx,
} from "../../src/modulos/saldos_de_partes/publico";
import { importeCero, importeDesdeTexto, restar } from "../../src/primitivas/dinero/importe";
import { ARS } from "../../src/primitivas/dinero/moneda";
import { empresaId, personaId } from "../../src/primitivas/identificadores/marca";
import { ok } from "../../src/primitivas/resultado/resultado";
import { crearBaseAparte, comoEmpresa } from "./entorno";
import {
  asegurarSerie,
  cerrarSerie,
  crearComprobante,
  crearEscenario,
  datosDeComprobante,
  entrarEnValidacion,
  insertarComprobante,
  marcarAutorizado,
  reservarSerie,
  serieDe,
  viaDueno,
} from "./facturacion-apoyo";
import { acepta, conAppDe } from "./fiscal-apoyo";
import {
  abrirSesion,
  cobrar as cobrarEnCaja,
  crearEscenario as crearEscenarioDeCaja,
  type Escenario as EscenarioDeCaja,
  type SesionAbierta,
} from "./caja-apoyo";
import { crearMembresiaDeBase } from "./fixtures-identidad";
import { ahoraDeLaCorrida } from "./reloj-de-la-corrida";
import { cuitUnico, sufijoUnico } from "./unicos";

/**
 * C1 (DEC-CCL-020; dueño, 17/12/2026): una nota de crédito de venta AUTORIZADA baja lo que el cliente debe de ese ticket por su importe y lo que sobra queda como saldo a favor registrado. Con una base real y el rol
 * limitado de la aplicación: el núcleo `aplicarNotaDeCreditoEnTx` (lo que lee de fiscal, ventas y caja entra como dato: lo prueban los casos de composición). Cubre: nota menor, igual y mayor que la deuda (el excedente exacto,
 * nunca deuda negativa implícita), ticket ya cobrado, el tope por lo que el ticket cargó a cuenta (ticket mixto), la nota que ya respaldó una devolución, sin ticket y sin cargo (sin efecto, sin error), la idempotencia (misma
 * nota dos veces y a la vez), el aislamiento por empresa, el actor y la atomicidad (si falla la marca, no queda ningún asiento). NO corre sin Postgres 18 (`uuidv7()`).
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });

const ars = (t: string) => importeDesdeTexto(ARS, t);

describe.skipIf(base === null)(
  "cuenta corriente: la nota de crédito baja la deuda del ticket",
  () => {
    let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
    let dueno: pg.Client;
    let fallaLaMarca = false;
    let transacciones: ReturnType<typeof crearTransacciones<TxDeNotaDeCredito>>;

    type Mundo = {
      empresa: string;
      sucursal: string;
      persona: string;
      e: Awaited<ReturnType<typeof crearEscenario>>;
    };

    beforeAll(async () => {
      if (base === null) return;
      propia = await crearBaseAparte(base);
      dueno = new pg.Client({ connectionString: propia.base.dueno });
      await dueno.connect();
      transacciones = crearTransacciones<TxDeNotaDeCredito>({
        urls: { OPERATIVO: propia.base.app },
        armar: (db) => {
          const repos = crearRepositoriosDeCuentaCorriente(db);
          return {
            ...armarTxDeSaldos(db),
            auditoria: crearAuditoriaDePostgres(db.withTables<AuditoriaDb>()),
            cuentasDeClientes: repos.cuentasDeClientes,
            notasAplicadas: {
              ...repos.notasAplicadas,
              insertar: (nueva) => {
                if (fallaLaMarca) throw new Error("falla inyectada al guardar la marca");
                return repos.notasAplicadas.insertar(nueva);
              },
            },
          };
        },
        maximoDeConexiones: 8,
        clave: propia.base.clave,
      });
    });
    afterAll(async () => {
      await dueno.end();
      await propia.destruir();
    });

    /** La caja real de cada empresa de la prueba: el libro exige que el asiento de una cobranza de venta cite un cobro que exista en Caja (0187). */
    const cajas = new Map<string, { esc: EscenarioDeCaja; sesion: SesionAbierta }>();
    const cajaDe = async (m: Mundo) => {
      const hecha = cajas.get(m.empresa);
      if (hecha !== undefined) return hecha;
      const esc = await crearEscenarioDeCaja(dueno, m.e);
      const sesion = await conAppDe(propia.base, m.e, async (s) => {
        const abierta = await abrirSesion(s, esc);
        acepta(await s.confirmar());
        return abierta;
      });
      const nueva = { esc, sesion };
      cajas.set(m.empresa, nueva);
      return nueva;
    };
    /** El cobro real (movimiento de caja y fila de cobro) que respalda la cobranza `cobranzaId`, en efectivo. */
    const cobroDeCaja = async (m: Mundo, cobranzaId: string, importe: string): Promise<void> => {
      const { esc, sesion } = await cajaDe(m);
      await conAppDe(propia.base, m.e, async (s) => {
        await cobrarEnCaja(s, esc, sesion.sesion, {
          medio: "EFECTIVO",
          importe,
          origen: { id: cobranzaId, orden: 1 },
        });
        acepta(await s.confirmar());
      });
    };

    const mundo = async (): Promise<Mundo> => {
      const e = await crearEscenario(dueno);
      await crearMembresiaDeBase(dueno, e.empresa, e.persona, "GERENTE");
      return { empresa: e.empresa, sucursal: e.sucursal, persona: e.persona, e };
    };
    const ctx = (m: Mundo) => ({
      ...comoEmpresa(empresaId(m.empresa), personaId(m.persona)),
      ahora: ahoraDeLaCorrida(),
    });
    const cliente = async (m: Mundo): Promise<string> => {
      const { rows } = await dueno.query<{ id: string }>(
        `insert into parte (empresa_id, idempotencia_alta, naturaleza, nombre, documento_tipo, documento_numero, creado_por)
       values ($1, gen_random_uuid(), 'JURIDICA', $2, 'CUIT', $3, $4) returning id`,
        [m.empresa, `Cliente ${sufijoUnico()}`, cuitUnico(), m.persona],
      );
      const id = rows[0]?.id as string;
      await dueno.query(
        "insert into parte_rol (empresa_id, parte_id, rol) values ($1, $2, 'CUSTOMER')",
        [m.empresa, id],
      );
      return id;
    };
    /** Un cargo de `total` a la cuenta del cliente por un ticket nuevo; con `cobrado`, ya cobrado en parte (la cobranza imputada al cargo). */
    const cargo = async (m: Mundo, parte: string, total: string, cobrado?: string) => {
      const ticketId = randomUUID();
      const cobranzaId = randomUUID();
      if (cobrado !== undefined) await cobroDeCaja(m, cobranzaId, cobrado);
      const r = await transacciones.ejecutar({ contexto: ctx(m) }, async (tx) => {
        const asiento = await registrarAsientoEnTx(tx, ctx(m), {
          parteId: parte,
          sentido: "A_COBRAR",
          clase: CLASE_DEL_CARGO_DE_VENTA,
          importe: ars(total),
          origen: { tipo: ORIGEN_DEL_CARGO_DE_VENTA, id: ticketId, orden: 1 },
          venceEl: null,
          clave: claveDelCargoDeVenta(ticketId),
          hechoEn: ahoraDeLaCorrida(),
          distribucion: [{ centroDeCosto: m.sucursal, importe: ars(total) }],
        });
        if (!asiento.ok) return asiento;
        if (cobrado !== undefined) {
          // Un cobro (parcial o total) del ticket: el asiento COBRANZA imputado al cargo, como lo hace `cobrarVentaEnTx` pero por el importe que se pida.
          const importeCobrado = ars(cobrado);
          const cobranza = await registrarAsientoEnTx(tx, ctx(m), {
            parteId: parte,
            sentido: "A_COBRAR",
            clase: CLASE_DE_LA_COBRANZA_DE_VENTA,
            importe: restar(importeCero(ARS), importeCobrado),
            origen: { tipo: ORIGEN_DE_LA_COBRANZA_DE_VENTA, id: cobranzaId, orden: 1 },
            venceEl: null,
            clave: claveDeLaCobranzaDeVenta(cobranzaId),
            hechoEn: ahoraDeLaCorrida(),
            distribucion: conSigno([{ centroDeCosto: m.sucursal, importe: importeCobrado }], "-"),
          });
          if (!cobranza.ok) return cobranza;
          const imputacion = await imputarEnTx(tx, ctx(m), {
            saldanteId: cobranza.valor.asientoId,
            repartos: [{ saldadoId: asiento.valor.asientoId, importe: importeCobrado }],
            clave: claveDeLaImputacionDeLaCobranza(cobranzaId),
          });
          if (!imputacion.ok) return imputacion;
        }
        return ok(asiento.valor);
      });
      if (!r.ok) throw new Error(`no se pudo cargar: ${JSON.stringify(r.error)}`);
      return ticketId;
    };
    /** Cuántas facturas autorizó ya cada empresa: la serie entrega el número siguiente. */
    const facturasDe = new Map<string, number>();
    /** Una factura B AUTORIZADA (la serie, el número y el CAE reales): la nota de crédito la tiene que citar. */
    const facturaAutorizada = async (m: Mundo): Promise<string> => {
      const ej = viaDueno(dueno);
      const datos = datosDeComprobante(m.e);
      const id = datos["id"] as string;
      const numero = (facturasDe.get(m.empresa) ?? 0) + 1;
      facturasDe.set(m.empresa, numero);
      const serie = serieDe(m.e, datos["tipo_comprobante"] as string);
      await dueno.query("begin");
      acepta(await insertarComprobante(ej, datos));
      acepta(await asegurarSerie(ej, serie));
      acepta(await reservarSerie(ej, serie, id));
      acepta(await entrarEnValidacion(ej, id, String(numero)));
      acepta(await marcarAutorizado(ej, id));
      acepta(await cerrarSerie(ej, serie, true));
      await dueno.query("commit");
      return id;
    };
    const nota = async (m: Mundo): Promise<string> =>
      crearComprobante(dueno, m.e, {
        clase: "NOTA_CREDITO",
        tipo_comprobante: "NOTA_CREDITO_B",
        comprobante_asociado_id: await facturaAutorizada(m),
        motivo: "devolución",
      });
    const aplicar = (
      m: Mundo,
      comprobanteId: string,
      ticketId: string | null,
      importe: string,
      acreditadoFirme = importe,
      devueltoConRespaldo = "0.00",
    ) =>
      // Como el trabajo real: toda la transacción envuelta en el reintento de «otro ya aplicó esta nota».
      repetirSiLaNotaYaSeAplico(() =>
        transacciones.ejecutar({ contexto: ctx(m) }, (tx) =>
          aplicarNotaDeCreditoEnTx(tx, ctx(m), {
            comprobanteId,
            ticketId,
            nota: ars(importe),
            acreditadoFirme: ars(acreditadoFirme),
            devueltoConRespaldo: ars(devueltoConRespaldo),
          }),
        ),
      );
    const saldo = async (m: Mundo, parte: string): Promise<string> =>
      (
        await dueno.query<{ s: string }>(
          "select coalesce(sum(saldo), 0)::text as s from saldo_de_parte where empresa_id = $1 and parte_id = $2 and sentido = 'A_COBRAR'",
          [m.empresa, parte],
        )
      ).rows[0]?.s as string;
    const marcas = (m: Mundo) =>
      dueno.query(
        "select resultado, motivo_sin_efecto, asignado::text, imputado::text, excedente::text from nota_de_credito_aplicada_a_cuenta where empresa_id = $1",
        [m.empresa],
      );
    const asientos = async (m: Mundo, clase: string) =>
      Number(
        (
          await dueno.query<{ n: string }>(
            "select count(*) as n from asiento_de_saldo where empresa_id = $1 and clase = $2",
            [m.empresa, clase],
          )
        ).rows[0]?.n,
      );

    it("una nota MENOR que la deuda la baja por su importe, con asiento, marca y auditoría; sin saldo a favor", async () => {
      const m = await mundo();
      const parte = await cliente(m);
      const ticket = await cargo(m, parte, "1000.00");
      const comprobante = await nota(m);
      const r = await aplicar(m, comprobante, ticket, "300.00");
      expect(r).toEqual({
        ok: true,
        valor: { resultado: "APLICADA", asignado: ars("300.00"), yaExistia: false },
      });
      expect(await saldo(m, parte)).toBe("700.00");
      expect((await marcas(m)).rows).toEqual([
        {
          resultado: "APLICADA",
          motivo_sin_efecto: null,
          asignado: "300.00",
          imputado: "300.00",
          excedente: "0.00",
        },
      ]);
      expect(await asientos(m, "NOTA_DE_CREDITO_DE_VENTA")).toBe(1);
      expect(await asientos(m, "CREDITO_A_FAVOR")).toBe(0);
      const auditorias = await dueno.query(
        "select 1 from auditoria_empresa where empresa_id = $1 and accion = 'cuenta_corriente.nota_de_credito_aplicada'",
        [m.empresa],
      );
      expect(auditorias.rowCount).toBe(1);
    });

    it("una nota MAYOR que lo que falta cobrar: baja lo que falta y la diferencia queda a favor, al centavo (nunca deuda negativa implícita)", async () => {
      const m = await mundo();
      const parte = await cliente(m);
      // Cargo de 1000 con 400 ya cobrados: faltan 600. Una nota de 700 baja 600 y deja 100 a favor.
      const ticket = await cargo(m, parte, "1000.00", "400.00");
      expect(await saldo(m, parte)).toBe("600.00");
      const r = await aplicar(m, await nota(m), ticket, "700.00", "700.00");
      expect(r).toEqual({
        ok: true,
        valor: { resultado: "APLICADA", asignado: ars("700.00"), yaExistia: false },
      });
      expect((await marcas(m)).rows[0]).toMatchObject({ imputado: "600.00", excedente: "100.00" });
      // El saldo queda en −100: es el saldo a favor registrado (un asiento CREDITO_A_FAVOR), no una deuda negativa implícita.
      expect(await saldo(m, parte)).toBe("-100.00");
      expect(await asientos(m, "CREDITO_A_FAVOR")).toBe(1);
    });

    it("un ticket YA COBRADO a cuenta: toda la nota (hasta el cargo) queda como saldo a favor, sin imputar", async () => {
      const m = await mundo();
      const parte = await cliente(m);
      const ticket = await cargo(m, parte, "800.00", "800.00");
      expect(await saldo(m, parte)).toBe("0.00");
      const r = await aplicar(m, await nota(m), ticket, "250.00");
      expect(r.ok && r.valor.asignado).toEqual(ars("250.00"));
      expect(await saldo(m, parte)).toBe("-250.00");
      expect(await asientos(m, "CREDITO_A_FAVOR")).toBe(1);
      expect(await asientos(m, "NOTA_DE_CREDITO_DE_VENTA")).toBe(0);
      expect((await marcas(m)).rows[0]).toMatchObject({ imputado: "0.00", excedente: "250.00" });
    });

    it("TICKET MIXTO (500 a cuenta + 500 en efectivo): una nota por 1000 asigna solo los 500 del cargo; la parte en efectivo no se toca", async () => {
      const m = await mundo();
      const parte = await cliente(m);
      const ticket = await cargo(m, parte, "500.00");
      const r = await aplicar(m, await nota(m), ticket, "1000.00", "1000.00");
      expect(r.ok && r.valor.asignado).toEqual(ars("500.00"));
      expect(await saldo(m, parte)).toBe("0.00");
    });

    it("DOBLE USO: una nota que ya respaldó una devolución no baja también la deuda", async () => {
      const m = await mundo();
      const parte = await cliente(m);
      const ticket = await cargo(m, parte, "500.00");
      const r = await aplicar(m, await nota(m), ticket, "100.00", "100.00", "100.00");
      expect(r.ok && r.valor).toMatchObject({ resultado: "SIN_EFECTO", yaExistia: false });
      expect(await saldo(m, parte)).toBe("500.00");
      expect((await marcas(m)).rows[0]).toMatchObject({
        resultado: "SIN_EFECTO",
        motivo_sin_efecto: "NADA_QUE_ASIGNAR",
      });
    });

    it("dos notas del mismo ticket no pasan juntas lo que el ticket cargó a cuenta", async () => {
      const m = await mundo();
      const parte = await cliente(m);
      const ticket = await cargo(m, parte, "500.00");
      const a = await aplicar(m, await nota(m), ticket, "400.00", "900.00");
      const b = await aplicar(m, await nota(m), ticket, "400.00", "900.00");
      expect(a.ok && a.valor.asignado).toEqual(ars("400.00"));
      expect(b.ok && b.valor.asignado).toEqual(ars("100.00"));
      expect(await saldo(m, parte)).toBe("0.00");
    });

    it("SIN TICKET o SIN CARGO a cuenta: sin efecto registrado y sin error", async () => {
      const m = await mundo();
      const sinTicket = await aplicar(m, await nota(m), null, "100.00");
      expect(sinTicket.ok && sinTicket.valor.resultado).toBe("SIN_EFECTO");
      const sinCargo = await aplicar(m, await nota(m), randomUUID(), "100.00");
      expect(sinCargo.ok && sinCargo.valor.resultado).toBe("SIN_EFECTO");
      expect(
        (await marcas(m)).rows
          .map((f: { motivo_sin_efecto: string }) => f.motivo_sin_efecto)
          .sort(),
      ).toEqual(["SIN_CARGO_A_CUENTA", "SIN_TICKET"]);
    });

    it("IDEMPOTENCIA: la misma nota dos veces: la segunda devuelve yaExistia y no escribe nada", async () => {
      const m = await mundo();
      const parte = await cliente(m);
      const ticket = await cargo(m, parte, "1000.00");
      const comprobante = await nota(m);
      await aplicar(m, comprobante, ticket, "300.00");
      const segunda = await aplicar(m, comprobante, ticket, "300.00");
      expect(segunda).toEqual({
        ok: true,
        valor: { resultado: "APLICADA", asignado: ars("300.00"), yaExistia: true },
      });
      expect(await saldo(m, parte)).toBe("700.00");
      expect((await marcas(m)).rowCount).toBe(1);
      expect(await asientos(m, "NOTA_DE_CREDITO_DE_VENTA")).toBe(1);
    });

    it("CONCURRENCIA: la misma nota aplicada a la vez desde dos lados (barrido y trabajo): se asienta una sola vez", async () => {
      const m = await mundo();
      const parte = await cliente(m);
      const ticket = await cargo(m, parte, "1000.00");
      const comprobante = await nota(m);
      const resultados = await Promise.all([
        aplicar(m, comprobante, ticket, "300.00"),
        aplicar(m, comprobante, ticket, "300.00"),
      ]);
      expect(resultados.every((r) => r.ok)).toBe(true);
      expect(await saldo(m, parte)).toBe("700.00");
      expect((await marcas(m)).rowCount).toBe(1);
      expect(await asientos(m, "NOTA_DE_CREDITO_DE_VENTA")).toBe(1);
    });

    it("AISLAMIENTO: una nota de otra empresa no toca el ticket de esta (sin cargo en la suya: sin efecto)", async () => {
      const a = await mundo();
      const b = await mundo();
      const parte = await cliente(a);
      const ticket = await cargo(a, parte, "1000.00");
      const r = await aplicar(b, await nota(b), ticket, "300.00");
      expect(r.ok && r.valor.resultado).toBe("SIN_EFECTO");
      expect(await saldo(a, parte)).toBe("1000.00");
    });

    it("falla cerrado sin persona (el libro exige un actor): no inventa uno de sistema", async () => {
      const m = await mundo();
      const parte = await cliente(m);
      const ticket = await cargo(m, parte, "1000.00");
      const sinPersona = { ...ctx(m), personaId: null };
      const comprobante = await nota(m);
      const r = await transacciones.ejecutar({ contexto: sinPersona }, (tx) =>
        aplicarNotaDeCreditoEnTx(tx, sinPersona, {
          comprobanteId: comprobante,
          ticketId: ticket,
          nota: ars("10.00"),
          acreditadoFirme: ars("10.00"),
          devueltoConRespaldo: ars("0.00"),
        }),
      );
      expect(r).toEqual({ ok: false, error: "ACTOR_REQUERIDO" });
      expect(await saldo(m, parte)).toBe("1000.00");
    });

    it("ATOMICIDAD: si falla guardar la marca, no queda ningún asiento ni imputación", async () => {
      const m = await mundo();
      const parte = await cliente(m);
      const ticket = await cargo(m, parte, "1000.00");
      const comprobante = await nota(m);
      fallaLaMarca = true;
      try {
        await expect(aplicar(m, comprobante, ticket, "300.00")).rejects.toThrow("falla inyectada");
      } finally {
        fallaLaMarca = false;
      }
      expect(await saldo(m, parte)).toBe("1000.00");
      expect(await asientos(m, "NOTA_DE_CREDITO_DE_VENTA")).toBe(0);
      expect((await marcas(m)).rowCount).toBe(0);
      // Sin la falla, la misma nota se aplica normalmente.
      expect((await aplicar(m, comprobante, ticket, "300.00")).ok).toBe(true);
      expect(await saldo(m, parte)).toBe("700.00");
    });

    it("la marca no se toca ni se borra (solo inserción)", async () => {
      const m = await mundo();
      const parte = await cliente(m);
      const ticket = await cargo(m, parte, "1000.00");
      await aplicar(m, await nota(m), ticket, "100.00");
      await expect(
        dueno.query(
          "update nota_de_credito_aplicada_a_cuenta set asignado = 1 where empresa_id = $1",
          [m.empresa],
        ),
      ).rejects.toThrow();
      await expect(
        dueno.query("delete from nota_de_credito_aplicada_a_cuenta where empresa_id = $1", [
          m.empresa,
        ]),
      ).rejects.toThrow();
    });
  },
);
