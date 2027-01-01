import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { crearCobranzaACuenta } from "../../src/composicion/cobranza-a-cuenta";
import { crearCompensacion } from "../../src/composicion/compensacion";
import { crearVerComoSeCubrioLaFactura } from "../../src/composicion/cobertura-de-la-factura";
import type { TxDeApp } from "../../src/composicion/conexiones";
import {
  aplicarNotaDeCreditoEnTx,
  cargarFacturaEnTx,
  repetirSiLaNotaYaSeAplico,
  type TxDeFacturaACuenta,
  type TxDeNotaDeCredito,
} from "../../src/modulos/cuenta_corriente/publico";
import {
  crearLecturaDeSaldado,
  crearLecturaDelHistorialDeUnCargo,
  registrarAsientoEnTx,
  type SaldosDb,
} from "../../src/modulos/saldos_de_partes/publico";
import { importeCero, importeDesdeTexto } from "../../src/primitivas/dinero/importe";
import { ARS } from "../../src/primitivas/dinero/moneda";
import { empresaId } from "../../src/primitivas/identificadores/marca";
import { fechaCivilDesdeTexto } from "../../src/primitivas/tiempo/fecha-civil";
import type { Transacciones } from "../../src/puertos/transacciones";
import { HUELLA, claveNueva } from "./caja-apoyo";
import {
  asegurarSerie,
  cerrarSerie,
  crearEscenario,
  datosDeComprobante,
  entrarEnValidacion,
  insertarComprobante,
  marcarAutorizado,
  reservarSerie,
  serieDe,
  viaDueno,
  RENGLON_DE_121,
} from "./facturacion-apoyo";
import { acepta } from "./fiscal-apoyo";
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
 * El cobro de CAJA contra el cargo de una FACTURA cargada a la cuenta (la de una estadía se carga igual, 0276), con una base real y por la composición: cobro completo, en dos pagos, un cobro sobre dos
 * facturas del mismo cliente, el doble clic, dos cajas a la vez y la nota de crédito sobre una factura cobrada en parte. Las pruebas de la cobranza a cuenta usan deudas de ticket: acá el cargo es el de
 * la factura (`fiscal.comprobante`), que es lo que mira quien necesita saber si esa factura está cobrada. También la lectura de «con qué se cubrió» del detalle del comprobante (DEC-CCL-058): cierra al
 * centavo, lo anulado sigue a la vista, sin `cuenta_corriente.ver` llega solo lo que falta, y otra empresa no la ve. NO corre sin Postgres 18. Los registra `cuenta-corriente-cobranza-a-cuenta.test.ts`: un archivo de prueba
 * más empujaba una primitiva fiscal sobre el umbral de alcance (`alcance-de-archivos-real.test.ts`).
 */
const ars = (t: string) => importeDesdeTexto(ARS, t);
const pesos = (monto: string) => ({ moneda: "ARS", monto });

export function casosDelCobroDeFactura(): void {
  const base = inject("baseDePruebas");

  describe.skipIf(base === null)(
    "cuenta corriente: el cobro de caja de una factura a cuenta",
    () => {
      let m: MundoDeVentas;
      let casos: ReturnType<typeof crearCobranzaACuenta>;

      beforeAll(async () => {
        if (base === null) return;
        m = await montarVentas(base, {
          conexiones: 16,
          cuentaCorriente: true,
          // Las lecturas de fiscal (el alcance del comprobante) y el historial del cargo, como en la transacción de la aplicación.
          facturacion: true,
          ajustarTx: (tx) => ({
            ...tx,
            historialDeCargos: crearLecturaDelHistorialDeUnCargo(tx.db.withTables<SaldosDb>()),
          }),
        });
        casos = crearCobranzaACuenta({
          transacciones: m.entorno as unknown as Transacciones<TxDeApp>,
          reglas: REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE,
        });
      });
      afterAll(async () => {
        if (base === null) return;
        await m.cerrar();
      });

      /** Una empresa con datos fiscales y punto de venta, y un cliente con cuenta corriente. */
      const mundo = async () => {
        const e: EscenarioDeVentas = await m.escenario();
        const persona = e.gerente.personaId as string;
        const fila = (
          await m.filas<{ tenant: string; cuit: string; emisor: string }>(
            "select tenant_id as tenant, cuit, (select id from emisor where empresa_id = empresa.id) as emisor from empresa where id = $1",
            [e.empresa],
          )
        )[0] as { tenant: string; cuit: string; emisor: string };
        const fiscal = await crearEscenario(m.dueno, {
          mundo: { ...fila, empresa: e.empresa, sucursal: e.sucursal, persona },
        });
        const clienteId = randomUUID();
        await m.dueno.query(
          `insert into parte (id, empresa_id, idempotencia_alta, naturaleza, nombre, documento_tipo, documento_numero, creado_por)
       values ($1, $2, gen_random_uuid(), 'JURIDICA', $3, 'CUIT', $4, $5)`,
          [clienteId, e.empresa, `Cliente ${sufijoUnico()}`, cuitUnico(), persona],
        );
        await m.dueno.query(
          "insert into parte_rol (empresa_id, parte_id, rol, activo) values ($1, $2, 'CUSTOMER', true)",
          [e.empresa, clienteId],
        );
        await m.dueno.query(
          `insert into cuenta_del_cliente (empresa_id, parte_id, plazo_dias, limite, clave_idempotencia, huella, habilitada_por)
       values ($1, $2, 30, '100000.00', $3, $4, $5)`,
          [e.empresa, clienteId, claveNueva(), HUELLA, persona],
        );
        let numero = 0;
        let numeroDeNota = 0;

        const de1000 = { total: "1000.00", neto_gravado: "826.45", iva: "173.55" };
        /** Un comprobante AUTORIZADO al cliente: por omisión, una factura B de 121,00. */
        const comprobante = async (
          n: number,
          cambios: Record<string, unknown> = {},
          media: boolean | "MIL" = false,
        ): Promise<string> => {
          const ej = viaDueno(m.dueno);
          const datos = datosDeComprobante(fiscal, {
            receptor_parte_id: clienteId,
            condicion_de_venta: ["CUENTA_CORRIENTE"],
            ...cambios,
          });
          const id = datos["id"] as string;
          const serie = serieDe(fiscal, datos["tipo_comprobante"] as string);
          await m.dueno.query("begin");
          const renglon =
            media === "MIL" || datos["total"] === "1000.00"
              ? {
                  renglones: [
                    { ...RENGLON_DE_121, precio_unitario: "1000.000000", importe: "1000.00" },
                  ],
                  desglose: [{ alicuota: "21", total: "1000.00", neto: "826.45", iva: "173.55" }],
                }
              : media
                ? {
                    renglones: [
                      { ...RENGLON_DE_121, precio_unitario: "60.500000", importe: "60.50" },
                    ],
                    desglose: [{ alicuota: "21", total: "60.50", neto: "50.00", iva: "10.50" }],
                  }
                : null;
          acepta(await insertarComprobante(ej, datos, renglon?.renglones, renglon?.desglose));
          acepta(await asegurarSerie(ej, serie));
          acepta(await reservarSerie(ej, serie, id));
          acepta(await entrarEnValidacion(ej, id, String(n)));
          acepta(await marcarAutorizado(ej, id));
          acepta(await cerrarSerie(ej, serie, true));
          await m.dueno.query("commit");
          return id;
        };

        /** Una factura de 121,00 cargada a la cuenta: el comprobante y el asiento de su cargo. */
        const facturaACuenta = async () => {
          const facturaId = await comprobante((numero += 1));
          const fecha = fechaCivilDesdeTexto("2026-12-18");
          if (!fecha.ok) throw new Error("fecha");
          const r = await (m.entorno as unknown as Transacciones<TxDeApp>).ejecutar(
            { contexto: e.gerente },
            (tx) =>
              cargarFacturaEnTx(
                tx as unknown as TxDeFacturaACuenta,
                e.gerente,
                REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE,
                {
                  comprobanteId: facturaId,
                  clienteId,
                  total: ars("121.00"),
                  sucursalId: e.sucursal,
                  fechaDeEmision: fecha.valor,
                  vencimientoDePago: null,
                },
              ),
          );
          const cargo = valorDe(r).asientoId;
          return { facturaId, cargo };
        };

        /** Una nota de crédito B de 60,50 sobre la factura, aplicada a la cuenta. */
        const notaDeMedia = async (facturaId: string) => {
          const notaId = await comprobante(
            (numeroDeNota += 1),
            {
              clase: "NOTA_CREDITO",
              tipo_comprobante: "NOTA_CREDITO_B",
              comprobante_asociado_id: facturaId,
              motivo: "devolución",
              total: "60.50",
              neto_gravado: "50.00",
              iva: "10.50",
            },
            true,
          );
          return () =>
            repetirSiLaNotaYaSeAplico(() =>
              (m.entorno as unknown as Transacciones<TxDeApp>).ejecutar(
                { contexto: e.gerente },
                (tx) =>
                  aplicarNotaDeCreditoEnTx(tx as unknown as TxDeNotaDeCredito, e.gerente, {
                    comprobanteId: notaId,
                    ticketId: null,
                    facturaId,
                    nota: ars("60.50"),
                    acreditadoFirme: importeCero(ARS),
                    devueltoEnCaja: importeCero(ARS),
                  }),
              ),
            );
        };

        /** La factura de un ticket: el comprobante y el puntero que ventas guarda. */
        const facturarElTicket = async (
          ticketId: string,
          ejemplarId: string,
          intento = 1,
        ): Promise<string> => {
          const facturaId = await comprobante((numero += 1), {
            origen_tipo: intento === 1 ? "EJEMPLAR_DE_TICKET" : "REEMISION_DE_TICKET",
            origen_id: intento === 1 ? ejemplarId : randomUUID(),
            ...de1000,
          });
          // Como la aplicación al volver a facturar: el puntero anterior deja de ser el vigente.
          await m.dueno.query(
            "update documento_de_ticket set vigente = false, no_vigente_en = now() where empresa_id = $1 and ticket_id = $2 and vigente",
            [e.empresa, ticketId],
          );
          await m.dueno.query(
            `insert into documento_de_ticket (empresa_id, id, ticket_id, ejemplar_id, intento, clave, comprobante_id, creado_por, creado_en)
     values ($1, gen_random_uuid(), $2, $3, $4, gen_random_uuid(), $5, $6, now())`,
            [e.empresa, ticketId, ejemplarId, intento, facturaId, persona],
          );
          return facturaId;
        };
        /** Un ticket de $1000 vendido a cuenta del cliente y su factura. */
        const ticketFacturado = async () => {
          const { cuenta } = await cuentaConLinea(m, e, e.gerente);
          const ejemplarId = nuevoId();
          const t = valorDe(
            await m.casos.cerrarCuenta(e.gerente, {
              cuentaId: cuenta,
              ejemplarId,
              clienteId,
              totalEsperado: pesos("1000.00"),
            }),
          );
          const facturaId = await facturarElTicket(t.ticketId, ejemplarId);
          return { ticketId: t.ticketId, ejemplarId, facturaId };
        };
        /** Una nota de crédito de la factura de un ticket, por el total o por 121,00 (solo en fiscal: no se aplica a la cuenta). */
        const notaDelTicket = (facturaId: string, total: boolean) =>
          comprobante(
            (numeroDeNota += 1),
            {
              clase: "NOTA_CREDITO",
              tipo_comprobante: "NOTA_CREDITO_B",
              comprobante_asociado_id: facturaId,
              motivo: "devolución",
              ...(total ? de1000 : {}),
            },
            total ? "MIL" : false,
          );
        /** La factura de una propina o de una corrección del ticket: no tiene puntero de venta. */
        const otraFacturaDelTicket = (origen: "PROPINA_DE_TICKET" | "CORRECCION_DE_TICKET") =>
          comprobante((numero += 1), { origen_tipo: origen, origen_id: randomUUID() });
        /** El cajero cobra el ticket entero en el mostrador. */
        const cobrarEnElMostrador = async (ticketId: string, ejemplarId: string) => {
          const caja = await m.cajaAbierta(e, { fondo: "0.00" });
          return m.casos.cobrar(e.gerente, {
            claveIdempotencia: nuevaClave(),
            ticketId,
            ejemplarId,
            cajaId: caja.cajaId,
            cobros: [
              {
                medioDePagoId: caja.medios["EFECTIVO"] as string,
                cuentaDeCobroId: null,
                importe: pesos("1000.00"),
              },
            ],
          });
        };

        /** La empresa le debe al mismo cliente (que además es proveedor) y compensa esa parte de la factura. Devuelve cómo anularlo. */
        const compensar = async (cargo: string, importe: string) => {
          await m.dueno.query(
            "insert into parte_rol (empresa_id, parte_id, rol, activo) values ($1, $2, 'PROVEEDOR', true)",
            [e.empresa, clienteId],
          );
          const nuestro = valorDe(
            await (m.entorno as unknown as Transacciones<TxDeApp>).ejecutar(
              { contexto: e.gerente },
              (tx) =>
                registrarAsientoEnTx(tx, e.gerente, {
                  parteId: clienteId,
                  sentido: "A_PAGAR",
                  clase: "CARGO_DE_FACTURA_DE_COMPRA",
                  importe: ars(importe),
                  origen: { tipo: "pruebas.cargo", id: randomUUID(), orden: 1 },
                  venceEl: null,
                  clave: randomUUID(),
                  hechoEn: e.gerente.ahora,
                  distribucion: [{ centroDeCosto: e.sucursal, importe: ars(importe) }],
                }),
            ),
          ).asientoId;
          const casosDeCompensacion = crearCompensacion({
            transacciones: m.entorno as unknown as Transacciones<TxDeApp>,
            reglas: REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE,
          });
          const clave = randomUUID();
          valorDe(
            await casosDeCompensacion.compensarCuentas(e.gerente, {
              claveDeIdempotencia: clave,
              parteId: clienteId,
              importe: pesos(importe),
              referencia: null,
              aCobrar: [{ cargoId: cargo, importe: pesos(importe) }],
              aPagar: [{ cargoId: nuestro, importe: pesos(importe) }],
            }),
          );
          return async () =>
            valorDe(
              await casosDeCompensacion.anularCompensacion(e.gerente, {
                claveDeIdempotencia: randomUUID(),
                compensacionId: clave,
                motivo: "Se cargó mal",
              }),
            );
        };

        const abrirCaja = () => m.cajaAbierta(e, { fondo: "0.00" });
        const cobrar = (
          caja: Awaited<ReturnType<typeof abrirCaja>>,
          monto: string,
          clave: string = nuevaClave(),
        ) =>
          casos.cobrarACuenta(e.gerente, {
            claveDeIdempotencia: clave,
            clienteId,
            cajaId: caja.cajaId,
            cobros: [
              {
                medioDePagoId: caja.medios["EFECTIVO"] as string,
                cuentaDeCobroId: null,
                importe: pesos(monto),
              },
            ],
          });

        /** Lo que dice la lectura pública del saldado de cada factura: es la que usaría quien necesite saber si está cobrada. */
        const saldado = async (facturaId: string) =>
          valorDe(
            await (m.entorno as unknown as Transacciones<TxDeApp>).ejecutar(
              { contexto: e.gerente },
              async (tx) => ({
                ok: true as const,
                valor: await crearLecturaDeSaldado(
                  (tx as unknown as { db: Parameters<typeof crearLecturaDeSaldado>[0] }).db,
                ).deLosCargos(empresaId(e.empresa), "fiscal.comprobante", [facturaId]),
              }),
            ),
          ).get(facturaId);
        const resumen = async (facturaId: string) => {
          const s = await saldado(facturaId);
          return s === undefined
            ? null
            : {
                pendiente: s.pendiente.unidades,
                cobrado: s.cobrado.unidades,
                notaDeCredito: s.notaDeCredito.unidades,
              };
        };
        /** Cada cobro imputado a un cargo: de qué clase es quien salda y cuánto, en orden. */
        const imputadoA = (cargo: string) =>
          m.filas<{ clase: string; importe: string }>(
            `select a.clase, i.importe::text as importe from imputacion_de_saldo i
           join asiento_de_saldo a on a.empresa_id = i.empresa_id and a.id = i.saldante_id
          where i.empresa_id = $1 and i.saldado_id = $2 order by i.registrado_en, i.numero`,
            [e.empresa, cargo],
          );
        const saldo = async () =>
          (
            await m.filas<{ s: string }>(
              "select coalesce(sum(importe), 0)::text as s from asiento_de_saldo where parte_id = $1 and sentido = 'A_COBRAR'",
              [clienteId],
            )
          )[0]?.s;
        const ingresos = () =>
          m.contar(
            "select count(*) as n from movimiento_de_dinero where empresa_id = $1 and sentido = 'ENTRADA'",
            [e.empresa],
          );

        const comoSeCubrio = (facturaId: string, contexto = e.gerente) =>
          crearVerComoSeCubrioLaFactura({
            transacciones: () => m.entorno as unknown as Transacciones<TxDeApp>,
            reglas: REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE,
          })(contexto, { comprobanteId: facturaId });
        const creditoAFavor = async () =>
          (
            await m.filas<{ id: string }>(
              "select id from asiento_de_saldo where parte_id = $1 and clase = 'CREDITO_A_FAVOR' and origen_tipo = 'caja.movimiento_de_dinero'",
              [clienteId],
            )
          )[0]?.id as string;

        return {
          e,
          comoSeCubrio,
          creditoAFavor,
          facturaACuenta,
          compensar,
          ticketFacturado,
          facturarElTicket,
          notaDelTicket,
          otraFacturaDelTicket,
          cobrarEnElMostrador,
          notaDeMedia,
          abrirCaja,
          cobrar,
          resumen,
          imputadoA,
          saldo,
          ingresos,
        };
      };

      it("cobro completo: el cobro queda imputado al cargo de la factura y la factura se lee cobrada", async () => {
        const w = await mundo();
        const f = await w.facturaACuenta();
        expect(await w.resumen(f.facturaId)).toEqual({
          pendiente: 12100n,
          cobrado: 0n,
          notaDeCredito: 0n,
        });
        const r = valorDe(await w.cobrar(await w.abrirCaja(), "121.00"));
        expect(r.imputaciones).toEqual([{ cargoId: f.cargo, importe: pesos("121.00") }]);
        expect(await w.imputadoA(f.cargo)).toEqual([{ clase: "COBRANZA", importe: "121.00" }]);
        expect(await w.resumen(f.facturaId)).toEqual({
          pendiente: 0n,
          cobrado: 12100n,
          notaDeCredito: 0n,
        });
        expect(await w.saldo()).toBe("0.00");
      });

      it("en dos pagos: queda debiendo la mitad y el segundo la cancela; repetir el segundo no cobra otra vez", async () => {
        const w = await mundo();
        const f = await w.facturaACuenta();
        const caja = await w.abrirCaja();
        valorDe(await w.cobrar(caja, "60.50"));
        expect(await w.resumen(f.facturaId)).toMatchObject({ pendiente: 6050n, cobrado: 6050n });
        const clave = nuevaClave();
        valorDe(await w.cobrar(caja, "60.50", clave));
        expect(valorDe(await w.cobrar(caja, "60.50", clave)).yaExistia).toBe(true);
        expect(await w.imputadoA(f.cargo)).toEqual([
          { clase: "COBRANZA", importe: "60.50" },
          { clase: "COBRANZA", importe: "60.50" },
        ]);
        expect(await w.resumen(f.facturaId)).toMatchObject({ pendiente: 0n, cobrado: 12100n });
        expect(await w.ingresos()).toBe(2);
        expect(await w.saldo()).toBe("0.00");
      });

      it("un cobro sobre dos facturas del mismo cliente: cancela la más antigua y deja la otra por la mitad", async () => {
        const w = await mundo();
        const primera = await w.facturaACuenta();
        const segunda = await w.facturaACuenta();
        const r = valorDe(await w.cobrar(await w.abrirCaja(), "181.50"));
        expect(r.imputaciones).toEqual([
          { cargoId: primera.cargo, importe: pesos("121.00") },
          { cargoId: segunda.cargo, importe: pesos("60.50") },
        ]);
        expect(await w.resumen(primera.facturaId)).toMatchObject({
          pendiente: 0n,
          cobrado: 12100n,
        });
        expect(await w.resumen(segunda.facturaId)).toMatchObject({
          pendiente: 6050n,
          cobrado: 6050n,
        });
        expect(await w.ingresos()).toBe(1);
        expect(await w.saldo()).toBe("60.50");
      });

      it("DOBLE CLIC: el mismo cobro dos veces a la vez deja un ingreso y una imputación", async () => {
        const w = await mundo();
        const f = await w.facturaACuenta();
        const caja = await w.abrirCaja();
        const clave = nuevaClave();
        const [a, b] = await Promise.all([
          w.cobrar(caja, "121.00", clave),
          w.cobrar(caja, "121.00", clave),
        ]);
        expect(a.ok && b.ok, JSON.stringify({ a, b })).toBe(true);
        expect([valorDe(a).yaExistia, valorDe(b).yaExistia].sort()).toEqual([false, true]);
        expect(await w.ingresos()).toBe(1);
        expect(await w.imputadoA(f.cargo)).toEqual([{ clase: "COBRANZA", importe: "121.00" }]);
      });

      it("DOS CAJAS a la vez por el total: la factura se cancela una sola vez y lo otro queda a favor", async () => {
        for (let ronda = 0; ronda < 3; ronda++) {
          const w = await mundo();
          const f = await w.facturaACuenta();
          const [una, otra] = [await w.abrirCaja(), await w.abrirCaja()];
          m.armarBarrera(2);
          const [a, b] = await Promise.all([
            w.cobrar(una, "121.00"),
            w.cobrar(otra, "121.00"),
          ]).finally(m.soltarBarrera);
          expect(a.ok && b.ok, `ronda ${ronda}: ${JSON.stringify({ a, b })}`).toBe(true);
          expect(await w.imputadoA(f.cargo)).toEqual([{ clase: "COBRANZA", importe: "121.00" }]);
          expect(await w.resumen(f.facturaId)).toMatchObject({ pendiente: 0n, cobrado: 12100n });
          expect(await w.saldo()).toBe("-121.00");
        }
      });

      it.each([
        // cobrado, queda pendiente de la factura, lo que la nota imputa, saldo del cliente
        ["40.00", 2050n, 6050n, "20.50"],
        ["100.00", 0n, 2100n, "-39.50"],
      ] as const)(
        "nota de crédito de 60,50 sobre una factura con $%s ya cobrados: el cobro no se mueve y la nota baja lo que falta",
        async (cobrado, pendiente, imputadoPorLaNota, saldoFinal) => {
          const w = await mundo();
          const f = await w.facturaACuenta();
          valorDe(await w.cobrar(await w.abrirCaja(), cobrado));
          const aplicar = await w.notaDeMedia(f.facturaId);
          const r = await aplicar();
          expect(r.ok && r.valor.resultado).toBe("APLICADA");
          expect((await w.imputadoA(f.cargo))[0]).toEqual({ clase: "COBRANZA", importe: cobrado });
          expect(await w.resumen(f.facturaId)).toEqual({
            pendiente,
            cobrado: BigInt(cobrado.replace(".", "")),
            notaDeCredito: imputadoPorLaNota,
          });
          expect(await w.saldo()).toBe(saldoFinal);
          const repetida = await aplicar();
          expect(repetida.ok && repetida.valor.yaExistia).toBe(true);
          expect(await w.saldo()).toBe(saldoFinal);
        },
      );

      /** Lo que dice la lectura, en centavos; comprueba de paso que cargado − vigentes = lo que falta. */
      const lista = async (
        w: Awaited<ReturnType<typeof mundo>>,
        facturaId: string,
      ): Promise<readonly [bigint, ...(readonly [string, bigint, boolean])[]]> => {
        const c = valorDe(await w.comoSeCubrio(facturaId));
        if (c?.detalle === null || c === null) throw new Error("sin detalle");
        const vigentes = c.detalle.movimientos
          .filter((x) => x.vigente)
          .reduce((suma, x) => suma + x.importe.unidades, 0n);
        expect(c.detalle.cargado.unidades - vigentes).toBe(c.falta.unidades);
        return [
          c.falta.unidades,
          ...c.detalle.movimientos.map((x) => [x.tipo, x.importe.unidades, x.vigente] as const),
        ];
      };

      it("CON QUÉ SE CUBRIÓ: cobro y nota de crédito con su número; la lista cierra al centavo y un cobro para dos facturas muestra en cada una su parte", async () => {
        const w = await mundo();
        const primera = await w.facturaACuenta();
        const segunda = await w.facturaACuenta();
        expect(await lista(w, primera.facturaId)).toEqual([12100n]);
        valorDe(await w.cobrar(await w.abrirCaja(), "181.50"));
        expect(await lista(w, primera.facturaId)).toEqual([0n, ["COBRANZA", 12100n, true]]);
        expect((await (await w.notaDeMedia(segunda.facturaId))()).ok).toBe(true);
        expect(await lista(w, segunda.facturaId)).toEqual([
          0n,
          ["COBRANZA", 6050n, true],
          ["NOTA_DE_CREDITO", 6050n, true],
        ]);
        const c = valorDe(await w.comoSeCubrio(segunda.facturaId));
        expect(c?.detalle?.movimientos.map((x) => [x.medios, x.nota?.numero ?? null])).toEqual([
          [["EFECTIVO"], null],
          [[], expect.stringMatching(/^\d{5}-\d{8}$/)],
        ]);
      });

      it("LO DESHECHO SE RASTREA: una cobranza anulada y un saldo a favor deshecho siguen en la lista, sin sumar, y la factura vuelve a faltar", async () => {
        const w = await mundo();
        // Un cobro sin deuda: queda entero a favor, y recién después hay factura.
        const caja = await w.abrirCaja();
        valorDe(await w.cobrar(caja, "40.00"));
        const f = await w.facturaACuenta();
        const pedido = () => ({
          claveDeIdempotencia: nuevaClave(),
          creditoId: "",
          cargoId: f.cargo,
          importe: pesos("40.00"),
        });
        const creditoId = await w.creditoAFavor();
        valorDe(await casos.aplicarSaldoAFavor(w.e.gerente, { ...pedido(), creditoId }));
        expect(await lista(w, f.facturaId)).toEqual([8100n, ["SALDO_A_FAVOR", 4000n, true]]);
        valorDe(
          await casos.deshacerAplicacionDeSaldoAFavor(w.e.gerente, { ...pedido(), creditoId }),
        );
        expect(await lista(w, f.facturaId)).toEqual([12100n, ["SALDO_A_FAVOR", 4000n, false]]);

        const cobro = valorDe(await w.cobrar(caja, "121.00"));
        valorDe(
          await casos.anularCobranzaACuenta(w.e.gerente, {
            claveDeIdempotencia: nuevaClave(),
            ingresoId: cobro.ingresoId,
            motivo: "Se cargó por error",
          }),
        );
        expect(await lista(w, f.facturaId)).toEqual([
          12100n,
          ["SALDO_A_FAVOR", 4000n, false],
          ["COBRANZA", 12100n, false],
        ]);
      });

      it("FACTURA DE UN TICKET A CUENTA: muestra lo que cubrió al ticket y cuánto falta; el operador, solo lo que falta", async () => {
        const w = await mundo();
        const f = await w.ticketFacturado();
        expect(await lista(w, f.facturaId)).toEqual([100000n]);
        valorDe(await w.cobrar(await w.abrirCaja(), "400.00"));
        expect(await lista(w, f.facturaId)).toEqual([60000n, ["COBRANZA", 40000n, true]]);
        const c = valorDe(await w.comoSeCubrio(f.facturaId));
        expect(c?.detalle?.movimientos[0]?.medios).toEqual(["EFECTIVO"]);
        const operador = valorDe(await w.comoSeCubrio(f.facturaId, w.e.operador));
        expect([operador?.falta.unidades, operador?.detalle]).toEqual([60000n, null]);
      });

      it("FACTURA ANULADA: la nota total la apaga (la deuda no queda en una factura que no vale) y al volver a facturar solo la nueva la muestra", async () => {
        const w = await mundo();
        const t = await w.ticketFacturado();
        valorDe(await w.cobrar(await w.abrirCaja(), "50.00"));
        expect(await lista(w, t.facturaId)).toEqual([95000n, ["COBRANZA", 5000n, true]]);
        await w.notaDelTicket(t.facturaId, true);
        expect(await w.comoSeCubrio(t.facturaId)).toEqual({ ok: true, valor: null });
        const nueva = await w.facturarElTicket(t.ticketId, t.ejemplarId, 2);
        expect(await lista(w, nueva)).toEqual([95000n, ["COBRANZA", 5000n, true]]);
        expect(await w.comoSeCubrio(t.facturaId)).toEqual({ ok: true, valor: null });
      });

      it("nota PARCIAL: la factura sigue vigente y muestra el bloque; las de propina y de corrección del ticket no lo muestran", async () => {
        const w = await mundo();
        const t = await w.ticketFacturado();
        await w.notaDelTicket(t.facturaId, false);
        expect(await lista(w, t.facturaId)).toEqual([100000n]);
        for (const origen of ["PROPINA_DE_TICKET", "CORRECCION_DE_TICKET"] as const) {
          expect(await w.comoSeCubrio(await w.otraFacturaDelTicket(origen))).toEqual({
            ok: true,
            valor: null,
          });
        }
      });

      it("ticket a cuenta cobrado en el mostrador: la factura queda saldada y dice con qué medio", async () => {
        const w = await mundo();
        const t = await w.ticketFacturado();
        valorDe(await w.cobrarEnElMostrador(t.ticketId, t.ejemplarId));
        expect(await lista(w, t.facturaId)).toEqual([0n, ["COBRANZA", 100000n, true]]);
        const c = valorDe(await w.comoSeCubrio(t.facturaId));
        expect(c?.detalle?.movimientos[0]?.medios).toEqual(["EFECTIVO"]);
      });

      it("COMPENSACIÓN: aparece en la lista, baja lo que falta y, anulada, sigue a la vista sin sumar", async () => {
        const w = await mundo();
        const f = await w.facturaACuenta();
        const anular = await w.compensar(f.cargo, "21.00");
        expect(await lista(w, f.facturaId)).toEqual([10000n, ["COMPENSACION", 2100n, true]]);
        await anular();
        expect(await lista(w, f.facturaId)).toEqual([12100n, ["COMPENSACION", 2100n, false]]);
      });

      it("PERMISOS Y AISLAMIENTO: el operador ve solo lo que falta (DEC-CCL-058); otra empresa no encuentra la factura", async () => {
        const w = await mundo();
        const f = await w.facturaACuenta();
        valorDe(await w.cobrar(await w.abrirCaja(), "21.00"));
        const operador = valorDe(await w.comoSeCubrio(f.facturaId, w.e.operador));
        expect([operador?.falta.unidades, operador?.detalle]).toEqual([10000n, null]);
        const otra = await mundo();
        expect(await otra.comoSeCubrio(f.facturaId)).toEqual({
          ok: false,
          error: "COMPROBANTE_NO_ENCONTRADO",
        });
      });
    },
  );
}
