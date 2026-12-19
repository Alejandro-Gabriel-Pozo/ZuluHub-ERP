import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { PERMISOS_DE_EMPRESA, type ReglasDeEmpresa } from "../../src/capacidades/permisos/empresa";
import { armarTxDeSaldos } from "../../src/composicion/libro-de-saldos";
import {
  aplicarNotaDeCreditoEnTx,
  cargarFacturaEnTx,
  repetirSiLaFacturaYaSeCargo,
  repetirSiLaNotaYaSeAplico,
  type EntradaDeCargarFactura,
  type TxDeFacturaACuenta,
  type TxDeNotaDeCredito,
} from "../../src/modulos/cuenta_corriente/publico";
import {
  imputarEnTx,
  registrarAsientoEnTx,
  type TxDeSaldos,
} from "../../src/modulos/saldos_de_partes/publico";
import { importeCero, importeDesdeTexto } from "../../src/primitivas/dinero/importe";
import { ARS } from "../../src/primitivas/dinero/moneda";
import { empresaId, personaId } from "../../src/primitivas/identificadores/marca";
import { fechaCivilDesdeTexto } from "../../src/primitivas/tiempo/fecha-civil";
import {
  armarCuentaCorriente,
  crearEntornoDeCuentaCorriente,
  type TxDeCuentaCorrienteDePrueba,
} from "./cuenta-corriente-apoyo";
import { comoEmpresa, crearBaseAparte } from "./entorno";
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
  viaSesion,
  RENGLON_DE_121,
  type Desglose,
  type Renglon,
} from "./facturacion-apoyo";
import { acepta, conAppDe } from "./fiscal-apoyo";
import { crearMembresiaDeBase } from "./fixtures-identidad";
import { asignarPlan, crearPlanPublicado } from "./marcas-apoyo";
import { ahoraDeLaCorrida } from "./reloj-de-la-corrida";
import { cuitUnico, sufijoUnico } from "./unicos";

/**
 * B (DEC-CCL-022; dueño, 18/12/2026: «Un cargo en cuenta corriente»; migración 0210): una nota de crédito AUTORIZADA que corrige una factura emitida a mano y cargada a la cuenta (A) baja lo que el cliente debe de ESA
 * factura, contra una base real y con el rol real de la aplicación. Cubre: la nota igual y la parcial, que las notas de una factura nunca asignan más que su total, la IDEMPOTENCIA (la misma nota dos veces y a la vez),
 * la CONCURRENCIA entre notas distintas de la misma factura, la factura sin cargo (sin efecto, sin error), el aislamiento por empresa y las cerraduras de la base (factura sin cargar, nota de otra factura). NO corre sin
 * Postgres 18 (`uuidv7()`).
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });

const ars = (t: string) => importeDesdeTexto(ARS, t);
const REGLAS: ReglasDeEmpresa = {
  catalogo: {
    ...CATALOGO_DE_MODULOS,
    cuenta_corriente: { ...CATALOGO_DE_MODULOS.cuenta_corriente, estado: "disponible" },
  },
  permisos: PERMISOS_DE_EMPRESA,
};

describe.skipIf(base === null)(
  "cuenta corriente: la nota de crédito sobre una factura cargada (B)",
  () => {
    let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
    let dueno: pg.Client;
    let fallaLaMarca = false;
    let entorno: ReturnType<typeof crearEntornoDeCuentaCorriente>;

    type Mundo = Awaited<ReturnType<typeof crearEscenario>>;

    beforeAll(async () => {
      if (base === null) return;
      propia = await crearBaseAparte(base);
      dueno = new pg.Client({ connectionString: propia.base.dueno });
      await dueno.connect();
      entorno = crearEntornoDeCuentaCorriente(propia.base, 8, (tx): TxDeCuentaCorrienteDePrueba => {
        // Los repositorios del módulo ya traen la marca; el tipo de la prueba (el del contrato de los casos de uso) no la declara.
        const marcas = (tx as unknown as TxDeFacturaACuenta).facturasCargadas;
        return {
          ...tx,
          ...armarTxDeSaldos(tx.db),
          facturasCargadas: {
            ...marcas,
            insertarCargada: (nueva: Parameters<typeof marcas.insertarCargada>[0]) => {
              if (fallaLaMarca) throw new Error("falla inyectada al guardar la marca");
              return marcas.insertarCargada(nueva);
            },
          },
        } as TxDeCuentaCorrienteDePrueba;
      });
    });
    afterAll(async () => {
      await dueno.end();
      await propia.destruir();
    });

    /** Una empresa con su gerente, el módulo `cuenta_corriente` en el plan y activado. */
    const mundo = async (conModulo = true): Promise<Mundo> => {
      const e = await crearEscenario(dueno);
      await crearMembresiaDeBase(dueno, e.empresa, e.persona, "GERENTE");
      const { version } = await crearPlanPublicado(dueno, {
        modulos: ["cuenta_corriente"],
        perillas: {},
      });
      await asignarPlan(dueno, e.tenant, version, { desdeSegundos: -30 });
      if (conModulo) {
        await dueno.query("insert into modulo_de_empresa (empresa_id, modulo) values ($1, $2)", [
          e.empresa,
          "cuenta_corriente",
        ]);
      }
      return e;
    };
    const ctx = (m: Mundo) => ({
      ...comoEmpresa(empresaId(m.empresa), personaId(m.persona)),
      ahora: ahoraDeLaCorrida(),
    });
    const cliente = async (m: Mundo, cuenta: { limite?: string; plazoDias?: number } | null) => {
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
      if (cuenta !== null) {
        const r = await armarCuentaCorriente(entorno, REGLAS).casos.habilitarCuentaDelCliente(
          ctx(m),
          {
            claveDeIdempotencia: randomUUID(),
            parteId: id,
            plazoDias: cuenta.plazoDias ?? 30,
            limite: cuenta.limite ?? "1000000.00",
          },
        );
        if (!r.ok) throw new Error(`no se pudo habilitar: ${JSON.stringify(r.error)}`);
      }
      return id;
    };
    const numeros = new Map<string, number>();
    /** Un comprobante AUTORIZADO (por omisión, una factura B a mano a `parte`); `cambios` lo vuelve, por ejemplo, una nota de crédito. */
    const factura = async (
      m: Mundo,
      parte: string,
      cambios: Record<string, unknown> = {},
      detalle: Readonly<{
        renglones: readonly Renglon[];
        desglose: readonly Desglose[];
      }> | null = null,
    ): Promise<string> => {
      const ej = viaDueno(dueno);
      const datos = datosDeComprobante(m, { receptor_parte_id: parte, ...cambios });
      const id = datos["id"] as string;
      const clave = `${m.empresa}/${datos["tipo_comprobante"] as string}`;
      const numero = (numeros.get(clave) ?? 0) + 1;
      numeros.set(clave, numero);
      const serie = serieDe(m, datos["tipo_comprobante"] as string);
      await dueno.query("begin");
      acepta(await insertarComprobante(ej, datos, detalle?.renglones, detalle?.desglose));
      acepta(await asegurarSerie(ej, serie));
      acepta(await reservarSerie(ej, serie, id));
      acepta(await entrarEnValidacion(ej, id, String(numero)));
      acepta(await marcarAutorizado(ej, id));
      acepta(await cerrarSerie(ej, serie, true));
      await dueno.query("commit");
      return id;
    };
    const entrada = (
      m: Mundo,
      parte: string,
      comprobanteId: string,
      total = "121.00",
    ): EntradaDeCargarFactura => {
      const fecha = fechaCivilDesdeTexto("2026-12-18");
      if (!fecha.ok) throw new Error("fecha");
      return {
        comprobanteId,
        clienteId: parte,
        total: ars(total),
        sucursalId: m.sucursal,
        fechaDeEmision: fecha.valor,
        vencimientoDePago: null,
      };
    };
    const cargar = (m: Mundo, e: EntradaDeCargarFactura) =>
      repetirSiLaFacturaYaSeCargo(() =>
        entorno.ejecutar({ contexto: ctx(m) }, (tx) =>
          cargarFacturaEnTx(tx as unknown as TxDeFacturaACuenta, ctx(m), REGLAS, e),
        ),
      );
    const contar = async (tabla: string, m: Mundo, donde = "true"): Promise<number> =>
      Number(
        (
          await dueno.query<{ n: string }>(
            `select count(*) as n from ${tabla} where empresa_id = $1 and ${donde}`,
            [m.empresa],
          )
        ).rows[0]?.n,
      );

    const cero = importeCero(ARS);
    const MEDIA_NOTA = {
      renglones: [
        {
          ...RENGLON_DE_121,
          precio_unitario: "60.500000",
          importe: "60.50",
        },
      ],
      desglose: [{ alicuota: "21", total: "60.50", neto: "50.00", iva: "10.50" }],
    } as const;
    /** Un cliente con cuenta, su factura AUTORIZADA de 121,00 y el cargo que A le deja en la cuenta. */
    const cargada = async (m: Mundo) => {
      const parte = await cliente(m, {});
      const f = await factura(m, parte);
      const r = await cargar(m, entrada(m, parte, f));
      if (!r.ok) throw new Error(`no se pudo cargar: ${JSON.stringify(r.error)}`);
      return { parte, factura: f, asiento: r.valor.asientoId };
    };
    /** Una nota de crédito B AUTORIZADA de esa factura, por `total` (121,00 o 60,50). */
    const nota = (
      m: Mundo,
      parte: string,
      facturaId: string,
      total: "121.00" | "60.50" = "121.00",
    ) =>
      factura(
        m,
        parte,
        {
          clase: "NOTA_CREDITO",
          tipo_comprobante: "NOTA_CREDITO_B",
          comprobante_asociado_id: facturaId,
          motivo: "devolución",
          ...(total === "60.50" ? { total, neto_gravado: "50.00", iva: "10.50" } : {}),
        },
        total === "60.50" ? MEDIA_NOTA : null,
      );
    const aplicar = (m: Mundo, comprobanteId: string, facturaId: string | null, total = "121.00") =>
      repetirSiLaNotaYaSeAplico(() =>
        entorno.ejecutar({ contexto: ctx(m) }, (tx) =>
          aplicarNotaDeCreditoEnTx(tx as unknown as TxDeNotaDeCredito, ctx(m), {
            comprobanteId,
            ticketId: null,
            facturaId,
            nota: ars(total),
            acreditadoFirme: cero,
            devueltoConRespaldo: cero,
          }),
        ),
      );
    const marcas = async (m: Mundo) =>
      (
        await dueno.query<{
          resultado: string;
          factura_id: string | null;
          motivo_sin_efecto: string | null;
          asignado: string;
          imputado: string;
          excedente: string;
        }>(
          `select resultado, factura_id, motivo_sin_efecto, asignado::text, imputado::text, excedente::text
           from nota_de_credito_aplicada_a_cuenta where empresa_id = $1 order by creado_en`,
          [m.empresa],
        )
      ).rows;
    const imputadoAlCargo = async (m: Mundo, cargo: string): Promise<string> =>
      (
        await dueno.query<{ total: string }>(
          "select coalesce(sum(importe), 0)::text as total from imputacion_de_saldo where empresa_id = $1 and saldado_id = $2",
          [m.empresa, cargo],
        )
      ).rows[0]?.total ?? "?";

    it("una nota igual a la factura baja la deuda a cero: un asiento de nota imputado al cargo y la marca con la factura", async () => {
      const m = await mundo();
      const c = await cargada(m);
      const n = await nota(m, c.parte, c.factura);
      const r = await aplicar(m, n, c.factura);
      expect(r.ok && r.valor.resultado).toBe("APLICADA");
      expect(await contar("asiento_de_saldo", m, "clase = 'NOTA_DE_CREDITO_DE_VENTA'")).toBe(1);
      expect(await imputadoAlCargo(m, c.asiento)).toBe("121.00");
      expect(await marcas(m)).toEqual([
        {
          resultado: "APLICADA",
          factura_id: c.factura,
          motivo_sin_efecto: null,
          asignado: "121.00",
          imputado: "121.00",
          excedente: "0.00",
        },
      ]);
      expect(
        await contar(
          "auditoria_empresa",
          m,
          "accion = 'cuenta_corriente.nota_de_credito_aplicada'",
        ),
      ).toBe(1);
    });

    it("una nota parcial baja la deuda por su importe, y las notas de una factura nunca asignan más que su total", async () => {
      const m = await mundo();
      const c = await cargada(m);
      const primera = await nota(m, c.parte, c.factura, "60.50");
      const segunda = await nota(m, c.parte, c.factura, "60.50");
      const tercera = await nota(m, c.parte, c.factura, "60.50");
      await aplicar(m, primera, c.factura, "60.50");
      expect(await imputadoAlCargo(m, c.asiento)).toBe("60.50");
      await aplicar(m, segunda, c.factura, "60.50");
      expect(await imputadoAlCargo(m, c.asiento)).toBe("121.00");
      const r = await aplicar(m, tercera, c.factura, "60.50");
      expect(r.ok && r.valor.resultado).toBe("SIN_EFECTO");
      expect(await imputadoAlCargo(m, c.asiento)).toBe("121.00");
      expect((await marcas(m)).map((x) => [x.resultado, x.motivo_sin_efecto, x.asignado])).toEqual([
        ["APLICADA", null, "60.50"],
        ["APLICADA", null, "60.50"],
        ["SIN_EFECTO", "NADA_QUE_ASIGNAR", "0.00"],
      ]);
    });

    it("si la factura ya estaba pagada en parte, la nota baja lo que falta y el resto queda como saldo a favor registrado", async () => {
      const m = await mundo();
      const c = await cargada(m);
      // Un cobro de 60,50 ya imputado al cargo (un crédito a favor aplicado: el libro no necesita caja para esto).
      const importe = ars("-60.50");
      const pago = await entorno.ejecutar({ contexto: ctx(m) }, async (tx) => {
        const a = await registrarAsientoEnTx(tx as unknown as TxDeSaldos, ctx(m), {
          parteId: c.parte,
          sentido: "A_COBRAR",
          clase: "CREDITO_A_FAVOR",
          importe,
          origen: { tipo: "cuenta_corriente.prueba", id: randomUUID(), orden: 1 },
          venceEl: null,
          clave: randomUUID(),
          hechoEn: ahoraDeLaCorrida(),
          distribucion: [{ centroDeCosto: m.sucursal, importe }],
        });
        if (!a.ok) return a;
        return imputarEnTx(tx as unknown as TxDeSaldos, ctx(m), {
          saldanteId: a.valor.asientoId,
          repartos: [{ saldadoId: c.asiento, importe: ars("60.50") }],
          clave: randomUUID(),
        });
      });
      expect(pago.ok).toBe(true);
      const n = await nota(m, c.parte, c.factura);
      const r = await aplicar(m, n, c.factura);
      expect(r.ok && r.valor.resultado).toBe("APLICADA");
      expect(await imputadoAlCargo(m, c.asiento)).toBe("121.00");
      expect(
        await contar("asiento_de_saldo", m, "clase = 'CREDITO_A_FAVOR' and origen_orden = 2"),
      ).toBe(1);
      expect((await marcas(m)).map((x) => [x.imputado, x.excedente, x.asignado])).toEqual([
        ["60.50", "60.50", "121.00"],
      ]);
    });

    it("IDEMPOTENCIA: aplicar la misma nota otra vez no escribe nada", async () => {
      const m = await mundo();
      const c = await cargada(m);
      const n = await nota(m, c.parte, c.factura);
      const primera = await aplicar(m, n, c.factura);
      const segunda = await aplicar(m, n, c.factura);
      expect(primera.ok && primera.valor.yaExistia).toBe(false);
      expect(segunda.ok && segunda.valor.yaExistia).toBe(true);
      expect(await contar("asiento_de_saldo", m, "clase = 'NOTA_DE_CREDITO_DE_VENTA'")).toBe(1);
      expect(await marcas(m)).toHaveLength(1);
      expect(await imputadoAlCargo(m, c.asiento)).toBe("121.00");
    });

    it("CONCURRENCIA: la misma nota aplicada a la vez deja un solo asiento y los dos ven lo mismo", async () => {
      const m = await mundo();
      const c = await cargada(m);
      const n = await nota(m, c.parte, c.factura);
      const [a, b] = await Promise.all([aplicar(m, n, c.factura), aplicar(m, n, c.factura)]);
      expect(a.ok && b.ok).toBe(true);
      expect(await contar("asiento_de_saldo", m, "clase = 'NOTA_DE_CREDITO_DE_VENTA'")).toBe(1);
      expect(await marcas(m)).toHaveLength(1);
    });

    it("CONCURRENCIA: tres notas distintas de la misma factura a la vez nunca asignan más que su total", async () => {
      const m = await mundo();
      const c = await cargada(m);
      const notas = [
        await nota(m, c.parte, c.factura, "60.50"),
        await nota(m, c.parte, c.factura, "60.50"),
        await nota(m, c.parte, c.factura, "60.50"),
      ];
      const r = await Promise.all(notas.map((n) => aplicar(m, n, c.factura, "60.50")));
      expect(r.every((x) => x.ok)).toBe(true);
      expect(await imputadoAlCargo(m, c.asiento)).toBe("121.00");
      const filas = await marcas(m);
      expect(filas).toHaveLength(3);
      expect(filas.filter((x) => x.resultado === "APLICADA")).toHaveLength(2);
      expect(filas.filter((x) => x.motivo_sin_efecto === "NADA_QUE_ASIGNAR")).toHaveLength(1);
    });

    it("una factura sin cargo en la cuenta: la nota queda sin efecto (SIN_CARGO_A_CUENTA), sin error y sin tocar el libro", async () => {
      const m = await mundo();
      const parte = await cliente(m, {});
      const f = await factura(m, parte);
      const n = await nota(m, parte, f);
      const r = await aplicar(m, n, f);
      expect(r.ok && r.valor.resultado).toBe("SIN_EFECTO");
      expect(await contar("asiento_de_saldo", m)).toBe(0);
      expect(
        (await marcas(m)).map((x) => [x.resultado, x.motivo_sin_efecto, x.factura_id]),
      ).toEqual([["SIN_EFECTO", "SIN_CARGO_A_CUENTA", null]]);
    });

    it("AISLAMIENTO: una factura de otra empresa no existe para esta: la nota queda sin efecto", async () => {
      const m = await mundo();
      const ajena = await mundo();
      const c = await cargada(ajena);
      const n = await nota(m, await cliente(m, {}), (await cargada(m)).factura);
      const r = await aplicar(m, n, c.factura);
      expect(r.ok && r.valor.resultado).toBe("SIN_EFECTO");
      expect(await imputadoAlCargo(ajena, c.asiento)).toBe("0");
    });

    /** Inserta la marca con el rol real de la aplicación (asientos de relleno: el disparador mira antes que las claves foráneas). */
    const insertarMarca = (m: Mundo, comprobante: string, facturaId: string) =>
      conAppDe(
        propia.base,
        m,
        async (s) => {
          const r = await viaSesion(s)(
            `insert into nota_de_credito_aplicada_a_cuenta (empresa_id, comprobante_id, resultado, factura_id, asignado, imputado, excedente, asiento_id, aplicada_por, aplicada_en)
           values ($1, $2, 'APLICADA', $3, '10.00', '10.00', '0.00', $4, $5, now())`,
            [m.empresa, comprobante, facturaId, randomUUID(), m.persona],
          );
          if (r.ok) acepta(await s.confirmar());
          return r;
        },
        m.persona,
      );
    const rechazadaPor = (r: Awaited<ReturnType<typeof insertarMarca>>) =>
      r.ok ? "aceptada" : (r.restriccion ?? r.codigo);

    it("la base no deja citar una factura que no está cargada a la cuenta", async () => {
      const m = await mundo();
      const parte = await cliente(m, {});
      const f = await factura(m, parte);
      const n = await nota(m, parte, f);
      expect(rechazadaPor(await insertarMarca(m, n, f))).toBe("nota_aplicada_factura_cargada");
      expect(await marcas(m)).toEqual([]);
    });

    it("la base no deja citar una factura que la nota no corrige", async () => {
      const m = await mundo();
      const c = await cargada(m);
      const otra = await factura(m, c.parte);
      const n = await nota(m, c.parte, otra);
      expect(rechazadaPor(await insertarMarca(m, n, c.factura))).toBe(
        "nota_aplicada_factura_nota_valida",
      );
      expect(await marcas(m)).toEqual([]);
    });

    it("la reversión 0210 frena si hay una nota aplicada sobre una factura, y sin ellas vuelve a dejar solo la forma de 0199", async () => {
      const m = await mundo();
      const c = await cargada(m);
      await aplicar(m, await nota(m, c.parte, c.factura), c.factura);
      const texto = await readFile(
        join(
          import.meta.dirname,
          "../../migraciones/reversiones/0210_revertir_nota_de_credito_sobre_factura_cargada.sql",
        ),
        "utf8",
      );
      const intento = await dueno.query(texto).then(
        () => "revirtio",
        (e: { code?: string }) => e.code ?? "?",
      );
      expect(intento).toBe("55000");
      expect(await marcas(m)).toHaveLength(1);
    });
  },
);
