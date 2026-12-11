import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { hoyEnArgentina } from "../../src/primitivas/tiempo/fecha-civil-hasta-hoy";
import { EmisionFalsa } from "../utilidades/emision-falsa";
import { receptorInscripto, renglon } from "../utilidades/facturacion";
import { correrEnParalelo } from "./concurrencia-apoyo";
import { crearBaseAparte } from "./entorno";
import {
  RelojDePrueba,
  casosDeFacturacion,
  crearEntornoDeFacturacion,
  crearEscenarioDeCasos,
  facturaManual,
  type EscenarioDeCasos,
} from "./facturacion-casos-apoyo";

/**
 * PR-VFCP-TOPE-CF: el tope de la factura a consumidor final sin identificar, contra una base real (migración 0153 aplicada, con la versión 1 sembrada:
 * $ 10.000.000 desde el 29/05/2025). Una factura sin documento cuyo total llega al tope se frena en el servidor ANTES del alta: sin comprobante, auditoría,
 * trabajo ni número, y la clave queda libre. Con documento nunca bloquea; repetir una emisión ya hecha da `yaExistia` aunque el tope cambie después.
 * Cada bloque usa su propia base porque la tabla del tope es global y solo crece.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });

const DNI = {
  nombre: "Ana Pérez",
  documento: { tipo: "DNI", numero: "30123456" },
  condicionIva: "CONSUMIDOR_FINAL",
  domicilio: null,
} as const;

/** Un renglón de un solo artículo con IVA incluido: el total del comprobante es el precio. */
const por = (total: string) => [renglon(total, "1", "21")];

describe.skipIf(base === null)("tope de consumidor final: la emisión (versión 1 sembrada)", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let dueno: pg.Client;
  let entorno: ReturnType<typeof crearEntornoDeFacturacion>;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entorno = crearEntornoDeFacturacion(propia.base, 8);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await propia.destruir();
  });

  const filas = async <T extends Record<string, unknown>>(texto: string, p: unknown[] = []) =>
    (await dueno.query<T>(texto, p)).rows;

  async function preparar() {
    const e = await crearEscenarioDeCasos(dueno, propia.base, { rol: "GERENTE" });
    const reloj = new RelojDePrueba(new Date());
    const casos = casosDeFacturacion(
      entorno,
      { HOMOLOGACION: new EmisionFalsa(), PRODUCCION: new EmisionFalsa() },
      reloj,
    );
    return { e, reloj, casos };
  }

  /** Lo que una emisión deja en la base de la empresa: comprobantes, auditoría de alta y trabajos. */
  const rastro = async (e: EscenarioDeCasos) => ({
    comprobantes: (await filas("select 1 from comprobante where empresa_id = $1", [e.empresa]))
      .length,
    auditoria: (
      await filas(
        "select 1 from auditoria_empresa where empresa_id = $1 and accion = 'COMPROBANTE_CREADO'",
        [e.empresa],
      )
    ).length,
    trabajos: (await filas("select 1 from trabajo where empresa_id = $1", [e.empresa])).length,
  });

  it("la versión 1 está sembrada: $ 10.000.000, ARS, desde 2025-05-29, sin persona", async () => {
    const [v] = await filas<{
      numero: number;
      importe_en_centavos: string;
      moneda: string;
      vigente_desde: string;
      norma: string;
      cargado_por: string | null;
      motivo: string | null;
    }>(
      "select numero, importe_en_centavos::text, moneda, to_char(vigente_desde, 'YYYY-MM-DD') as vigente_desde, norma, cargado_por, motivo from tope_de_consumidor_final",
    );
    expect(v).toEqual({
      numero: 1,
      importe_en_centavos: "1000000000",
      moneda: "ARS",
      vigente_desde: "2025-05-29",
      norma: "RG 5700/2025",
      cargado_por: null,
      motivo: null,
    });
  });

  it("bordes del monto: un centavo por debajo pasa; igual al tope y un centavo por encima bloquean", async () => {
    const { e, reloj, casos } = await preparar();
    const debajo = await casos.emitirComprobanteManual(
      e.como(reloj.ahora()),
      facturaManual(e, { renglones: por("9999999.99") }),
    );
    expect(debajo.ok, JSON.stringify(debajo)).toBe(true);
    for (const total of ["10000000.00", "10000000.01", "25000000.00"]) {
      const bloqueada = await casos.emitirComprobanteManual(
        e.como(reloj.ahora()),
        facturaManual(e, { renglones: por(total) }),
      );
      expect(bloqueada, total).toEqual({ ok: false, error: "CONSUMIDOR_FINAL_SOBRE_EL_TOPE" });
    }
    expect((await rastro(e)).comprobantes).toBe(1);
  });

  it("mide el total FINAL: con un descuento que lo baja por debajo del tope, pasa", async () => {
    const { e, reloj, casos } = await preparar();
    const sinDescuento = await casos.emitirComprobanteManual(
      e.como(reloj.ahora()),
      facturaManual(e, { renglones: [renglon("10500000.00", "1", "21")] }),
    );
    expect(sinDescuento).toEqual({ ok: false, error: "CONSUMIDOR_FINAL_SOBRE_EL_TOPE" });
    const conDescuento = await casos.emitirComprobanteManual(
      e.como(reloj.ahora()),
      facturaManual(e, { renglones: [renglon("10500000.00", "1", "21", "10")] }),
    );
    expect(conDescuento.ok, JSON.stringify(conDescuento)).toBe(true);
    if (conDescuento.ok) expect(conDescuento.valor.total).toBe("9450000.00");
  });

  it("con un documento cargado nunca bloquea, cualquiera sea el monto (DNI como consumidor final, CUIT como inscripto)", async () => {
    const { e, reloj, casos } = await preparar();
    const conDni = await casos.emitirComprobanteManual(
      e.como(reloj.ahora()),
      facturaManual(e, { receptor: DNI, renglones: por("25000000.00") }),
    );
    expect(conDni.ok, JSON.stringify(conDni)).toBe(true);
    const conCuit = await casos.emitirComprobanteManual(
      e.como(reloj.ahora()),
      facturaManual(e, { receptor: receptorInscripto, renglones: por("25000000.00") }),
    );
    expect(conCuit.ok, JSON.stringify(conCuit)).toBe(true);
  });

  it("con documento cargado NO lee el tope (ni siquiera lo consulta); sin documento sí lo lee, una vez", async () => {
    let lecturas = 0;
    const espiado = crearEntornoDeFacturacion(propia.base, 4, (tx) => ({
      ...tx,
      topeDeConsumidorFinal: {
        versiones: () => {
          lecturas += 1;
          return tx.topeDeConsumidorFinal.versiones();
        },
      },
    }));
    try {
      const e = await crearEscenarioDeCasos(dueno, propia.base, { rol: "GERENTE" });
      const reloj = new RelojDePrueba(new Date());
      const casos = casosDeFacturacion(
        espiado,
        { HOMOLOGACION: new EmisionFalsa(), PRODUCCION: new EmisionFalsa() },
        reloj,
      );
      const conDni = await casos.emitirComprobanteManual(
        e.como(reloj.ahora()),
        facturaManual(e, { receptor: DNI, renglones: por("25000000.00") }),
      );
      expect(conDni.ok, JSON.stringify(conDni)).toBe(true);
      expect(lecturas).toBe(0);
      await casos.emitirComprobanteManual(e.como(reloj.ahora()), facturaManual(e));
      expect(lecturas).toBe(1);
    } finally {
      await espiado.cerrar();
    }
  });

  describe("el receptor: documento y condición frente al IVA (brief §5-10)", () => {
    const receptorCon = (
      documento: object,
      condicionIva: string,
      nombre: string | null = "Marta Gómez",
    ) => ({ nombre, documento, condicionIva, domicilio: "Av. Siempreviva 742" }) as never;

    it.each([
      ["CUIT con el dígito verificador mal", { tipo: "CUIT", numero: "20123456789" }],
      ["CUIL con el dígito verificador mal", { tipo: "CUIL", numero: "20123456780" }],
      ["DNI con cero a la izquierda", { tipo: "DNI", numero: "012345678" }],
      ["DNI de 5 cifras", { tipo: "DNI", numero: "12345" }],
      ["DNI de 10 cifras", { tipo: "DNI", numero: "1234567890" }],
      ["pasaporte de 5 caracteres", { tipo: "PASAPORTE", numero: "AB123" }],
      ["pasaporte de 10 caracteres", { tipo: "PASAPORTE", numero: "AB12345678" }],
      ["pasaporte sin una cifra distinta de cero", { tipo: "PASAPORTE", numero: "ABCDEF000" }],
      ["un carácter raro en el DNI", { tipo: "DNI", numero: "1234567<" }],
    ])(
      "%s: RECEPTOR_INVALIDO en el documento, cero filas y la clave libre",
      async (_nombre, documento) => {
        const { e, reloj, casos } = await preparar();
        const antes = await rastro(e);
        const pedido = facturaManual(e, { receptor: receptorCon(documento, "CONSUMIDOR_FINAL") });
        expect(await casos.emitirComprobanteManual(e.como(reloj.ahora()), pedido)).toEqual({
          ok: false,
          error: { codigo: "RECEPTOR_INVALIDO", campo: "documento" },
        });
        expect(await rastro(e)).toEqual(antes);
        // La clave quedó libre: el mismo pedido corregido se emite.
        const corregido = { ...pedido, receptor: DNI };
        expect((await casos.emitirComprobanteManual(e.como(reloj.ahora()), corregido)).ok).toBe(
          true,
        );
      },
    );

    it("CUIL con la condición «Responsable inscripto»: RECEPTOR_INVALIDO_PARA_A (la A exige CUIT), sin escribir", async () => {
      const { e, reloj, casos } = await preparar();
      const antes = await rastro(e);
      const r = await casos.emitirComprobanteManual(
        e.como(reloj.ahora()),
        facturaManual(e, {
          receptor: receptorCon({ tipo: "CUIL", numero: "20123456786" }, "RESPONSABLE_INSCRIPTO"),
        }),
      );
      expect(r).toEqual({ ok: false, error: { codigo: "RECEPTOR_INVALIDO_PARA_A" } });
      expect(await rastro(e)).toEqual(antes);
    });

    it("CUIT con «Responsable inscripto» sale como factura A y NO entra al tope; CUIT o CUIL declarando «Consumidor final» sale como B (el límite: no hay consulta al padrón de ARCA)", async () => {
      const { e, reloj, casos } = await preparar();
      const comoA = await casos.emitirComprobanteManual(
        e.como(reloj.ahora()),
        facturaManual(e, { receptor: receptorInscripto, renglones: por("25000000.00") }),
      );
      expect(comoA.ok && comoA.valor.tipo).toBe("FACTURA_A");
      for (const documento of [
        { tipo: "CUIT", numero: "20123456786" },
        { tipo: "CUIL", numero: "20123456786" },
      ]) {
        const comoB = await casos.emitirComprobanteManual(
          e.como(reloj.ahora()),
          facturaManual(e, { receptor: receptorCon(documento, "CONSUMIDOR_FINAL") }),
        );
        expect(comoB.ok && comoB.valor.tipo, JSON.stringify(documento)).toBe("FACTURA_B");
      }
    });
  });

  it("el rechazo no deja rastro ni consume la clave: reenviar con documento y la MISMA clave da UNA factura", async () => {
    const { e, reloj, casos } = await preparar();
    const clave = facturaManual(e).clave;
    const sinDocumento = facturaManual(e, { clave, renglones: por("12000000.00") });
    const antes = await rastro(e);
    const primera = await casos.emitirComprobanteManual(e.como(reloj.ahora()), sinDocumento);
    expect(primera).toEqual({ ok: false, error: "CONSUMIDOR_FINAL_SOBRE_EL_TOPE" });
    expect(await rastro(e)).toEqual(antes);
    // El mismo pedido bloqueado, repetido: el mismo error y tampoco escribe.
    const repetida = await casos.emitirComprobanteManual(e.como(reloj.ahora()), sinDocumento);
    expect(repetida).toEqual({ ok: false, error: "CONSUMIDOR_FINAL_SOBRE_EL_TOPE" });
    expect(await rastro(e)).toEqual(antes);
    // La clave sigue libre: con el documento cargado se emite UNA vez, aunque se toque dos veces.
    const conDocumento = facturaManual(e, { clave, receptor: DNI, renglones: por("12000000.00") });
    const [a, b] = await Promise.all([
      casos.emitirComprobanteManual(e.como(reloj.ahora()), conDocumento),
      casos.emitirComprobanteManual(e.como(reloj.ahora()), conDocumento),
    ]);
    const resultados = [a, b].filter((r) => r.ok);
    expect(resultados.length, JSON.stringify([a, b])).toBeGreaterThanOrEqual(1);
    expect(await rastro(e)).toEqual({ comprobantes: 1, auditoria: 1, trabajos: 1 });
  });

  it("dos emisiones a la vez con la misma clave, sobre el tope y sin documento: ambas rechazadas y cero filas", async () => {
    for (let ronda = 0; ronda < 5; ronda++) {
      const { e, reloj, casos } = await preparar();
      const pedido = facturaManual(e, { renglones: por("30000000.00") });
      const resultados = await correrEnParalelo(2, () =>
        casos.emitirComprobanteManual(e.como(reloj.ahora()), pedido),
      );
      for (const r of resultados) {
        expect(r.ok, `ronda ${ronda}`).toBe(false);
      }
      expect(await rastro(e)).toEqual({ comprobantes: 0, auditoria: 0, trabajos: 0 });
    }
  });

  it("sin una versión del tope vigente se CIERRA la emisión sin identificar; una con documento no lee el tope y sigue emitiendo", async () => {
    const vacio = crearEntornoDeFacturacion(propia.base, 4, (tx) => ({
      ...tx,
      topeDeConsumidorFinal: { versiones: () => Promise.resolve([]) },
    }));
    try {
      const e = await crearEscenarioDeCasos(dueno, propia.base, { rol: "GERENTE" });
      const reloj = new RelojDePrueba(new Date());
      const casos = casosDeFacturacion(
        vacio,
        { HOMOLOGACION: new EmisionFalsa(), PRODUCCION: new EmisionFalsa() },
        reloj,
      );
      const sinIdentificar = await casos.emitirComprobanteManual(
        e.como(reloj.ahora()),
        facturaManual(e),
      );
      expect(sinIdentificar).toEqual({
        ok: false,
        error: "TOPE_DE_CONSUMIDOR_FINAL_NO_DISPONIBLE",
      });
      expect((await rastro(e)).comprobantes).toBe(0);
      const identificada = await casos.emitirComprobanteManual(
        e.como(reloj.ahora()),
        facturaManual(e, { receptor: DNI }),
      );
      expect(identificada.ok, JSON.stringify(identificada)).toBe(true);
    } finally {
      await vacio.cerrar();
    }
  });

  it("la aplicación lee el tope por columna y no puede escribirlo ni leer la norma (el rol de la aplicación)", async () => {
    const app = new pg.Client({ connectionString: propia.base.app });
    await app.connect();
    try {
      await expect(app.query("select norma from tope_de_consumidor_final")).rejects.toThrow(
        /permission denied/i,
      );
      await expect(
        app.query("insert into tope_de_consumidor_final (numero) values (99)"),
      ).rejects.toThrow(/permission denied/i);
    } finally {
      await app.end();
    }
  });
});

describe.skipIf(base === null)(
  "tope de consumidor final: cambios del tope (otro tope por vez)",
  () => {
    let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
    let dueno: pg.Client;
    let entorno: ReturnType<typeof crearEntornoDeFacturacion>;

    beforeAll(async () => {
      if (base === null) return;
      propia = await crearBaseAparte(base);
      entorno = crearEntornoDeFacturacion(propia.base, 8);
      dueno = new pg.Client({ connectionString: propia.base.dueno });
      await dueno.connect();
    });
    afterAll(async () => {
      await dueno.end();
      await entorno.cerrar();
      await propia.destruir();
    });

    const filas = async <T extends Record<string, unknown>>(texto: string, p: unknown[] = []) =>
      (await dueno.query<T>(texto, p)).rows;

    /** Carga una versión nueva como lo haría la plataforma (por el dueño de la base: la política de la plataforma se prueba en su propio archivo). */
    const cargarTope = (importeEnCentavos: string, vigenteDesde: string, cargadoEn?: Date) =>
      filas(
        `insert into tope_de_consumidor_final (numero, importe_en_centavos, moneda, vigente_desde, norma, cargado_por, motivo, cargado_en)
       select coalesce(max(numero), 0) + 1, $1::bigint, 'ARS', $2::date, 'RG de prueba', 'admin-de-prueba', 'prueba', coalesce($3::timestamptz, now()) from tope_de_consumidor_final`,
        [importeEnCentavos, vigenteDesde, cargadoEn ?? null],
      );

    const hoy = () => {
      const h = hoyEnArgentina(new Date());
      if (!h.ok) throw new Error("no se pudo calcular hoy");
      return h.valor;
    };

    it("repetir una emisión ya hecha da yaExistia aunque el tope haya bajado después (la repetición corre antes que el tope); una nueva sí se frena", async () => {
      const e = await crearEscenarioDeCasos(dueno, propia.base, { rol: "GERENTE" });
      const reloj = new RelojDePrueba(new Date());
      const casos = casosDeFacturacion(
        entorno,
        { HOMOLOGACION: new EmisionFalsa(), PRODUCCION: new EmisionFalsa() },
        reloj,
      );
      const pedido = facturaManual(e, { renglones: por("9000000.00") });
      const primera = await casos.emitirComprobanteManual(e.como(reloj.ahora()), pedido);
      expect(primera.ok, JSON.stringify(primera)).toBe(true);
      // El tope baja a $ 5.000.000 desde hoy: el pedido de $ 9.000.000 ya no pasaría.
      await cargarTope("500000000", hoy());
      const repetida = await casos.emitirComprobanteManual(e.como(reloj.ahora()), pedido);
      expect(repetida.ok, JSON.stringify(repetida)).toBe(true);
      if (primera.ok && repetida.ok) {
        expect(repetida.valor.comprobanteId).toBe(primera.valor.comprobanteId);
        expect(repetida.valor.yaExistia).toBe(true);
      }
      const nueva = await casos.emitirComprobanteManual(
        e.como(reloj.ahora()),
        facturaManual(e, { renglones: por("9000000.00") }),
      );
      expect(nueva).toEqual({ ok: false, error: "CONSUMIDOR_FINAL_SOBRE_EL_TOPE" });
    });

    it("el día que manda es el de Argentina (UTC-3): una versión que arranca mañana rige a partir de las 00:00 de allá, no de las 00:00 UTC", async () => {
      // Todo con fechas FIJAS (ninguna depende del reloj de la máquina ni de la hora a la que corra el CI): el día de Argentina es DIA y «mañana» es el siguiente.
      const DIA = "2026-08-14";
      const MANANA = "2026-08-15";
      // Los datos fiscales nacen vigentes desde una fecha fija anterior a DIA (por omisión nacen «ahora», con el reloj de la base, y una hora cercana a la medianoche UTC los dejaría en el futuro).
      const e = await crearEscenarioDeCasos(dueno, propia.base, {
        rol: "GERENTE",
        vigenteDesde: new Date("2026-01-01T00:00:00.000Z"),
      });
      // La vigente en DIA es la sembrada ($ 10.000.000, desde 01/07/2026): mañana arranca una de $ 1.000.000.
      // Se la carga «el 01/08/2026» (cargado_en fijo): la base no admite cargar un tope con vigencia anterior al día de la carga, y así la prueba no depende del día real.
      await cargarTope("100000000", MANANA, new Date("2026-08-01T12:00:00.000Z"));
      const reloj = new RelojDePrueba(new Date(`${MANANA}T02:30:00.000Z`));
      const casos = casosDeFacturacion(
        entorno,
        { HOMOLOGACION: new EmisionFalsa(), PRODUCCION: new EmisionFalsa() },
        reloj,
      );
      const pedido = () => facturaManual(e, { renglones: por("2000000.00") });
      // Las 23:30 de Argentina de DIA son las 02:30 UTC de MANANA: el día UTC ya es MANANA, el de Argentina todavía es DIA.
      expect(hoyEnArgentina(reloj.ahora())).toEqual({ ok: true, valor: DIA });
      const antesDeMedianoche = await casos.emitirComprobanteManual(
        e.como(reloj.ahora()),
        pedido(),
      );
      expect(antesDeMedianoche.ok, JSON.stringify(antesDeMedianoche)).toBe(true);
      // A las 00:30 de Argentina de MANANA (03:30 UTC) ya rige el de $ 1.000.000: el mismo pedido se frena.
      reloj.actual = new Date(`${MANANA}T03:30:00.000Z`);
      expect(hoyEnArgentina(reloj.ahora())).toEqual({ ok: true, valor: MANANA });
      const despues = await casos.emitirComprobanteManual(e.como(reloj.ahora()), pedido());
      expect(despues).toEqual({ ok: false, error: "CONSUMIDOR_FINAL_SOBRE_EL_TOPE" });
    });

    it("cambiar el tope a la vez que se emite: cada emisión usa UNA versión completa (pasa con la vieja o se frena con la nueva), nunca un estado a medias", async () => {
      for (let ronda = 0; ronda < 5; ronda++) {
        const e = await crearEscenarioDeCasos(dueno, propia.base, { rol: "GERENTE" });
        const reloj = new RelojDePrueba(new Date());
        const casos = casosDeFacturacion(
          entorno,
          { HOMOLOGACION: new EmisionFalsa(), PRODUCCION: new EmisionFalsa() },
          reloj,
        );
        // Un tope tan bajo que cualquier factura de $ 1.000 se frena, cargado a la vez que la emisión.
        const [emision] = await Promise.all([
          casos.emitirComprobanteManual(
            e.como(reloj.ahora()),
            facturaManual(e, { renglones: por("1000.00") }),
          ),
          cargarTope("10000", hoy()),
        ]);
        const comprobantes = await filas("select 1 from comprobante where empresa_id = $1", [
          e.empresa,
        ]);
        if (emision.ok) {
          expect(comprobantes, `ronda ${ronda}`).toHaveLength(1);
        } else {
          expect(emision.error, `ronda ${ronda}`).toBe("CONSUMIDOR_FINAL_SOBRE_EL_TOPE");
          expect(comprobantes, `ronda ${ronda}`).toHaveLength(0);
        }
      }
    });
  },
);

describe.skipIf(base === null)(
  "tope de consumidor final: versiones anuladas (otro tope por vez)",
  () => {
    let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
    let dueno: pg.Client;
    let entorno: ReturnType<typeof crearEntornoDeFacturacion>;

    beforeAll(async () => {
      if (base === null) return;
      propia = await crearBaseAparte(base);
      entorno = crearEntornoDeFacturacion(propia.base, 8);
      dueno = new pg.Client({ connectionString: propia.base.dueno });
      await dueno.connect();
    });
    afterAll(async () => {
      await dueno.end();
      await entorno.cerrar();
      await propia.destruir();
    });

    /** La fila espejo que anula la versión `numero` (repite sus datos, como lo exige la base). */
    const anular = (numero: number) =>
      dueno.query(
        `insert into tope_de_consumidor_final (numero, importe_en_centavos, moneda, vigente_desde, norma, cargado_por, motivo, anula_a)
       select (select max(numero) from tope_de_consumidor_final) + 1, importe_en_centavos, moneda, vigente_desde, norma, 'admin-de-prueba', 'se cargó mal', numero
         from tope_de_consumidor_final where numero = $1`,
        [numero],
      );
    const cargarHoy = (importeEnCentavos: string) =>
      dueno.query(
        `insert into tope_de_consumidor_final (numero, importe_en_centavos, moneda, vigente_desde, norma, cargado_por, motivo)
       select max(numero) + 1, $1::bigint, 'ARS', (now() at time zone 'America/Argentina/Buenos_Aires')::date, 'RG de prueba', 'admin-de-prueba', 'prueba' from tope_de_consumidor_final`,
        [importeEnCentavos],
      );

    async function preparar() {
      const e = await crearEscenarioDeCasos(dueno, propia.base, { rol: "GERENTE" });
      const reloj = new RelojDePrueba(new Date());
      const casos = casosDeFacturacion(
        entorno,
        { HOMOLOGACION: new EmisionFalsa(), PRODUCCION: new EmisionFalsa() },
        reloj,
      );
      return { e, reloj, casos };
    }

    it("la fila espejo no rige y la anulada tampoco: cargar la versión 3 la hace regir; anularla devuelve la 2; anular la 2 devuelve la 1; anular la 1 sembrada sin otra CIERRA (no hay tope: falla cerrado y no escribe)", async () => {
      const { e, reloj, casos } = await preparar();
      const nueve = () => facturaManual(e, { renglones: por("9000000.00") });
      const emitir = (pedido = nueve()) =>
        casos.emitirComprobanteManual(e.como(reloj.ahora()), pedido);
      // Rige la versión 2 sembrada ($ 10.000.000, desde el 01/07/2026): $ 9.000.000 pasa.
      expect((await emitir()).ok).toBe(true);
      // La versión 3 ($ 5.000.000, desde hoy): ahora $ 9.000.000 se frena.
      await cargarHoy("500000000");
      expect(await emitir()).toEqual({ ok: false, error: "CONSUMIDOR_FINAL_SOBRE_EL_TOPE" });
      // Se anula la versión 3 (fila espejo): la 3 no rige y la espejo tampoco; vuelve la 2.
      await anular(3);
      expect((await emitir()).ok).toBe(true);
      // Se anula también la 2: vuelve la 1.
      await anular(2);
      expect((await emitir()).ok).toBe(true);
      // Se anula la versión 1 sembrada sin cargar otra: no hay versión vigente, se cierra y NO se escribe nada.
      await anular(1);
      const antes = await dueno.query("select 1 from comprobante where empresa_id = $1", [
        e.empresa,
      ]);
      expect(await emitir()).toEqual({
        ok: false,
        error: "TOPE_DE_CONSUMIDOR_FINAL_NO_DISPONIBLE",
      });
      expect(
        (await dueno.query("select 1 from comprobante where empresa_id = $1", [e.empresa]))
          .rowCount,
      ).toBe(antes.rowCount);
      // Una factura con documento no necesita el tope: sigue emitiéndose.
      const conDocumento = await emitir(
        facturaManual(e, { receptor: DNI, renglones: por("9000000.00") }),
      );
      expect(conDocumento.ok, JSON.stringify(conDocumento)).toBe(true);
    });
  },
);
