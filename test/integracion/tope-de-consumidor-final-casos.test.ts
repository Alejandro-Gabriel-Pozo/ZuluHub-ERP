import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import {
  crearAuditoriaDePlataformaDePostgres,
  type AuditoriaDePlataformaDb,
} from "../../src/adaptadores/postgres/auditoria-de-plataforma";
import {
  crearAutorizacionDePlataformaDePostgres,
  type AutorizacionDePlataformaDb,
} from "../../src/adaptadores/postgres/autorizacion-de-plataforma";
import {
  crearIdempotenciaDePostgres,
  type IdempotenciaDb,
} from "../../src/adaptadores/postgres/idempotencia";
import {
  crearTransacciones,
  type TransaccionesDePostgres,
} from "../../src/adaptadores/postgres/transacciones";
import { REGLAS_DE_PLATAFORMA } from "../../src/capacidades/permisos/plataforma";
import { crearRepositorioDelTope, type TopesDb } from "../../src/modulos/fiscal/publico";
import {
  crearCasosDeUsoDelTope,
  type CasosDeUsoDelTope,
} from "../../src/plataforma/casos-de-uso/casos-del-tope";
import type { TxDelTope } from "../../src/plataforma/casos-de-uso/cargar-tope-de-consumidor-final";
import { sumarDiasCiviles } from "../../src/primitivas/tiempo/fecha-civil";
import { hoyEnArgentina } from "../../src/primitivas/tiempo/fecha-civil-hasta-hoy";
import { correrEnParalelo, perdedorAceptable } from "./concurrencia-apoyo";
import { crearBaseAparte } from "./entorno";
import {
  auditoriaDePlataformaDe,
  clave,
  comoAdminAhora,
  comoSoporteAhora,
  exito,
  falla,
} from "./marcas-y-planes-apoyo";

/**
 * Cargar y anular versiones del tope de consumidor final contra Postgres real (PR-VFCP-TOPE-CF, DEC-FIS-001): solo ADMIN, no retroactivo, de solo inserción con
 * quién, cuándo, motivo y norma; la anulación con una fila espejo; la idempotencia por clave; dos cargas a la vez con claves distintas (números distintos y
 * consecutivos) y la auditoría de plataforma en la misma transacción. Base propia: la tabla es global y solo crece.
 */

const base = inject("baseDePruebas");

describe.skipIf(base === null)("tope de consumidor final: la carga de la plataforma", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let dueno: pg.Client;
  let entorno: TransaccionesDePostgres<TxDelTope>;
  let casos: CasosDeUsoDelTope;
  /** Cuando está puesto, la auditoría lanza: prueba que la fila y su constancia son UNA transacción. */
  let fallaEnLaAuditoria = false;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    entorno = crearTransacciones<TxDelTope>({
      urls: {
        OPERATIVO: propia.base.app,
        GRUPO: propia.base.grupo,
        PLATAFORMA: propia.base.plataforma,
        TRABAJOS: propia.base.trabajos,
      },
      armar: (db, contexto) => {
        const auditoria = crearAuditoriaDePlataformaDePostgres(
          db.withTables<AuditoriaDePlataformaDb>(),
          contexto,
        );
        return {
          tope: crearRepositorioDelTope(db.withTables<TopesDb>()),
          autorizacionDePlataforma: crearAutorizacionDePlataformaDePostgres(
            db.withTables<AutorizacionDePlataformaDb>(),
          ),
          auditoriaDePlataforma: {
            registrar: async (registro) => {
              if (fallaEnLaAuditoria) throw new Error("falla inyectada en la auditoría");
              await auditoria.registrar(registro);
            },
          },
          idempotencia: crearIdempotenciaDePostgres(db.withTables<IdempotenciaDb>(), contexto),
        };
      },
      maximoDeConexiones: 6,
      clave: propia.base.clave,
    });
    casos = crearCasosDeUsoDelTope({ transacciones: entorno, reglas: REGLAS_DE_PLATAFORMA });
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await propia.destruir();
  });

  const hoy = () => {
    const h = hoyEnArgentina(new Date());
    if (!h.ok) throw new Error("no se pudo calcular hoy");
    return h.valor;
  };
  const dias = (n: number) => {
    const f = sumarDiasCiviles(hoy(), n);
    if (!f.ok) throw new Error("fecha inválida");
    return f.valor;
  };

  const cargar = (
    cambios: Partial<{
      claveDeIdempotencia: string;
      motivo: string;
      monto: string;
      vigenteDesde: string;
      norma: string;
    }> = {},
  ) =>
    casos.cargarTopeDeConsumidorFinal(comoAdminAhora(), {
      claveDeIdempotencia: cambios.claveDeIdempotencia ?? clave(),
      motivo: cambios.motivo ?? "Nueva resolución general",
      importe: { moneda: "ARS", monto: cambios.monto ?? "12000000.00" },
      vigenteDesde: cambios.vigenteDesde ?? dias(1),
      norma: cambios.norma ?? "RG 6000/2026",
    });
  const anular = (anulaA: number, claveDeIdempotencia = clave()) =>
    casos.cargarTopeDeConsumidorFinal(comoAdminAhora(), {
      claveDeIdempotencia,
      motivo: "Se cargó mal",
      anulaA,
    });

  const versiones = async () =>
    (
      await dueno.query<{
        numero: number;
        importe: string;
        vigente_desde: string;
        norma: string;
        cargado_por: string | null;
        motivo: string | null;
        anula_a: number | null;
      }>(
        `select numero, importe_en_centavos::text as importe, to_char(vigente_desde, 'YYYY-MM-DD') as vigente_desde, norma, cargado_por, motivo, anula_a
         from tope_de_consumidor_final order by numero`,
      )
    ).rows;

  it("solo un ADMIN puede: SOPORTE y quien no es administrador reciben SIN_PERMISO y no se escribe nada", async () => {
    const antes = (await versiones()).length;
    const soporte = await casos.cargarTopeDeConsumidorFinal(comoSoporteAhora(), {
      claveDeIdempotencia: clave(),
      motivo: "x",
      importe: { moneda: "ARS", monto: "1.00" },
      vigenteDesde: dias(1),
      norma: "n",
    });
    expect(falla(soporte)).toBe("SIN_PERMISO");
    expect((await versiones()).length).toBe(antes);
  });

  it("carga una versión: queda con número, quién (el administrador de la sesión), cuándo, motivo y norma, y deja la constancia de plataforma", async () => {
    const hecha = exito(await cargar({ monto: "12000000.00", vigenteDesde: dias(1) }));
    expect(hecha).toMatchObject({ repetida: false });
    const v = (await versiones()).find((f) => f.numero === hecha.numero);
    expect(v).toMatchObject({
      importe: "1200000000",
      vigente_desde: dias(1),
      norma: "RG 6000/2026",
      motivo: "Nueva resolución general",
      anula_a: null,
    });
    expect(v?.cargado_por).not.toBeNull();
    const auditoria = await auditoriaDePlataformaDe(
      dueno,
      "tope_de_consumidor_final",
      String(hecha.numero),
    );
    expect(auditoria).toHaveLength(1);
    expect(auditoria[0]).toMatchObject({ accion: "TOPE_DE_CONSUMIDOR_FINAL_CARGADO" });
  });

  it("no es retroactivo: una vigencia anterior a hoy se rechaza y no escribe", async () => {
    const antes = (await versiones()).length;
    expect(falla(await cargar({ vigenteDesde: dias(-1) }))).toBe("VIGENCIA_RETROACTIVA");
    expect((await versiones()).length).toBe(antes);
  });

  it.each([
    ["importe cero", { monto: "0.00" }, "IMPORTE_INVALIDO"],
    ["importe negativo", { monto: "-5.00" }, "IMPORTE_INVALIDO"],
    ["importe que no es un decimal", { monto: "abc" }, "IMPORTE_INVALIDO"],
    ["vigencia que no es una fecha", { vigenteDesde: "mañana" }, "VIGENCIA_INVALIDA"],
    ["norma vacía", { norma: "  " }, "NORMA_OBLIGATORIA"],
    ["motivo vacío", { motivo: "   " }, "MOTIVO_OBLIGATORIO"],
    ["motivo demasiado largo", { motivo: "m".repeat(501) }, "MOTIVO_INVALIDO"],
    [
      "motivo con un carácter que no está en la lista",
      { motivo: "con <etiqueta>" },
      "MOTIVO_INVALIDO",
    ],
    ["norma con un carácter que no está en la lista", { norma: "RG <1>" }, "NORMA_INVALIDA"],
    ["norma demasiado larga", { norma: "N".repeat(101) }, "NORMA_INVALIDA"],
  ] as const)("rechaza %s y no escribe", async (_nombre, cambios, error) => {
    const antes = (await versiones()).length;
    expect(falla(await cargar(cambios))).toBe(error);
    expect((await versiones()).length).toBe(antes);
  });

  it("rechaza una moneda que no es ARS", async () => {
    const r = await casos.cargarTopeDeConsumidorFinal(comoAdminAhora(), {
      claveDeIdempotencia: clave(),
      motivo: "x",
      importe: { moneda: "USD", monto: "100.00" },
      vigenteDesde: dias(1),
      norma: "n",
    });
    expect(falla(r)).toBe("MONEDA_INVALIDA");
  });

  it("idempotencia: repetir la misma clave y el mismo pedido no agrega otra versión ni audita de nuevo; con otro contenido es CLAVE_REUTILIZADA", async () => {
    const claveDeIdempotencia = clave();
    const primera = exito(await cargar({ claveDeIdempotencia, monto: "13000000.00" }));
    const antes = (await versiones()).length;
    const repetida = exito(await cargar({ claveDeIdempotencia, monto: "13000000.00" }));
    expect(repetida).toEqual({ numero: primera.numero, repetida: true });
    expect((await versiones()).length).toBe(antes);
    expect(
      await auditoriaDePlataformaDe(dueno, "tope_de_consumidor_final", String(primera.numero)),
    ).toHaveLength(1);
    expect(falla(await cargar({ claveDeIdempotencia, monto: "14000000.00" }))).toBe(
      "CLAVE_REUTILIZADA",
    );
    expect((await versiones()).length).toBe(antes);
  });

  it("dos cargas a la vez con la MISMA clave y el mismo pedido: queda UNA fila y la otra recibe lo mismo (repetida), sin duplicar ni auditar dos veces", async () => {
    for (let ronda = 0; ronda < 5; ronda++) {
      const claveDeIdempotencia = clave();
      const antes = (await versiones()).length;
      const resultados = await correrEnParalelo(2, () =>
        cargar({ claveDeIdempotencia, monto: `${40 + ronda}000000.00`, vigenteDesde: dias(4) }),
      );
      const { ganadores } = perdedorAceptable(resultados, { esperados: [] });
      expect(ganadores, `ronda ${ronda}`).toBe(2);
      const numeros = resultados.flatMap((r) => (r.ok ? [r.valor.numero] : []));
      expect(new Set(numeros).size, `ronda ${ronda}`).toBe(1);
      expect(resultados.filter((r) => r.ok && r.valor.repetida)).toHaveLength(1);
      expect((await versiones()).length, `ronda ${ronda}`).toBe(antes + 1);
      expect(
        await auditoriaDePlataformaDe(dueno, "tope_de_consumidor_final", String(numeros[0])),
      ).toHaveLength(1);
    }
  });

  it("la restricción de la base se traduce a un error tipado y nunca sale un error sin nombre (carrera por el número y por la anulación)", async () => {
    const mala = exito(await cargar({ monto: "7.00", vigenteDesde: dias(6) }));
    const dobleAnulacion = await correrEnParalelo(2, () => anular(mala.numero));
    const { ganadores } = perdedorAceptable(dobleAnulacion, {
      esperados: ["VERSION_YA_ANULADA", "VERSION_CONCURRENTE"],
    });
    expect(ganadores).toBe(1);
    const filas = (await versiones()).filter((f) => f.anula_a === mala.numero);
    expect(filas).toHaveLength(1);
  });

  it("anular: la fila espejo repite los datos de la anulada, se anula una sola vez y no se anula una anulación", async () => {
    const mala = exito(await cargar({ monto: "5.00", vigenteDesde: dias(2) }));
    const espejo = exito(await anular(mala.numero));
    const filas = await versiones();
    const fila = filas.find((f) => f.numero === espejo.numero);
    const original = filas.find((f) => f.numero === mala.numero);
    expect(fila).toMatchObject({
      anula_a: mala.numero,
      importe: original?.importe,
      vigente_desde: original?.vigente_desde,
    });
    expect(
      (await auditoriaDePlataformaDe(dueno, "tope_de_consumidor_final", String(espejo.numero)))[0],
    ).toMatchObject({ accion: "TOPE_DE_CONSUMIDOR_FINAL_ANULADO" });
    expect(falla(await anular(mala.numero))).toBe("VERSION_YA_ANULADA");
    expect(falla(await anular(espejo.numero))).toBe("NO_SE_ANULA_UNA_ANULACION");
    expect(falla(await anular(99999))).toBe("VERSION_A_ANULAR_NO_ENCONTRADA");
  });

  it("un pedido que no es ni carga ni anulación (o es las dos cosas) se rechaza", async () => {
    const ambos = {
      claveDeIdempotencia: clave(),
      motivo: "x",
      anulaA: 1,
      importe: { moneda: "ARS", monto: "1.00" },
      vigenteDesde: dias(1),
      norma: "n",
    };
    expect(falla(await casos.cargarTopeDeConsumidorFinal(comoAdminAhora(), ambos))).toBe(
      "PEDIDO_INVALIDO",
    );
    const ninguno = { claveDeIdempotencia: clave(), motivo: "x" };
    expect(
      falla(
        await casos.cargarTopeDeConsumidorFinal(
          comoAdminAhora(),
          ninguno as unknown as Parameters<CasosDeUsoDelTope["cargarTopeDeConsumidorFinal"]>[1],
        ),
      ),
    ).toBe("PEDIDO_INVALIDO");
  });

  it("atomicidad: si la auditoría falla, tampoco queda la versión", async () => {
    const antes = (await versiones()).length;
    fallaEnLaAuditoria = true;
    try {
      await expect(cargar({ monto: "20000000.00" })).rejects.toThrow(/falla inyectada/);
    } finally {
      fallaEnLaAuditoria = false;
    }
    expect((await versiones()).length).toBe(antes);
  });

  it("dos cargas a la vez con claves distintas: números distintos y consecutivos, y las dos quedan (la de mayor número manda)", async () => {
    for (let ronda = 0; ronda < 5; ronda++) {
      const antes = Math.max(...(await versiones()).map((f) => f.numero));
      const resultados = await correrEnParalelo(2, (i) =>
        cargar({ monto: `${30 + i}000000.00`, vigenteDesde: dias(3) }),
      );
      const { ganadores } = perdedorAceptable(resultados, { esperados: [] });
      expect(ganadores, `ronda ${ronda}`).toBe(2);
      const numeros = resultados.flatMap((r) => (r.ok ? [r.valor.numero] : [])).sort();
      expect(numeros, `ronda ${ronda}`).toEqual([antes + 1, antes + 2]);
    }
  });
});
