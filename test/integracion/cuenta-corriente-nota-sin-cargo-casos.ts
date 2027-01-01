import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { armarConexiones, type Conexiones } from "../../src/composicion/conexiones";
import { crearManejadorDeCargarFacturaACuenta } from "../../src/composicion/facturas-a-cuenta";
import { crearManejadorDeAplicarNotaDeCredito } from "../../src/composicion/notas-de-credito-a-cuenta";
import { puntoDeVentaId, type ComprobanteId } from "../../src/modulos/fiscal/publico";
import { cantidadDesdeTexto } from "../../src/primitivas/cantidad/cantidad";
import { importeDesdeTexto } from "../../src/primitivas/dinero/importe";
import { ARS } from "../../src/primitivas/dinero/moneda";
import { precioUnitarioDesdeTexto } from "../../src/primitivas/dinero/precio-unitario";
import { sucursalId } from "../../src/primitivas/identificadores/marca";
import { fechaCivilDesdeTexto } from "../../src/primitivas/tiempo/fecha-civil";
import { EmisionFalsa } from "../utilidades/emision-falsa";
import { consumidorFinal, renglon } from "../utilidades/facturacion";
import { crearBaseAparte } from "./entorno";
import {
  RelojDePrueba,
  casosDeFacturacion,
  crearEntornoDeFacturacion,
  crearEscenarioDeCasos,
  facturaManual,
  notaManual,
} from "./facturacion-casos-apoyo";
import { asignarPlan, crearPlanPublicado } from "./marcas-apoyo";
import { ahoraDeLaCorrida } from "./reloj-de-la-corrida";

/**
 * Nota de crédito sobre una factura a cuenta corriente (hecha a mano o de estadía) que TODAVÍA no dejó su cargo en la cuenta, porque el cliente no la tiene habilitada o la carga no corrió. Con la composición real
 * (los dos manejadores) y la base real; ARCA siempre falsa. Previene: que el cliente quede con saldo a favor o debiendo por una factura acreditada cuando la cuenta se habilita y la carga corre después, que la nota
 * se aplique dos veces o que toque la cuenta de otra empresa. La de estadía se emite por la puerta de origen `RESERVA` sin una estadía real detrás: no cubre el descuento de señas al cargar. NO corre sin Postgres 18.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const MODULOS = ["cuenta_corriente", "facturacion", "clientes"];
const PERILLAS = {
  cargar_facturas_a_cuenta: { tipo: "INTERRUPTOR", encendida: true },
  corte_de_cargo_de_facturas: { tipo: "LIMITE", limite: 20261101 },
} as const;

const fecha = (texto: string) => {
  const r = fechaCivilDesdeTexto(texto);
  if (!r.ok) throw new Error(r.error);
  return r.valor;
};

export function casosDeNotaSinCargo(): void {
  describe.skipIf(base === null)(
    "cuenta corriente: nota de crédito sobre una factura que todavía no se cargó",
    () => {
      let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
      let dueno: pg.Client;
      let entorno: ReturnType<typeof crearEntornoDeFacturacion>;
      let conexiones: Conexiones;

      beforeAll(async () => {
        if (base === null) return;
        propia = await crearBaseAparte(base);
        entorno = crearEntornoDeFacturacion(propia.base, 8);
        dueno = new pg.Client({ connectionString: propia.base.dueno });
        await dueno.connect();
        const fuente = {
          PEDERNAL_CLAVE_CONTEXTO: `${propia.base.clave.kid}:${propia.base.clave.secreto.toString("hex")}`,
          PEDERNAL_DB_APP: propia.base.app,
          PEDERNAL_DB_TRABAJOS: propia.base.trabajos,
        };
        conexiones = armarConexiones({ fuente: () => fuente, registrar: () => undefined });
      });
      afterAll(async () => {
        if (base === null) return;
        await dueno.end();
        await entorno.cerrar();
        await propia.destruir();
      });

      const filas = async (texto: string, p: unknown[] = []) =>
        (await dueno.query<Record<string, unknown>>(texto, p)).rows;

      type Origen = "MANUAL" | "ESTADIA";

      /** Una empresa con la carga de facturas encendida, un cliente SIN cuenta habilitada y una factura de 121,00 autorizada a su cuenta corriente. */
      async function preparar(origen: Origen, perillas: Record<string, unknown> = PERILLAS) {
        const e = await crearEscenarioDeCasos(dueno, propia.base);
        const reloj = new RelojDePrueba(ahoraDeLaCorrida());
        const casos = casosDeFacturacion(
          entorno,
          { HOMOLOGACION: new EmisionFalsa(), PRODUCCION: new EmisionFalsa() },
          reloj,
        );
        const [empresa] = await filas("select tenant_id from empresa where id = $1", [e.empresa]);
        const asignar = async (valores: Record<string, unknown>, desdeSegundos: number) => {
          const { version } = await crearPlanPublicado(dueno, {
            modulos: MODULOS,
            perillas: valores,
          });
          await asignarPlan(dueno, empresa?.["tenant_id"] as string, version, { desdeSegundos });
        };
        await asignar(perillas, -30);
        const encender = () => asignar(PERILLAS, -1);
        for (const modulo of MODULOS) {
          await dueno.query(
            "insert into modulo_de_empresa (empresa_id, modulo) values ($1, $2) on conflict do nothing",
            [e.empresa, modulo],
          );
        }
        const persona = e.como(reloj.ahora()).personaId as string;
        const [parte] = await filas(
          `insert into parte (id, empresa_id, idempotencia_alta, naturaleza, nombre, creado_por)
         values (gen_random_uuid(), $1, gen_random_uuid(), 'JURIDICA', 'Agencia', $2) returning id`,
          [e.empresa, persona],
        );
        const cliente = parte?.["id"] as string;
        await dueno.query(
          "insert into parte_rol (empresa_id, parte_id, rol, activo) values ($1, $2, 'CUSTOMER', true)",
          [e.empresa, cliente],
        );

        const autorizar = async (id: ComprobanteId) => {
          const r = await casos.validarComprobante(e.sistema(reloj.ahora()), { comprobanteId: id });
          expect(r.ok).toBe(true);
        };
        const emitida =
          origen === "MANUAL"
            ? await casos.emitirComprobanteManual(
                e.como(reloj.ahora()),
                facturaManual(e, {
                  receptorParteId: cliente,
                  condicionDeVenta: ["CUENTA_CORRIENTE"],
                }),
              )
            : await casos.emitirFacturaDeOrigen(e.como(reloj.ahora()), {
                origen: { tipo: "RESERVA", id: randomUUID() },
                comprobanteId: randomUUID(),
                puntoDeVentaId: puntoDeVentaId(e.pv),
                sucursalEsperadaId: sucursalId(e.sucursal),
                receptor: consumidorFinal,
                receptorParteId: cliente,
                condicionDeVenta: ["CUENTA_CORRIENTE"],
                totalEsperado: importeDesdeTexto(ARS, "121.00"),
                renglones: [
                  {
                    descripcion: "Alojamiento",
                    cantidad: cantidadDesdeTexto("1"),
                    unidad: null,
                    codigo: null,
                    precioUnitario: precioUnitarioDesdeTexto("121.00"),
                    alicuota: "21",
                  },
                ],
                servicio: {
                  desde: fecha("2026-12-01"),
                  hasta: fecha("2026-12-04"),
                  vencimientoDePago: fecha("2099-12-31"),
                },
              });
        if (!emitida.ok) throw new Error(JSON.stringify(emitida.error));
        const factura = emitida.valor.comprobanteId;
        await autorizar(factura);

        const habilitar = async () => {
          await dueno.query("begin");
          await dueno.query("set local session_replication_role = replica");
          await dueno.query(
            `insert into cuenta_del_cliente (empresa_id, parte_id, plazo_dias, limite, clave_idempotencia, huella, habilitada_por)
           values ($1, $2, 30, '1000000.00', gen_random_uuid(), repeat('a', 64), $3)`,
            [e.empresa, cliente, persona],
          );
          await dueno.query("commit");
        };
        const trabajo = (comprobanteId: string) =>
          ({ empresaId: e.empresa, datos: { comprobanteId } }) as never;
        const cargar = () =>
          crearManejadorDeCargarFacturaACuenta(conexiones)(trabajo(factura), reloj.ahora());
        const aplicarNota = (nota: string) =>
          crearManejadorDeAplicarNotaDeCredito(conexiones)(trabajo(nota), reloj.ahora());
        const nota = async (importe: "121.00" | "21.00") => {
          const r = await casos.emitirNotaDeCredito(
            e.como(reloj.ahora()),
            notaManual(factura, { renglones: [renglon(importe, "1", "21")] }),
          );
          if (!r.ok) throw new Error(JSON.stringify(r.error));
          await autorizar(r.valor.comprobanteId);
          return r.valor.comprobanteId;
        };
        /** Todo lo que la cuenta del cliente tiene escrito: el saldo, cada asiento (clase, importe e imputado) y las marcas. */
        const cuenta = async () => {
          const asientos = await filas(
            `select a.clase, a.importe::text as importe, coalesce(s.importe_imputado, 0)::text as imputado
             from asiento_de_saldo a left join saldo_de_asiento s on s.asiento_id = a.id
            where a.empresa_id = $1 and a.parte_id = $2 order by a.clase, a.importe`,
            [e.empresa, cliente],
          );
          const [saldo] = await filas(
            "select coalesce(sum(importe), 0)::numeric(20,2)::text as saldo from asiento_de_saldo where empresa_id = $1 and parte_id = $2",
            [e.empresa, cliente],
          );
          const marcas = await filas(
            `select resultado, motivo_sin_efecto as motivo, asignado::text as asignado, imputado::text as imputado, excedente::text as excedente
             from nota_de_credito_aplicada_a_cuenta where empresa_id = $1 order by creado_en`,
            [e.empresa],
          );
          const cargas = await filas(
            "select count(*)::int as n from factura_cargada_a_cuenta where empresa_id = $1",
            [e.empresa],
          );
          return { saldo: saldo?.["saldo"] as string, asientos, marcas, cargas: cargas[0]?.["n"] };
        };
        return { e, cliente, factura, encender, habilitar, cargar, aplicarNota, nota, cuenta };
      }

      const VACIA = { saldo: "0.00", asientos: [], marcas: [], cargas: 0 };
      const ESPERANDO = { tipo: "ERROR", error: "FACTURA_TODAVIA_NO_CARGADA", definitivo: false };
      const SIN_CUENTA = {
        tipo: "ERROR",
        error: "CLIENTE_SIN_CUENTA_HABILITADA",
        definitivo: false,
      };

      describe.each(["MANUAL", "ESTADIA"] as const)("factura %s", (origen) => {
        it.each([
          ["total", "121.00", "0.00"],
          ["parcial", "21.00", "100.00"],
        ] as const)(
          "nota %s sin cargo: no escribe nada; al habilitar la cuenta y cargar, la deuda es solo lo no acreditado y no hay saldo a favor",
          async (_caso, importe, saldo) => {
            const p = await preparar(origen);
            expect(await p.cargar()).toEqual(SIN_CUENTA);
            const n = await p.nota(importe);
            expect(await p.aplicarNota(n)).toEqual(ESPERANDO);
            expect(await p.cuenta()).toEqual(VACIA);

            await p.habilitar();
            // Con la cuenta habilitada pero sin el cargo todavía, la nota sigue esperando.
            expect(await p.aplicarNota(n)).toEqual(ESPERANDO);
            expect(await p.cuenta()).toEqual(VACIA);
            expect(await p.cargar()).toEqual({ tipo: "HECHO", nota: "CARGADA" });
            // La nota ya entró junto con la carga.
            expect(await p.aplicarNota(n)).toEqual({ tipo: "HECHO", nota: "YA_APLICADA" });

            const esperada = {
              saldo,
              asientos: [
                { clase: "CARGO_DE_FACTURA_A_CUENTA", importe: "121.00", imputado: importe },
                { clase: "NOTA_DE_CREDITO_DE_VENTA", importe: `-${importe}`, imputado: importe },
              ],
              marcas: [
                {
                  resultado: "APLICADA",
                  motivo: null,
                  asignado: importe,
                  imputado: importe,
                  excedente: "0.00",
                },
              ],
              cargas: 1,
            };
            expect(await p.cuenta()).toEqual(esperada);

            // Repetir la nota y la carga, sueltas y a la vez, no cambia nada.
            expect(await p.aplicarNota(n)).toEqual({ tipo: "HECHO", nota: "YA_APLICADA" });
            expect(await p.cargar()).toEqual({ tipo: "HECHO", nota: "YA_CARGADA" });
            const otraVez = await Promise.all([p.aplicarNota(n), p.aplicarNota(n), p.cargar()]);
            expect(otraVez.map((r) => r.tipo)).toEqual(["HECHO", "HECHO", "HECHO"]);
            expect(await p.cuenta()).toEqual(esperada);
          },
        );
      });

      it.each([
        ["total", "121.00", "0.00"],
        ["parcial", "21.00", "100.00"],
      ] as const)(
        "nota %s procesada con la carga apagada: no se marca; al encenderla, la carga y la nota entran juntas, una sola vez",
        async (_caso, importe, saldo) => {
          const p = await preparar("MANUAL", {});
          await p.habilitar();
          const n = await p.nota(importe);
          expect(await p.aplicarNota(n)).toEqual({ tipo: "HECHO", nota: "SIN_CARGO_TODAVIA" });
          expect(await p.cuenta()).toEqual(VACIA);
          await p.encender();
          const dos = await Promise.all([p.cargar(), p.cargar()]);
          expect(dos.map((r) => r.tipo)).toEqual(["HECHO", "HECHO"]);
          await p.aplicarNota(n);
          const final = await p.cuenta();
          expect(final.saldo).toBe(saldo);
          expect(final.cargas).toBe(1);
          expect(final.marcas).toHaveLength(1);
        },
      );

      it("CONCURRENCIA: la carga y la nota total a la vez terminan con un cargo, una nota y saldo cero; otra empresa queda intacta", async () => {
        const ajena = await preparar("MANUAL");
        await ajena.habilitar();
        expect(await ajena.cargar()).toEqual({ tipo: "HECHO", nota: "CARGADA" });
        const antes = await ajena.cuenta();
        expect(antes.saldo).toBe("121.00");

        for (let ronda = 0; ronda < 8; ronda += 1) {
          const p = await preparar("MANUAL");
          await p.habilitar();
          const n = await p.nota("121.00");
          const [carga, primera] = await Promise.all([p.cargar(), p.aplicarNota(n)]);
          expect(carga).toEqual({ tipo: "HECHO", nota: "CARGADA" });
          // La nota o se aplicó o quedó esperando: nunca «sin efecto».
          if (primera.tipo === "ERROR") expect(primera).toEqual(ESPERANDO);
          else expect(["APLICADA", "YA_APLICADA"]).toContain(primera.nota);
          expect((await p.aplicarNota(n)).tipo).toBe("HECHO");
          const final = await p.cuenta();
          expect(final.saldo).toBe("0.00");
          expect(final.asientos).toHaveLength(2);
          expect(final.marcas).toHaveLength(1);
        }
        expect(await ajena.cuenta()).toEqual(antes);
      });
    },
  );
}
