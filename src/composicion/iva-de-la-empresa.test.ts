import { describe, expect, it } from "vitest";
import type { ContextoOperativo } from "../contexto/contexto";
import type { TxDeCompras } from "../modulos/compras/publico";
import { crearIvaDeLaEmpresa } from "./iva-de-la-empresa";

/**
 * La condición de IVA de la empresa por instante (COM-03b): la versión CONFIRMADA vigente a esa fecha (`versionVigente` de fiscal), la de hoy como siempre, y `null` cuando no se puede determinar
 * (sin emisor, sin versión a esa fecha o una condición fuera de las tres). Con repositorios falsos: lo que se prueba es la elección de la versión y el borde de día en hora de Argentina.
 */
const EMPRESA = "00000000-0000-4000-8000-0000000000e1";
const contexto = { empresaId: EMPRESA } as unknown as ContextoOperativo;

type Version = Readonly<{ numero: number; vigenteDesde: Date; condicionIva: string }>;
const version = (numero: number, desde: string, condicionIva: string): Version => ({
  numero,
  vigenteDesde: new Date(desde),
  condicionIva,
});

function txCon(versiones: readonly Version[], hayEmisor = true) {
  const lecturas: string[] = [];
  const tx = {
    emisores: {
      delPrincipal: () => Promise.resolve(hayEmisor ? { id: "emisor-1" } : null),
    },
    datosFiscales: {
      confirmadas: (empresa: string) => {
        lecturas.push(empresa);
        return Promise.resolve(versiones);
      },
    },
  } as unknown as TxDeCompras;
  return { tx, lecturas };
}

const ENERO_RI_MARZO_MONO = [
  version(1, "2026-01-01T03:00:00Z", "RESPONSABLE_INSCRIPTO"),
  version(2, "2026-03-01T03:00:00Z", "MONOTRIBUTO"),
];

describe("la condición de IVA de la empresa por instante", () => {
  const iva = crearIvaDeLaEmpresa();

  it("antes del cambio rige la vieja; desde su inicio, la nueva", async () => {
    const { tx } = txCon(ENERO_RI_MARZO_MONO);
    expect(await iva.condicionEn(tx, contexto, new Date("2026-01-31T23:59:59.999-03:00"))).toBe(
      "RESPONSABLE_INSCRIPTO",
    );
    expect(await iva.condicionEn(tx, contexto, new Date("2026-02-28T23:59:59.999-03:00"))).toBe(
      "RESPONSABLE_INSCRIPTO",
    );
    expect(await iva.condicionEn(tx, contexto, new Date("2026-03-01T00:00:00.000-03:00"))).toBe(
      "MONOTRIBUTO",
    );
  });

  it("una versión que arranca a mitad de mes: el 10/03 rige la vieja y el fin del 31/03 la nueva", async () => {
    const { tx } = txCon([
      version(1, "2026-01-01T03:00:00Z", "RESPONSABLE_INSCRIPTO"),
      version(2, "2026-03-15T03:00:00Z", "MONOTRIBUTO"),
    ]);
    expect(await iva.condicionEn(tx, contexto, new Date("2026-03-10T23:59:59.999-03:00"))).toBe(
      "RESPONSABLE_INSCRIPTO",
    );
    expect(await iva.condicionEn(tx, contexto, new Date("2026-03-31T23:59:59.999-03:00"))).toBe(
      "MONOTRIBUTO",
    );
  });

  it("el borde del mes es en hora de Argentina: 31/03 23:59 AR es 01/04 02:59 UTC y sigue siendo marzo", async () => {
    const { tx } = txCon([
      version(1, "2026-01-01T03:00:00Z", "RESPONSABLE_INSCRIPTO"),
      version(2, "2026-04-01T03:00:00Z", "EXENTO"),
    ]);
    expect(await iva.condicionEn(tx, contexto, new Date("2026-04-01T02:59:59.999Z"))).toBe(
      "RESPONSABLE_INSCRIPTO",
    );
    expect(await iva.condicionEn(tx, contexto, new Date("2026-04-01T03:00:00.000Z"))).toBe(
      "EXENTO",
    );
  });

  it("a igual vigencia gana el número mayor", async () => {
    const { tx } = txCon([
      version(1, "2026-01-01T03:00:00Z", "RESPONSABLE_INSCRIPTO"),
      version(2, "2026-01-01T03:00:00Z", "MONOTRIBUTO"),
    ]);
    expect(await iva.condicionEn(tx, contexto, new Date("2026-06-01T00:00:00Z"))).toBe(
      "MONOTRIBUTO",
    );
  });

  it("antes de la primera versión, sin versiones, sin emisor o con una condición fuera de las tres: null", async () => {
    expect(
      await iva.condicionEn(
        txCon(ENERO_RI_MARZO_MONO).tx,
        contexto,
        new Date("2025-12-31T00:00:00Z"),
      ),
    ).toBeNull();
    expect(
      await iva.condicionEn(txCon([]).tx, contexto, new Date("2026-06-01T00:00:00Z")),
    ).toBeNull();
    expect(
      await iva.condicionEn(
        txCon(ENERO_RI_MARZO_MONO, false).tx,
        contexto,
        new Date("2026-06-01T00:00:00Z"),
      ),
    ).toBeNull();
    expect(
      await iva.condicionEn(
        txCon([version(1, "2026-01-01T03:00:00Z", "CONSUMIDOR_FINAL")]).tx,
        contexto,
        new Date("2026-06-01T00:00:00Z"),
      ),
    ).toBeNull();
  });

  it("lee las versiones de la empresa del contexto, una vez por consulta", async () => {
    const { tx, lecturas } = txCon(ENERO_RI_MARZO_MONO);
    await iva.condicionEn(tx, contexto, new Date("2026-02-01T00:00:00Z"));
    expect(lecturas).toEqual([EMPRESA]);
  });

  it("la condición de HOY sigue siendo la de la última versión confirmada (la usa el IVA al costo)", async () => {
    expect(await iva.condicion(txCon(ENERO_RI_MARZO_MONO).tx, contexto)).toBe("MONOTRIBUTO");
    expect(await iva.condicion(txCon([]).tx, contexto)).toBeNull();
  });

  it("una transacción sin las piezas de fiscal es un defecto de armado y aborta", async () => {
    await expect(
      iva.condicionEn({} as unknown as TxDeCompras, contexto, new Date()),
    ).rejects.toThrow("emisores");
  });
});

describe("desde cuándo rigen los datos fiscales de la empresa", () => {
  const iva = crearIvaDeLaEmpresa();

  it("es la versión confirmada más antigua, aunque lleguen desordenadas", async () => {
    const { tx } = txCon([
      version(2, "2026-03-01T03:00:00Z", "MONOTRIBUTO"),
      version(1, "2026-01-01T03:00:00Z", "RESPONSABLE_INSCRIPTO"),
    ]);
    expect(await iva.vigenciaDeLosDatos(tx, contexto)).toEqual({
      tipo: "DESDE",
      desde: new Date("2026-01-01T03:00:00Z"),
    });
  });

  it("sin ninguna versión confirmada: SIN_VERSIONES", async () => {
    const { tx } = txCon([]);
    expect(await iva.vigenciaDeLosDatos(tx, contexto)).toEqual({ tipo: "SIN_VERSIONES" });
  });

  it("sin emisor principal: SIN_EMISOR, y ni mira las versiones", async () => {
    const { tx, lecturas } = txCon(ENERO_RI_MARZO_MONO, false);
    expect(await iva.vigenciaDeLosDatos(tx, contexto)).toEqual({ tipo: "SIN_EMISOR" });
    expect(lecturas).toEqual([]);
  });
});
