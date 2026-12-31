import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { sucursalId } from "../../src/primitivas/identificadores/marca";
import { ok, type Resultado } from "../../src/primitivas/resultado/resultado";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { crearCaja, abrirSesion, cobrar } from "./caja-apoyo";
import { acepta, check, conAppDe } from "./fiscal-apoyo";
import { hoyDeNegocio } from "./reloj-de-la-corrida";
import { cuitUnico } from "./unicos";
import {
  anularCobroDePrueba,
  armarCasosDeVentaSinEmision,
  comoMundoDeCaja,
  crearCobrosDePrueba,
  crearEntornoDeVentaSinEmision,
  crearMundoDeVentaSinEmision,
  sumarPersonaDeVentaSinEmision,
  type CobrosDePrueba,
  type MundoDeVentaSinEmision,
  type TxDeVentaSinEmisionDePrueba,
} from "./venta-sin-emision-casos-apoyo";

/**
 * El vínculo de un comprobante cargado con los cobros de caja (CVC-4a; DEC-CVC-002 y 008) con una base real y los roles reales: vincular y desvincular con su rastro, un cobro en un solo comprobante vigente,
 * misma sucursal y empresa, cobro sin anular, importe, el medio que se deriva de los cobros, anular que libera, la idempotencia, la atomicidad con la carga y la concurrencia con DOS actores a la vez.
 * Previene: un cobro contado en dos facturas, una factura que se vincula a la plata de otra sucursal o de otra empresa, un comprobante que pierde su último cobro sin quedarle un medio y un doble clic que duplica.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 90_000 });

type Fila = Record<string, unknown>;
const clave = (): string => randomUUID();
const HOY = hoyDeNegocio();

describe.skipIf(base === null)("venta sin emisión: vínculo con los cobros de caja", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeVentaSinEmision>;
  let dueno: pg.Client;
  let casos: ReturnType<typeof armarCasosDeVentaSinEmision>;
  let m: MundoDeVentaSinEmision;
  let otra: MundoDeVentaSinEmision;
  let puntoId: string;
  let conceptoId: string;
  let otraSucursal: string;
  let cobrosDeLaOtraSucursal: CobrosDePrueba;
  let cobrosDeOtra: CobrosDePrueba;
  let primerosCobros: CobrosDePrueba;
  let numeroSiguiente = 5000;
  const fallos = { auditoria: false };

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeVentaSinEmision(propia.base, 8, (tx): TxDeVentaSinEmisionDePrueba => ({
      ...tx,
      auditoria: {
        registrar: (e) => {
          if (fallos.auditoria) return Promise.reject(new Error("falla de la auditoría"));
          return tx.auditoria.registrar(e);
        },
      },
    }));
    casos = armarCasosDeVentaSinEmision(entorno);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    m = await crearMundoDeVentaSinEmision(entornoBase, dueno);
    otra = await crearMundoDeVentaSinEmision(entornoBase, dueno);
    otraSucursal = (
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
    conceptoId = valor(
      await casos.crearConceptoDeVentaCargada(m.ctx(), {
        clave: clave(),
        nombre: "Alojamiento",
        alicuotaPorDefecto: "21",
      }),
    ).concepto.id;
    // El escenario de caja (medios, cuentas y caja) de cada sucursal y de la otra empresa; los cobros de cada prueba salen de nuevas sesiones.
    const primeros = await crearCobrosDePrueba(propia.base, dueno, m, ["1.00"]);
    primerosCobros = primeros;
    const cajaNorte = await crearCaja(dueno, comoMundoDeCaja(m, otraSucursal), "Caja Norte");
    cobrosDeLaOtraSucursal = await conAppDe(
      propia.base,
      comoMundoDeCaja(m, otraSucursal),
      async (s) => {
        const esc = {
          ...primerosCobros.escenario,
          m: comoMundoDeCaja(m, otraSucursal),
          caja: cajaNorte,
        };
        const sesion = await abrirSesion(s, esc);
        const id = await cobrar(s, esc, sesion.sesion, { medio: "EFECTIVO", importe: "500.00" });
        await s.confirmar();
        return { escenario: esc, sesion: sesion.sesion, cobros: [id] };
      },
    );
    cobrosDeOtra = await crearCobrosDePrueba(propia.base, dueno, otra, ["500.00"]);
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
  const auditorias = (accion: string, entidadId?: string) =>
    contar(
      `select count(*) as n from auditoria_empresa where empresa_id = $1 and accion = $2 and ($3::text is null or entidad_id = $3)`,
      [m.empresa, accion, entidadId ?? null],
    );
  function valor<T, E>(r: Resultado<T, E>): T {
    if (!r.ok) throw new Error(`se esperaba ok y fue ${JSON.stringify(r.error)}`);
    return r.valor;
  }
  const error = <T, E>(r: Resultado<T, E>): E | null => (r.ok ? null : r.error);
  const siguiente = (): number => numeroSiguiente++;
  /** Cobros nuevos de $ 1.000,00 cada uno en la sucursal de siempre. */
  const cobros = async (...importes: string[]): Promise<readonly string[]> =>
    (
      await crearCobrosDePrueba(propia.base, dueno, m, importes, {
        escenario: primerosCobros.escenario,
        sesion: primerosCobros.sesion,
      })
    ).cobros;

  /** Un comprobante REGISTRADO «a cuenta» de $ 1.210,00 (neto $ 1.000,00 + IVA $ 210,00), listo para vincular cobros. */
  const comprobante = async (parcial: Record<string, unknown> = {}, mundo = m) =>
    valor(
      await casos.cargarComprobante(mundo.ctx(), {
        clave: clave(),
        puntoId,
        tipo: "FACTURA_A",
        numero: siguiente(),
        fecha: HOY,
        receptorDocumento: cuitUnico(),
        lineas: [{ conceptoId, alicuota: "21", importe: "1000.00" }],
        total: "1210.00",
        cobro: { tipo: "A_CUENTA" },
        ...parcial,
      }),
    ).comprobante;
  const vincular = (comprobanteId: string, ...pares: [string, string][]) =>
    casos.vincularCobrosAlComprobante(m.ctx(), {
      comprobanteId,
      cobros: pares.map(([cobroId, importeCubierto]) => ({ cobroId, importeCubierto })),
    });
  const vigentes = (comprobanteId: string) =>
    contar(
      "select count(*) as n from vinculo_de_cobro_de_venta_cargada where comprobante_id = $1 and vigente",
      [comprobanteId],
    );

  describe("vincular", () => {
    it("vincula cobros de caja a un comprobante registrado: queda quién y cuánto cubre cada uno, y una auditoría", async () => {
      const [a, b] = await cobros("700.00", "600.00");
      const c = await comprobante();
      const r = valor(await vincular(c.id, [a as string, "700.00"], [b as string, "510.00"]));
      expect(r.yaEstaba).toBe(false);
      const ordenados = (pares: readonly (readonly string[])[]) =>
        [...pares].sort((x, y) => String(x[0]).localeCompare(String(y[0])));
      expect(ordenados(r.vinculos.map((v) => [v.cobroId, v.importeCubierto]))).toEqual(
        ordenados([
          [a as string, "700.00"],
          [b as string, "510.00"],
        ]),
      );
      expect(r.vinculos.every((v) => v.vigente && v.vinculadoPor === m.persona)).toBe(true);
      expect(await auditorias("COBROS_VINCULADOS_A_COMPROBANTE_DE_VENTA_CARGADO", c.id)).toBe(1);
      // Nunca crea ni mueve un cobro ni un movimiento de caja.
      expect(
        await contar("select count(*) as n from movimiento_caja where id = any($1)", [[a, b]]),
      ).toBe(2);
    });

    it("vincular dos veces los mismos cobros: la segunda devuelve yaEstaba y no escribe ni audita", async () => {
      const [a] = await cobros("400.00");
      const c = await comprobante();
      const primero = valor(await vincular(c.id, [a as string, "400.00"]));
      const segundo = valor(await vincular(c.id, [a as string, "400.00"]));
      expect(primero.yaEstaba).toBe(false);
      expect(segundo.yaEstaba).toBe(true);
      expect(await vigentes(c.id)).toBe(1);
      expect(await auditorias("COBROS_VINCULADOS_A_COMPROBANTE_DE_VENTA_CARGADO", c.id)).toBe(1);
      // Con otro importe ya no es una repetición.
      expect(error(await vincular(c.id, [a as string, "300.00"]))).toBe("COBRO_YA_VINCULADO");
    });

    it("valida el pedido antes de tocar la base: cobros, importes e identificadores", async () => {
      const [a] = await cobros("100.00");
      const c = await comprobante();
      const id = a as string;
      expect(error(await vincular(c.id))).toBe("COBROS_INVALIDOS");
      expect(error(await vincular(c.id, [id, "10.00"], [id, "20.00"]))).toBe("COBROS_INVALIDOS");
      expect(error(await vincular(c.id, [id, "0"]))).toBe("IMPORTE_CUBIERTO_INVALIDO");
      expect(error(await vincular(c.id, [id, "-5.00"]))).toBe("IMPORTE_CUBIERTO_INVALIDO");
      expect(error(await vincular(c.id, [id, "1.001"]))).toBe("IMPORTE_CUBIERTO_INVALIDO");
      expect(error(await vincular(c.id, ["no-es-un-id", "5.00"]))).toBe("IDENTIFICADOR_INVALIDO");
      expect(error(await vincular("no-es-un-id", [id, "5.00"]))).toBe("IDENTIFICADOR_INVALIDO");
      expect(await vigentes(c.id)).toBe(0);
    });

    it("no se cubre más que el importe del cobro: COBRO_EXCEDIDO; justo el importe sí", async () => {
      const [a] = await cobros("250.00");
      const c = await comprobante();
      expect(error(await vincular(c.id, [a as string, "250.01"]))).toBe("COBRO_EXCEDIDO");
      expect(valor(await vincular(c.id, [a as string, "250.00"])).vinculos).toHaveLength(1);
    });

    it("un cobro que no existe, o de OTRA empresa, es COBRO_NO_ENCONTRADO y no queda nada", async () => {
      const c = await comprobante();
      expect(error(await vincular(c.id, [randomUUID(), "10.00"]))).toBe("COBRO_NO_ENCONTRADO");
      expect(error(await vincular(c.id, [cobrosDeOtra.cobros[0] as string, "10.00"]))).toBe(
        "COBRO_NO_ENCONTRADO",
      );
      expect(await vigentes(c.id)).toBe(0);
    });

    it("el cobro tiene que ser de la MISMA sucursal que el comprobante: COBRO_DE_OTRA_SUCURSAL; la del comprobante, en la suya, sí", async () => {
      const c = await comprobante();
      const deNorte = cobrosDeLaOtraSucursal.cobros[0] as string;
      expect(error(await vincular(c.id, [deNorte, "100.00"]))).toBe("COBRO_DE_OTRA_SUCURSAL");
      expect(await vigentes(c.id)).toBe(0);
      const [propio] = await cobros("100.00");
      expect(valor(await vincular(c.id, [propio as string, "100.00"])).vinculos).toHaveLength(1);
    });

    it("un cobro ya anulado en caja no se puede vincular: COBRO_ANULADO", async () => {
      const grupo = await crearCobrosDePrueba(propia.base, dueno, m, ["80.00"], {
        escenario: primerosCobros.escenario,
        sesion: primerosCobros.sesion,
      });
      const [anulado] = grupo.cobros;
      await anularCobroDePrueba(dueno, m, grupo, anulado as string, "80.00");
      const c = await comprobante();
      expect(error(await vincular(c.id, [anulado as string, "80.00"]))).toBe("COBRO_ANULADO");
    });

    it("un cobro está en a lo sumo UN comprobante vigente; desvinculado, queda libre para otro", async () => {
      const [a] = await cobros("900.00");
      const uno = await comprobante();
      const dos = await comprobante();
      valor(await vincular(uno.id, [a as string, "900.00"]));
      expect(error(await vincular(dos.id, [a as string, "900.00"]))).toBe("COBRO_YA_VINCULADO");
      expect(await vigentes(dos.id)).toBe(0);
      valor(
        await casos.desvincularCobroDelComprobante(m.ctx(), {
          comprobanteId: uno.id,
          cobroId: a as string,
          motivo: "Era de otra factura",
        }),
      );
      expect(valor(await vincular(dos.id, [a as string, "900.00"])).vinculos).toHaveLength(1);
      // La historia del primero queda: el vínculo desvinculado no se borra.
      expect(
        await contar(
          "select count(*) as n from vinculo_de_cobro_de_venta_cargada where comprobante_id = $1 and not vigente",
          [uno.id],
        ),
      ).toBe(1);
    });

    it("solo un comprobante REGISTRADO se vincula: uno anulado es COMPROBANTE_ANULADO, uno pendiente COMPROBANTE_NO_VIGENTE y uno ajeno COMPROBANTE_NO_ENCONTRADO", async () => {
      const [a] = await cobros("50.00");
      const anulado = await comprobante();
      valor(
        await casos.anularComprobante(m.ctx(), {
          comprobanteId: anulado.id,
          versionEsperada: anulado.version,
          motivo: "Duplicado",
        }),
      );
      expect(error(await vincular(anulado.id, [a as string, "50.00"]))).toBe("COMPROBANTE_ANULADO");
      const { rows } = await dueno.query<{ id: string }>(
        `insert into comprobante_de_venta_cargado (empresa_id, punto_de_venta_externo_id, sucursal_id, clase, tipo, numero, fecha_del_comprobante, total, estado,
            clave_idempotencia, huella, registrado_por)
         values ($1, $2, $3, 'FACTURA', 'FACTURA_A', $4, $5, 1210.00, 'PENDIENTE_DE_COMPLETAR', $6, $7, $8) returning id`,
        [m.empresa, puntoId, m.sucursal, siguiente(), HOY, clave(), "a".repeat(64), m.persona],
      );
      expect(error(await vincular(rows[0]?.id as string, [a as string, "50.00"]))).toBe(
        "COMPROBANTE_NO_VIGENTE",
      );
      const ajeno = await comprobante({}, m);
      expect(
        error(
          await casos.vincularCobrosAlComprobante(otra.ctx(), {
            comprobanteId: ajeno.id,
            cobros: [{ cobroId: cobrosDeOtra.cobros[0] as string, importeCubierto: "10.00" }],
          }),
        ),
      ).toBe("COMPROBANTE_NO_ENCONTRADO");
    });

    it("el operador puede vincular; sin el módulo o con un alcance que no incluye la sucursal se rechaza y no escribe", async () => {
      const [a, b] = await cobros("30.00", "40.00");
      const c = await comprobante();
      const operador = await sumarPersonaDeVentaSinEmision(dueno, m, "OPERADOR");
      expect(
        (
          await casos.vincularCobrosAlComprobante(operador(), {
            comprobanteId: c.id,
            cobros: [{ cobroId: a as string, importeCubierto: "30.00" }],
          })
        ).ok,
      ).toBe(true);
      const acotado = armarCasosDeVentaSinEmision(
        crearEntornoDeVentaSinEmision(propia.base, 2, (tx) => ({
          ...tx,
          autorizacion: {
            ...tx.autorizacion,
            sucursalesDelActor: () => Promise.resolve([sucursalId(otraSucursal)]),
          },
        })),
      );
      expect(
        error(
          await acotado.vincularCobrosAlComprobante(m.ctx(), {
            comprobanteId: c.id,
            cobros: [{ cobroId: b as string, importeCubierto: "40.00" }],
          }),
        ),
      ).toBe("SUCURSAL_FUERA_DE_ALCANCE");
      expect(await vigentes(c.id)).toBe(1);
    });

    it("si la auditoría falla, no queda ningún vínculo: o entra todo o no entra nada", async () => {
      const [a] = await cobros("60.00");
      const c = await comprobante();
      fallos.auditoria = true;
      try {
        await expect(vincular(c.id, [a as string, "60.00"])).rejects.toThrow();
      } finally {
        fallos.auditoria = false;
      }
      expect(await vigentes(c.id)).toBe(0);
      expect(valor(await vincular(c.id, [a as string, "60.00"])).yaEstaba).toBe(false);
    });

    it("dos pedidos a la vez por el mismo cobro desde dos comprobantes dejan un solo vínculo vigente; el otro recibe COBRO_YA_VINCULADO", async () => {
      const [a] = await cobros("120.00");
      const uno = await comprobante();
      const dos = await comprobante();
      const [x, y] = await Promise.all([
        vincular(uno.id, [a as string, "120.00"]),
        vincular(dos.id, [a as string, "120.00"]),
      ]);
      expect([x, y].filter((r) => r.ok)).toHaveLength(1);
      expect([x, y].map(error).filter((e) => e !== null)).toEqual(["COBRO_YA_VINCULADO"]);
      expect(
        await contar(
          "select count(*) as n from vinculo_de_cobro_de_venta_cargada where cobro_id = $1 and vigente",
          [a],
        ),
      ).toBe(1);
    });

    it("el mismo pedido dos veces a la vez (doble clic) deja un vínculo, una auditoría y un yaEstaba", async () => {
      const [a] = await cobros("70.00");
      const c = await comprobante();
      const [x, y] = await Promise.all([
        vincular(c.id, [a as string, "70.00"]),
        vincular(c.id, [a as string, "70.00"]),
      ]);
      expect([x, y].every((r) => r.ok)).toBe(true);
      expect([x, y].filter((r) => r.ok && r.valor.yaEstaba)).toHaveLength(1);
      expect(await vigentes(c.id)).toBe(1);
      expect(await auditorias("COBROS_VINCULADOS_A_COMPROBANTE_DE_VENTA_CARGADO", c.id)).toBe(1);
    });

    it("vincular a la vez que se anula el comprobante nunca deja un comprobante anulado con un vínculo vigente", async () => {
      for (let ronda = 0; ronda < 4; ronda++) {
        const [a] = await cobros("20.00");
        const c = await comprobante();
        const [vinculo, anulacion] = await Promise.all([
          vincular(c.id, [a as string, "20.00"]),
          casos.anularComprobante(m.ctx(), {
            comprobanteId: c.id,
            versionEsperada: c.version,
            motivo: "Error",
          }),
        ]);
        const estado = (
          await filas<{ estado: string }>(
            "select estado from comprobante_de_venta_cargado where id = $1",
            [c.id],
          )
        )[0]?.estado;
        expect(
          (await vigentes(c.id)) > 0 && estado === "ANULADO",
          `ronda ${String(ronda)}: ${JSON.stringify([vinculo.ok, anulacion.ok])}`,
        ).toBe(false);
      }
    });
  });

  describe("nota de crédito (DEC-CVC-066)", () => {
    const notaDeUnaFactura = async () => {
      const factura = await comprobante();
      return comprobante({ tipo: "NOTA_CREDITO_A", facturaAsociadaId: factura.id });
    };

    it("no se le vincula ningún cobro, ni dos a la vez: no queda vínculo ni auditoría y el cobro sigue libre para una factura", async () => {
      const nota = await notaDeUnaFactura();
      const [a] = await cobros("10.00");
      const respuestas = await Promise.all([
        vincular(nota.id, [a as string, "10.00"]),
        vincular(nota.id, [a as string, "10.00"]),
      ]);
      expect(respuestas.map(error)).toEqual([
        "COBRO_EN_NOTA_DE_CREDITO",
        "COBRO_EN_NOTA_DE_CREDITO",
      ]);
      expect(await vigentes(nota.id)).toBe(0);
      expect(await auditorias("COBROS_VINCULADOS_A_COMPROBANTE_DE_VENTA_CARGADO", nota.id)).toBe(0);
      const factura = await comprobante();
      expect((await vincular(factura.id, [a as string, "10.00"])).ok).toBe(true);
    });

    it("tampoco al cargarla: la nota no queda", async () => {
      const factura = await comprobante();
      const [a] = await cobros("10.00");
      const numero = siguiente();
      const r = await casos.cargarComprobante(m.ctx(), {
        clave: clave(),
        puntoId,
        tipo: "NOTA_CREDITO_A",
        numero,
        fecha: HOY,
        facturaAsociadaId: factura.id,
        receptorDocumento: cuitUnico(),
        lineas: [{ conceptoId, alicuota: "21", importe: "100.00" }],
        total: "121.00",
        cobro: { tipo: "COBROS", cobros: [{ cobroId: a as string, importeCubierto: "10.00" }] },
      });
      expect(error(r)).toBe("COBRO_EN_NOTA_DE_CREDITO");
      expect(
        await contar(
          "select count(*) as n from comprobante_de_venta_cargado where empresa_id = $1 and tipo = 'NOTA_CREDITO_A' and numero = $2",
          [m.empresa, numero],
        ),
      ).toBe(0);
    });

    it("a una nota de débito sí: es un cargo que se cobra", async () => {
      const factura = await comprobante();
      const nota = await comprobante({ tipo: "NOTA_DEBITO_A", facturaAsociadaId: factura.id });
      const [a] = await cobros("10.00");
      expect((await vincular(nota.id, [a as string, "10.00"])).ok).toBe(true);
    });
  });

  describe("desvincular", () => {
    it("desvincular dos veces el mismo cobro: la segunda devuelve yaEstaba y no escribe ni audita; quedan quién, cuándo y el motivo", async () => {
      const [a, b] = await cobros("200.00", "100.00");
      const c = await comprobante();
      valor(await vincular(c.id, [a as string, "200.00"], [b as string, "100.00"]));
      const pedido = {
        comprobanteId: c.id,
        cobroId: a as string,
        motivo: "Se vinculó el que no era",
      };
      const primero = valor(await casos.desvincularCobroDelComprobante(m.ctx(), pedido));
      expect(primero.yaEstaba).toBe(false);
      expect(primero.vinculo).toMatchObject({
        vigente: false,
        desvinculadoPor: m.persona,
        motivoDeDesvinculacion: "Se vinculó el que no era",
      });
      expect(primero.vinculo.desvinculadoEn).not.toBeNull();
      const segundo = valor(await casos.desvincularCobroDelComprobante(m.ctx(), pedido));
      expect(segundo.yaEstaba).toBe(true);
      expect(await auditorias("COBRO_DESVINCULADO_DE_COMPROBANTE_DE_VENTA_CARGADO", c.id)).toBe(1);
      expect(await vigentes(c.id)).toBe(1);
    });

    it("exige motivo; un cobro que nunca estuvo en el comprobante es VINCULO_NO_ENCONTRADO; uno ajeno, COMPROBANTE_NO_ENCONTRADO", async () => {
      const [a, b] = await cobros("10.00", "10.00");
      const c = await comprobante();
      valor(await vincular(c.id, [a as string, "10.00"]));
      expect(
        error(
          await casos.desvincularCobroDelComprobante(m.ctx(), {
            comprobanteId: c.id,
            cobroId: a as string,
            motivo: "",
          }),
        ),
      ).toBe("MOTIVO_INVALIDO");
      expect(
        error(
          await casos.desvincularCobroDelComprobante(m.ctx(), {
            comprobanteId: c.id,
            cobroId: b as string,
            motivo: "No estaba",
          }),
        ),
      ).toBe("VINCULO_NO_ENCONTRADO");
      expect(
        error(
          await casos.desvincularCobroDelComprobante(otra.ctx(), {
            comprobanteId: c.id,
            cobroId: a as string,
            motivo: "Error",
          }),
        ),
      ).toBe("COMPROBANTE_NO_ENCONTRADO");
      expect(await vigentes(c.id)).toBe(1);
    });
  });

  describe("el medio derivado de los cobros", () => {
    const conCobros = (
      cobrosPedidos: [string, string][],
      parcial: Record<string, unknown> = {},
      claveDelIntento = clave(),
    ) =>
      casos.cargarComprobante(m.ctx(), {
        clave: claveDelIntento,
        puntoId,
        tipo: "FACTURA_A",
        numero: siguiente(),
        fecha: HOY,
        receptorDocumento: cuitUnico(),
        lineas: [{ conceptoId, alicuota: "21", importe: "1000.00" }],
        total: "1210.00",
        cobro: {
          tipo: "COBROS",
          cobros: cobrosPedidos.map(([cobroId, importeCubierto]) => ({ cobroId, importeCubierto })),
        },
        ...parcial,
      });

    it("cargar con cobros deja el comprobante SIN medio ni «a cuenta» (se deriva) y sus vínculos, en una sola transacción", async () => {
      const [a, b] = await cobros("1000.00", "210.00");
      const r = valor(
        await conCobros([
          [a as string, "1000.00"],
          [b as string, "210.00"],
        ]),
      );
      expect(r.comprobante).toMatchObject({
        estado: "REGISTRADO",
        medioDePagoId: null,
        aCuenta: false,
      });
      expect(await vigentes(r.comprobante.id)).toBe(2);
      expect(await auditorias("COMPROBANTE_DE_VENTA_CARGADO_CREADO", r.comprobante.id)).toBe(1);
    });

    it("cargar dos veces con la misma clave y los mismos cobros deja un comprobante y dos vínculos (yaExistia); con otros cobros, CLAVE_REUTILIZADA", async () => {
      const [a, b] = await cobros("500.00", "500.00");
      const intento = clave();
      const numero = siguiente();
      const primero = valor(await conCobros([[a as string, "500.00"]], { numero }, intento));
      const segundo = valor(
        await conCobros(
          [[a as string, "500.00"]],
          { numero, receptorDocumento: primero.comprobante.receptorDocumento },
          intento,
        ),
      );
      expect(segundo.yaExistia).toBe(true);
      expect(segundo.comprobante.id).toBe(primero.comprobante.id);
      expect(await vigentes(primero.comprobante.id)).toBe(1);
      expect(
        error(
          await conCobros(
            [[b as string, "500.00"]],
            { numero, receptorDocumento: primero.comprobante.receptorDocumento },
            intento,
          ),
        ),
      ).toBe("CLAVE_REUTILIZADA");
    });

    it("si un cobro no se puede vincular (otra sucursal), NO queda el comprobante: atomicidad de la carga con sus vínculos", async () => {
      const numero = siguiente();
      const antes = await contar(
        "select count(*) as n from comprobante_de_venta_cargado where empresa_id = $1",
        [m.empresa],
      );
      expect(
        error(
          await conCobros([[cobrosDeLaOtraSucursal.cobros[0] as string, "100.00"]], { numero }),
        ),
      ).toBe("COBRO_DE_OTRA_SUCURSAL");
      expect(
        await contar(
          "select count(*) as n from comprobante_de_venta_cargado where empresa_id = $1",
          [m.empresa],
        ),
      ).toBe(antes);
      expect(error(await conCobros([[randomUUID(), "100.00"]], { numero }))).toBe(
        "COBRO_NO_ENCONTRADO",
      );
    });

    it("el último cobro de un comprobante con medio derivado no se desvincula (COMPROBANTE_QUEDARIA_SIN_COBROS); el penúltimo sí", async () => {
      const [a, b] = await cobros("900.00", "310.00");
      const c = valor(
        await conCobros([
          [a as string, "900.00"],
          [b as string, "310.00"],
        ]),
      ).comprobante;
      valor(
        await casos.desvincularCobroDelComprobante(m.ctx(), {
          comprobanteId: c.id,
          cobroId: a as string,
          motivo: "Era de otro",
        }),
      );
      expect(
        error(
          await casos.desvincularCobroDelComprobante(m.ctx(), {
            comprobanteId: c.id,
            cobroId: b as string,
            motivo: "Era de otro",
          }),
        ),
      ).toBe("COMPROBANTE_QUEDARIA_SIN_COBROS");
      expect(await vigentes(c.id)).toBe(1);
    });

    it("la base lo exige también por SQL directo: desvincular el último cobro de un comprobante con medio derivado no confirma (cvc_c_sin_medio_ni_cobros)", async () => {
      const [a] = await cobros("1210.00");
      const c = valor(await conCobros([[a as string, "1210.00"]])).comprobante;
      await conAppDe(propia.base, comoMundoDeCaja(m), async (s) => {
        acepta(
          await s.intentar(
            `update vinculo_de_cobro_de_venta_cargada set vigente = false, desvinculado_por = $2, motivo_de_desvinculacion = 'Prueba' where comprobante_id = $1`,
            [c.id, m.persona],
          ),
        );
        expect(check(await s.confirmar(), "cvc_c_sin_medio_ni_cobros")).toBeUndefined();
      });
      expect(await vigentes(c.id)).toBe(1);
    });

    it("completar un pendiente con cobros lo deja registrado con medio derivado y sus vínculos; completar de nuevo es yaEstaba", async () => {
      const [a] = await cobros("1210.00");
      const { rows } = await dueno.query<{ id: string }>(
        `insert into comprobante_de_venta_cargado (empresa_id, punto_de_venta_externo_id, sucursal_id, clase, tipo, numero, fecha_del_comprobante, total, estado,
            clave_idempotencia, huella, registrado_por)
         values ($1, $2, $3, 'FACTURA', 'FACTURA_A', $4, $5, 1210.00, 'PENDIENTE_DE_COMPLETAR', $6, $7, $8) returning id`,
        [m.empresa, puntoId, m.sucursal, siguiente(), HOY, clave(), "a".repeat(64), m.persona],
      );
      const id = rows[0]?.id as string;
      const pedido = {
        comprobanteId: id,
        versionEsperada: 1,
        lineas: [{ conceptoId, alicuota: "21", importe: "1000.00" }],
        cobro: {
          tipo: "COBROS" as const,
          cobros: [{ cobroId: a as string, importeCubierto: "1210.00" }],
        },
      };
      const primero = valor(await casos.completarComprobante(m.ctx(), pedido));
      expect(primero.comprobante).toMatchObject({
        estado: "REGISTRADO",
        medioDePagoId: null,
        aCuenta: false,
      });
      expect(await vigentes(id)).toBe(1);
      expect(valor(await casos.completarComprobante(m.ctx(), pedido)).yaEstaba).toBe(true);
    });
  });

  describe("anular y corregir", () => {
    it("anular el comprobante libera sus cobros en la misma transacción: otro comprobante puede tomarlos; queda el rastro", async () => {
      const [a] = await cobros("300.00");
      const c = await comprobante();
      valor(await vincular(c.id, [a as string, "300.00"]));
      valor(
        await casos.anularComprobante(m.ctx(), {
          comprobanteId: c.id,
          versionEsperada: c.version,
          motivo: "Error de carga",
        }),
      );
      expect(await vigentes(c.id)).toBe(0);
      const [vinculo] = await filas<{
        vigente: boolean;
        motivo_de_desvinculacion: string;
        desvinculado_por: string;
      }>(
        "select vigente, motivo_de_desvinculacion, desvinculado_por from vinculo_de_cobro_de_venta_cargada where comprobante_id = $1",
        [c.id],
      );
      expect(vinculo).toMatchObject({
        vigente: false,
        motivo_de_desvinculacion: "El comprobante se anuló",
        desvinculado_por: m.persona,
      });
      const otro = await comprobante();
      expect(valor(await vincular(otro.id, [a as string, "300.00"])).vinculos).toHaveLength(1);
      const [anulacion] = await filas<{ despues: { cobrosLiberados: string[] } }>(
        "select despues from auditoria_empresa where empresa_id = $1 and accion = 'COMPROBANTE_DE_VENTA_CARGADO_ANULADO' and entidad_id = $2",
        [m.empresa, c.id],
      );
      expect(anulacion?.despues.cobrosLiberados).toEqual([a]);
    });

    it("corregir un comprobante con medio derivado y un cobro propio («a cuenta») libera los cobros del anterior y no los traslada (los que se conservan, en el otro archivo)", async () => {
      const [a] = await cobros("1210.00");
      const c = valor(
        await casos.cargarComprobante(m.ctx(), {
          clave: clave(),
          puntoId,
          tipo: "FACTURA_A",
          numero: siguiente(),
          fecha: HOY,
          receptorDocumento: cuitUnico(),
          lineas: [{ conceptoId, alicuota: "21", importe: "1000.00" }],
          total: "1210.00",
          cobro: { tipo: "COBROS", cobros: [{ cobroId: a as string, importeCubierto: "1210.00" }] },
        }),
      ).comprobante;
      const nuevo = valor(
        await casos.corregirComprobante(m.ctx(), {
          clave: clave(),
          comprobanteId: c.id,
          versionEsperada: c.version,
          motivo: "Error de transcripción",
          corregido: {
            puntoId,
            tipo: "FACTURA_A",
            numero: siguiente(),
            fecha: HOY,
            receptorDocumento: cuitUnico(),
            lineas: [{ conceptoId, alicuota: "21", importe: "1000.00" }],
            total: "1210.00",
            cobro: { tipo: "A_CUENTA" },
          },
        }),
      ).comprobante;
      expect(await vigentes(c.id)).toBe(0);
      expect(await vigentes(nuevo.id)).toBe(0);
      expect(valor(await vincular(nuevo.id, [a as string, "1210.00"])).vinculos).toHaveLength(1);
    });
  });

  describe("«Pendientes de facturar»", () => {
    /** Un ticket cobrado con la cobranza que apunta al cobro (lo arma el dueño de la base sin disparadores: acá solo importa el camino ticket → cobranza → cobro → vínculo). */
    async function ticketConElCobro(cobroId: string): Promise<string> {
      const ids = {
        cuenta: randomUUID(),
        ticket: randomUUID(),
        ejemplar: randomUUID(),
        cobranza: randomUUID(),
      };
      const tablas = ["cuenta_consumo", "ticket", "ticket_ejemplar", "cobranza_de_ticket", "cobro"];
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
        // El cobro de caja ya existe (lo creó `crearCobrosDePrueba` con el origen de un ticket cualquiera): se lo apunta a esta cobranza.
        await dueno.query(
          "update cobro set origen_id = $3 where empresa_id = $1 and movimiento_id = $2",
          [m.empresa, cobroId, ids.cobranza],
        );
      } finally {
        for (const t of tablas) await dueno.query(`alter table ${t} enable trigger user`);
      }
      return ids.ticket;
    }
    const conVinculoVigente = (ticketIds: string[]) =>
      entorno.ejecutar({ contexto: m.ctx() }, async (tx) =>
        ok(await tx.vinculosDeCobros.ticketsConVinculoVigente(m.empresa, ticketIds)),
      );

    it("un ticket con un cobro vinculado a un comprobante vigente figura como ya facturado; al desvincular o anular el comprobante deja de figurar (vuelve a «Pendientes»)", async () => {
      const [a, b] = await cobros("100.00", "100.00");
      const ticketA = await ticketConElCobro(a as string);
      const ticketB = await ticketConElCobro(b as string);
      const c = await comprobante();
      valor(await vincular(c.id, [a as string, "100.00"]));
      const antes = valor(await conVinculoVigente([ticketA, ticketB]));
      expect([...antes]).toEqual([ticketA]);
      valor(
        await casos.desvincularCobroDelComprobante(m.ctx(), {
          comprobanteId: c.id,
          cobroId: a as string,
          motivo: "No era esa factura",
        }),
      );
      expect([...valor(await conVinculoVigente([ticketA, ticketB]))]).toEqual([]);
      valor(await vincular(c.id, [b as string, "100.00"]));
      expect([...valor(await conVinculoVigente([ticketA, ticketB]))]).toEqual([ticketB]);
      valor(
        await casos.anularComprobante(m.ctx(), {
          comprobanteId: c.id,
          versionEsperada: c.version,
          motivo: "Error de carga",
        }),
      );
      expect([...valor(await conVinculoVigente([ticketA, ticketB]))]).toEqual([]);
    });

    it("no mezcla empresas: los tickets de una empresa no figuran por vínculos de otra", async () => {
      const [a] = await cobros("100.00");
      const ticket = await ticketConElCobro(a as string);
      const c = await comprobante();
      valor(await vincular(c.id, [a as string, "100.00"]));
      const desdeOtra = await entorno.ejecutar({ contexto: otra.ctx() }, async (tx) =>
        ok(await tx.vinculosDeCobros.ticketsConVinculoVigente(otra.empresa, [ticket])),
      );
      expect([...valor(desdeOtra)]).toEqual([]);
    });
  });

  it("ningún vínculo cruza empresas: lo de una empresa no se ve desde la otra", async () => {
    const [a] = await cobros("15.00");
    const c = await comprobante();
    valor(await vincular(c.id, [a as string, "15.00"]));
    const [visto] = await filas<{ n: string }>(
      "select count(*) as n from vinculo_de_cobro_de_venta_cargada where empresa_id = $1",
      [otra.empresa],
    );
    expect(Number(visto?.n)).toBe(0);
    expect(
      error(
        await casos.desvincularCobroDelComprobante(otra.ctx(), {
          comprobanteId: c.id,
          cobroId: a as string,
          motivo: "Error",
        }),
      ),
    ).toBe("COMPROBANTE_NO_ENCONTRADO");
  });
});
