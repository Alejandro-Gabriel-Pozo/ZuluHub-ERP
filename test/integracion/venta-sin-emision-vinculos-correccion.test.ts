import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { cobrosConVinculoVigente } from "../../src/modulos/venta_sin_emision/publico";
import { ok, type Resultado } from "../../src/primitivas/resultado/resultado";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { hoyDeNegocio } from "./reloj-de-la-corrida";
import { cuitUnico } from "./unicos";
import {
  anularCobroDePrueba,
  armarCasosDeVentaSinEmision,
  crearCobrosDePrueba,
  crearEntornoDeVentaSinEmision,
  crearMundoDeVentaSinEmision,
  sumarPersonaDeVentaSinEmision,
  type CobrosDePrueba,
  type MundoDeVentaSinEmision,
} from "./venta-sin-emision-casos-apoyo";

/**
 * Los vínculos cuando el comprobante se corrige, quién puede desvincular y cuándo un ticket sale de «Pendientes de facturar» (CVC-4a-1; SUPUESTO S1 (DEC-CVC-019), S2 (DEC-CVC-020) y S6 (DEC-CVC-021)), con una base real y los roles reales.
 * S1: desvincular exige el permiso de corregir y anular (gerente y administrador), con motivo. S2: corregir TRASLADA los cobros al comprobante nuevo en la misma transacción. S6: un ticket sale de «Pendientes»
 * solo si TODOS sus cobros sin anular están vinculados.
 * Previene: un ticket que reaparece en «Pendientes de facturar» a mitad de una corrección (y se factura dos veces), una corrección que pierde los cobros, un operador que suelta un cobro ya vinculado y un
 * ticket que desaparece con la mitad de su plata sin vincular.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 90_000 });

type Fila = Record<string, unknown>;
const clave = (): string => randomUUID();
const HOY = hoyDeNegocio();

describe.skipIf(base === null)(
  "venta sin emisión: vínculos al corregir, permisos y Pendientes",
  () => {
    let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
    let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
    let entorno: ReturnType<typeof crearEntornoDeVentaSinEmision>;
    let dueno: pg.Client;
    let casos: ReturnType<typeof armarCasosDeVentaSinEmision>;
    let m: MundoDeVentaSinEmision;
    let puntoId: string;
    let puntoDeLaOtraSucursal: string;
    let conceptoId: string;
    let primerosCobros: CobrosDePrueba;
    let numeroSiguiente = 9000;

    beforeAll(async () => {
      if (base === null) return;
      propia = await crearBaseAparte(base);
      entornoBase = crearEntornoDePrueba(propia.base, 4);
      entorno = crearEntornoDeVentaSinEmision(propia.base, 8);
      casos = armarCasosDeVentaSinEmision(entorno);
      dueno = new pg.Client({ connectionString: propia.base.dueno });
      await dueno.connect();
      m = await crearMundoDeVentaSinEmision(entornoBase, dueno);
      const otraSucursal = (
        await dueno.query<{ id: string }>(
          "insert into sucursal (empresa_id, nombre) values ($1, 'Norte') returning id",
          [m.empresa],
        )
      ).rows[0]?.id as string;
      puntoId = valor(
        await casos.altaDePuntoDeVentaExterno(m.ctx(), {
          clave: clave(),
          emisorId: m.emisor,
          sucursalId: m.sucursal,
          numero: 3,
          numerosIniciales: [],
        }),
      ).punto.id;
      puntoDeLaOtraSucursal = valor(
        await casos.altaDePuntoDeVentaExterno(m.ctx(), {
          clave: clave(),
          emisorId: m.emisor,
          sucursalId: otraSucursal,
          numero: 4,
          numerosIniciales: [],
        }),
      ).punto.id;
      conceptoId = valor(
        await casos.crearConceptoDeVentaCargada(m.ctx(), {
          clave: clave(),
          nombre: "Alojamiento",
          alicuotaPorDefecto: "21",
        }),
      ).concepto.id;
      primerosCobros = await crearCobrosDePrueba(propia.base, dueno, m, ["1.00"]);
    });
    afterAll(async () => {
      await dueno.end();
      await entorno.cerrar();
      await entornoBase.cerrar();
      await propia.destruir();
    });

    const filas = async <T extends Fila = Fila>(texto: string, parametros: unknown[] = []) =>
      (await dueno.query<T>(texto, parametros)).rows;
    const contar = async (texto: string, parametros: unknown[] = []) =>
      Number((await filas<{ n: string }>(texto, parametros))[0]?.n);
    function valor<T, E>(r: Resultado<T, E>): T {
      if (!r.ok) throw new Error(`se esperaba ok y fue ${JSON.stringify(r.error)}`);
      return r.valor;
    }
    const error = <T, E>(r: Resultado<T, E>): E | null => (r.ok ? null : r.error);
    const siguiente = (): number => numeroSiguiente++;
    const cobros = async (...importes: string[]): Promise<readonly string[]> =>
      (
        await crearCobrosDePrueba(propia.base, dueno, m, importes, {
          escenario: primerosCobros.escenario,
          sesion: primerosCobros.sesion,
        })
      ).cobros;
    const vigentes = (comprobanteId: string) =>
      contar(
        "select count(*) as n from vinculo_de_cobro_de_venta_cargada where comprobante_id = $1 and vigente",
        [comprobanteId],
      );
    const lineasDe1210 = () => ({
      lineas: [{ conceptoId, alicuota: "21", importe: "1000.00" }],
      total: "1210.00",
    });
    /** Un comprobante REGISTRADO de $ 1.210,00 con el cobro que se pida (por omisión, «a cuenta»). */
    const comprobante = async (cobro: unknown = { tipo: "A_CUENTA" }, puntoDeLaCarga = puntoId) =>
      valor(
        await casos.cargarComprobante(m.ctx(), {
          clave: clave(),
          puntoId: puntoDeLaCarga,
          tipo: "FACTURA_A",
          numero: siguiente(),
          fecha: HOY,
          receptorDocumento: cuitUnico(),
          ...lineasDe1210(),
          cobro,
        } as Parameters<typeof casos.cargarComprobante>[1]),
      ).comprobante;
    const corregir = (
      c: { id: string; version: number },
      cobro: unknown,
      opciones: Readonly<{ punto?: string; clave?: string }> = {},
    ) =>
      casos.corregirComprobante(m.ctx(), {
        clave: opciones.clave ?? clave(),
        comprobanteId: c.id,
        versionEsperada: c.version,
        motivo: "Error de transcripción",
        corregido: {
          puntoId: opciones.punto ?? puntoId,
          tipo: "FACTURA_A",
          numero: siguiente(),
          fecha: HOY,
          receptorDocumento: cuitUnico(),
          ...lineasDe1210(),
          cobro,
        } as Parameters<typeof casos.corregirComprobante>[1]["corregido"],
      });
    const cobrosVigentesDe = async (comprobanteId: string) =>
      (
        await filas<{ cobro_id: string; importe_cubierto: string }>(
          "select cobro_id, importe_cubierto::text from vinculo_de_cobro_de_venta_cargada where comprobante_id = $1 and vigente order by cobro_id",
          [comprobanteId],
        )
      ).map((f) => [f.cobro_id, f.importe_cubierto]);

    describe("S1: desvincular exige el permiso de corregir y anular", () => {
      it("un operador vincula pero NO desvincula; un administrador sí, con motivo; sin el permiso no se escribe nada", async () => {
        const [a] = await cobros("100.00");
        const c = await comprobante();
        const operador = await sumarPersonaDeVentaSinEmision(dueno, m, "OPERADOR");
        const administrador = await sumarPersonaDeVentaSinEmision(dueno, m, "ADMINISTRADOR");
        valor(
          await casos.vincularCobrosAlComprobante(operador(), {
            comprobanteId: c.id,
            cobros: [{ cobroId: a as string, importeCubierto: "100.00" }],
          }),
        );
        const pedido = { comprobanteId: c.id, cobroId: a as string, motivo: "No era esa factura" };
        expect(error(await casos.desvincularCobroDelComprobante(operador(), pedido))).toBe(
          "SIN_PERMISO",
        );
        expect(await vigentes(c.id)).toBe(1);
        expect(
          await contar(
            "select count(*) as n from auditoria_empresa where empresa_id = $1 and accion = 'COBRO_DESVINCULADO_DE_COMPROBANTE_DE_VENTA_CARGADO' and entidad_id = $2",
            [m.empresa, c.id],
          ),
        ).toBe(0);
        expect(
          error(
            await casos.desvincularCobroDelComprobante(administrador(), { ...pedido, motivo: "" }),
          ),
        ).toBe("MOTIVO_INVALIDO");
        const hecho = valor(await casos.desvincularCobroDelComprobante(administrador(), pedido));
        expect(hecho.yaEstaba).toBe(false);
        expect(await vigentes(c.id)).toBe(0);
      });
    });

    describe("S2: corregir traslada los cobros al comprobante nuevo", () => {
      it("conservar el cobro: los mismos cobros con los mismos importes pasan al nuevo; el anterior queda anulado y sin vínculos vigentes", async () => {
        const [a, b] = await cobros("700.00", "510.00");
        const c = await comprobante({
          tipo: "COBROS",
          cobros: [
            { cobroId: a as string, importeCubierto: "700.00" },
            { cobroId: b as string, importeCubierto: "510.00" },
          ],
        });
        const antes = await cobrosVigentesDe(c.id);
        const nuevo = valor(await corregir(c, { tipo: "CONSERVAR" })).comprobante;
        expect(nuevo.estado).toBe("REGISTRADO");
        expect(nuevo.medioDePagoId).toBeNull();
        expect(nuevo.aCuenta).toBe(false);
        expect(await vigentes(c.id)).toBe(0);
        expect(await cobrosVigentesDe(nuevo.id)).toEqual(antes);
        expect(
          await contar(
            "select count(*) as n from vinculo_de_cobro_de_venta_cargada where comprobante_id = $1 and not vigente and motivo_de_desvinculacion = 'El comprobante se anuló'",
            [c.id],
          ),
        ).toBe(2);
      });

      it("conservar el cobro sin vínculos: se queda el mismo «a cuenta» o el mismo medio de pago", async () => {
        const aCuenta = await comprobante({ tipo: "A_CUENTA" });
        const nuevoACuenta = valor(await corregir(aCuenta, { tipo: "CONSERVAR" })).comprobante;
        expect(nuevoACuenta.aCuenta).toBe(true);
        const medio = primerosCobros.escenario.medios.EFECTIVO as string;
        const conMedio = await comprobante({ tipo: "MEDIO", medioDePagoId: medio });
        const nuevoConMedio = valor(await corregir(conMedio, { tipo: "CONSERVAR" })).comprobante;
        expect(nuevoConMedio.medioDePagoId).toBe(medio);
      });

      it("la corrección que trae su propio cobro manda: los vínculos del anterior se liberan y no pasan al nuevo", async () => {
        const [a] = await cobros("1210.00");
        const c = await comprobante({
          tipo: "COBROS",
          cobros: [{ cobroId: a as string, importeCubierto: "1210.00" }],
        });
        const nuevo = valor(await corregir(c, { tipo: "A_CUENTA" })).comprobante;
        expect(await vigentes(c.id)).toBe(0);
        expect(await vigentes(nuevo.id)).toBe(0);
        expect(nuevo.aCuenta).toBe(true);
      });

      it("cargar no admite «conservar» (no hay anterior): COBRO_INVALIDO y no queda nada", async () => {
        const numero = siguiente();
        const r = await casos.cargarComprobante(m.ctx(), {
          clave: clave(),
          puntoId,
          tipo: "FACTURA_A",
          numero,
          fecha: HOY,
          receptorDocumento: cuitUnico(),
          ...lineasDe1210(),
          cobro: { tipo: "CONSERVAR" },
        } as Parameters<typeof casos.cargarComprobante>[1]);
        expect(error(r)).toBe("COBRO_INVALIDO");
        expect(
          await contar("select count(*) as n from comprobante_de_venta_cargado where numero = $1", [
            numero,
          ]),
        ).toBe(0);
      });

      it("repetir la misma corrección (doble clic) devuelve lo corregido sin trasladar de nuevo ni auditar dos veces", async () => {
        const [a] = await cobros("1210.00");
        const c = await comprobante({
          tipo: "COBROS",
          cobros: [{ cobroId: a as string, importeCubierto: "1210.00" }],
        });
        const mismaClave = clave();
        const numero = siguiente();
        const pedir = () =>
          casos.corregirComprobante(m.ctx(), {
            clave: mismaClave,
            comprobanteId: c.id,
            versionEsperada: c.version,
            motivo: "Error de transcripción",
            corregido: {
              puntoId,
              tipo: "FACTURA_A",
              numero,
              fecha: HOY,
              receptorDocumento: "20111111112",
              ...lineasDe1210(),
              cobro: { tipo: "CONSERVAR" },
            } as Parameters<typeof casos.corregirComprobante>[1]["corregido"],
          });
        const primera = valor(await pedir());
        const segunda = valor(await pedir());
        expect(primera.yaExistia).toBe(false);
        expect(segunda.yaExistia).toBe(true);
        expect(segunda.comprobante.id).toBe(primera.comprobante.id);
        expect(await vigentes(primera.comprobante.id)).toBe(1);
        expect(
          await contar(
            "select count(*) as n from comprobante_de_venta_cargado where reemplaza_a = $1",
            [c.id],
          ),
        ).toBe(1);
      });

      it("si un cobro no puede pasar (el punto nuevo es de OTRA sucursal) no se corrige nada: el anterior sigue registrado con sus cobros", async () => {
        const [a] = await cobros("1210.00");
        const c = await comprobante({
          tipo: "COBROS",
          cobros: [{ cobroId: a as string, importeCubierto: "1210.00" }],
        });
        const r = await corregir(c, { tipo: "CONSERVAR" }, { punto: puntoDeLaOtraSucursal });
        expect(error(r)).toBe("COBRO_DE_OTRA_SUCURSAL");
        const [fila] = await filas<{ estado: string }>(
          "select estado from comprobante_de_venta_cargado where id = $1",
          [c.id],
        );
        expect(fila?.estado).toBe("REGISTRADO");
        expect(await vigentes(c.id)).toBe(1);
        expect(
          await contar(
            "select count(*) as n from comprobante_de_venta_cargado where reemplaza_a = $1",
            [c.id],
          ),
        ).toBe(0);
      });

      it("dos correcciones a la vez del mismo comprobante dejan UN solo comprobante vigente, con los cobros", async () => {
        for (let ronda = 0; ronda < 3; ronda++) {
          const [a] = await cobros("1210.00");
          const c = await comprobante({
            tipo: "COBROS",
            cobros: [{ cobroId: a as string, importeCubierto: "1210.00" }],
          });
          const [x, y] = await Promise.all([
            corregir(c, { tipo: "CONSERVAR" }),
            corregir(c, { tipo: "CONSERVAR" }),
          ]);
          expect(
            [x, y].filter((r) => r.ok),
            `ronda ${String(ronda)}`,
          ).toHaveLength(1);
          expect([x, y].map(error).filter((e) => e !== null)).toHaveLength(1);
          const nuevos = await filas<{ id: string }>(
            "select id from comprobante_de_venta_cargado where reemplaza_a = $1 and estado = 'REGISTRADO'",
            [c.id],
          );
          expect(nuevos).toHaveLength(1);
          expect(await vigentes(nuevos[0]?.id as string)).toBe(1);
          expect(await vigentes(c.id)).toBe(0);
          expect(
            await contar(
              "select count(*) as n from vinculo_de_cobro_de_venta_cargada where cobro_id = $1 and vigente",
              [a],
            ),
          ).toBe(1);
        }
      });
    });

    describe("lectura para caja", () => {
      it("cobrosConVinculoVigente devuelve solo los cobros de la empresa con un vínculo vigente; desvinculado o anulado el comprobante, deja de figurar", async () => {
        const [a, b] = await cobros("10.00", "20.00");
        const c = await comprobante();
        valor(
          await casos.vincularCobrosAlComprobante(m.ctx(), {
            comprobanteId: c.id,
            cobros: [{ cobroId: a as string, importeCubierto: "10.00" }],
          }),
        );
        const leer = async (ctx = m.ctx(), empresa = m.empresa) => [
          ...valor(
            await entorno.ejecutar({ contexto: ctx }, async (tx) =>
              ok(
                await cobrosConVinculoVigente(tx, empresa, [
                  a as string,
                  b as string,
                  "no-es-un-id",
                  (a as string).toUpperCase(),
                ]),
              ),
            ),
          ),
        ];
        expect(await leer()).toEqual([a]);
        valor(
          await casos.desvincularCobroDelComprobante(m.ctx(), {
            comprobanteId: c.id,
            cobroId: a as string,
            motivo: "No era esa factura",
          }),
        );
        expect(await leer()).toEqual([]);
      });
    });

    describe("«Pendientes de facturar»", () => {
      /** Un ticket cobrado con UNA cobranza y los cobros que se pidan (lo arma el dueño de la base sin disparadores: acá importa el camino ticket → cobranza → cobros → vínculos). */
      async function ticketConLosCobros(cobroIds: readonly string[]): Promise<string> {
        const ids = {
          cuenta: randomUUID(),
          ticket: randomUUID(),
          ejemplar: randomUUID(),
          cobranza: randomUUID(),
        };
        const tablas = [
          "cuenta_consumo",
          "ticket",
          "ticket_ejemplar",
          "cobranza_de_ticket",
          "cobro",
        ];
        for (const t of tablas) await dueno.query(`alter table ${t} disable trigger user`);
        try {
          await dueno.query(
            "insert into cuenta_consumo (id, empresa_id, sucursal_id, abierta_por, abierta_en) values ($1, $2, $3, $4, now())",
            [ids.cuenta, m.empresa, m.sucursal, m.persona],
          );
          await dueno.query(
            `insert into ticket (id, empresa_id, sucursal_id, cuenta_id, numero, fecha_negocio, estado, total, emitido_por, emitido_en)
           values ($1, $2, $3, $4, $5, $6, 'COBRADO', 100, $7, now())`,
            [ids.ticket, m.empresa, m.sucursal, ids.cuenta, siguiente(), HOY, m.persona],
          );
          await dueno.query(
            `insert into ticket_ejemplar (id, empresa_id, ticket_id, numero_de_ejemplar, tipo, total, creado_por, creado_en)
           values ($1, $2, $3, 1, 'ORIGINAL', 100, $4, now())`,
            [ids.ejemplar, m.empresa, ids.ticket, m.persona],
          );
          await dueno.query(
            `insert into cobranza_de_ticket (id, empresa_id, ticket_id, ejemplar_id, caja_id, clave, huella, creada_por, creada_en)
           values ($1, $2, $3, $4, $5, $6, $7, $8, now())`,
            [
              ids.cobranza,
              m.empresa,
              ids.ticket,
              ids.ejemplar,
              primerosCobros.escenario.caja,
              clave(),
              "a".repeat(64),
              m.persona,
            ],
          );
          for (const [i, cobroId] of cobroIds.entries()) {
            await dueno.query(
              "update cobro set origen_id = $3, origen_orden = $4 where empresa_id = $1 and movimiento_id = $2",
              [m.empresa, cobroId, ids.cobranza, i + 1],
            );
          }
        } finally {
          for (const t of tablas) await dueno.query(`alter table ${t} enable trigger user`);
        }
        return ids.ticket;
      }
      const salen = async (ticketIds: string[]) =>
        [
          ...valor(
            await entorno.ejecutar({ contexto: m.ctx() }, async (tx) =>
              ok(await tx.vinculosDeCobros.ticketsConVinculoVigente(m.empresa, ticketIds)),
            ),
          ),
        ].sort();
      const vincular = (comprobanteId: string, ...pares: [string, string][]) =>
        casos.vincularCobrosAlComprobante(m.ctx(), {
          comprobanteId,
          cobros: pares.map(([cobroId, importeCubierto]) => ({ cobroId, importeCubierto })),
        });

      it("S6: un ticket con dos cobros sale de «Pendientes» solo cuando AMBOS están vinculados; con uno solo se sigue viendo", async () => {
        const [a, b] = await cobros("100.00", "200.00");
        const ticket = await ticketConLosCobros([a as string, b as string]);
        const c = await comprobante();
        expect(await salen([ticket])).toEqual([]);
        valor(await vincular(c.id, [a as string, "100.00"]));
        expect(await salen([ticket])).toEqual([]);
        valor(await vincular(c.id, [b as string, "200.00"]));
        expect(await salen([ticket])).toEqual([ticket]);
        valor(
          await casos.desvincularCobroDelComprobante(m.ctx(), {
            comprobanteId: c.id,
            cobroId: b as string,
            motivo: "No era esa factura",
          }),
        );
        expect(await salen([ticket])).toEqual([]);
      });

      it("S6: un cobro anulado en caja no cuenta como pendiente de vincular; el ticket con el resto vinculado sale, y sin ningún vínculo nunca sale", async () => {
        const [a, b] = await cobros("100.00", "200.00");
        const ticket = await ticketConLosCobros([a as string, b as string]);
        const sinVinculos = await ticketConLosCobros([(await cobros("5.00"))[0] as string]);
        const c = await comprobante();
        valor(await vincular(c.id, [a as string, "100.00"]));
        expect(await salen([ticket, sinVinculos])).toEqual([]);
        await anularCobroDePrueba(dueno, m, primerosCobros, b as string, "200.00");
        expect(await salen([ticket, sinVinculos])).toEqual([ticket]);
      });

      it("S6: un ticket sin cobros, o con todos sus cobros anulados, NO sale (no es «verdadero por vacío»)", async () => {
        const [a] = await cobros("40.00");
        const ticket = await ticketConLosCobros([a as string]);
        const sinCobros = await ticketConLosCobros([]);
        const c = await comprobante();
        valor(await vincular(c.id, [a as string, "40.00"]));
        expect(await salen([ticket, sinCobros])).toEqual([ticket]);
        await anularCobroDePrueba(dueno, m, primerosCobros, a as string, "40.00");
        expect(await salen([ticket, sinCobros])).toEqual([]);
      });

      it("S2 + S6: mientras se corrige el comprobante, el ticket no reaparece en «Pendientes de facturar» en ningún momento", async () => {
        const [a, b] = await cobros("700.00", "510.00");
        const ticket = await ticketConLosCobros([a as string, b as string]);
        const c = await comprobante({
          tipo: "COBROS",
          cobros: [
            { cobroId: a as string, importeCubierto: "700.00" },
            { cobroId: b as string, importeCubierto: "510.00" },
          ],
        });
        expect(await salen([ticket])).toEqual([ticket]);
        let terminada = false;
        const vistos: string[][] = [];
        const mirar = (async () => {
          do {
            vistos.push(await salen([ticket]));
          } while (!terminada);
        })();
        let actual: { id: string; version: number } = c;
        for (let i = 0; i < 3; i++) {
          actual = valor(await corregir(actual, { tipo: "CONSERVAR" })).comprobante;
        }
        terminada = true;
        await mirar;
        expect(vistos.length).toBeGreaterThan(1);
        expect(vistos.filter((v) => v.length === 0)).toHaveLength(0);
        expect(await salen([ticket])).toEqual([ticket]);
      });
    });
  },
);
