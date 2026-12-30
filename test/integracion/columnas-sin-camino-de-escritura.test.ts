import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { BaseDePruebas } from "./global";

/**
 * COM-16 (AUD-AISL-2, decisión del dueño DEC-AUD-004): toda columna de las tablas que escribe Compras tiene un camino de escritura o figura acá, con su motivo.
 * «Camino de escritura» = el rol de la aplicación puede escribirla (privilegio de INSERT o UPDATE sobre la columna), o la llena la base sola (valor por defecto, columna generada
 * o disparador, que se declara abajo). Una columna que nadie puede escribir y que no está en el registro es una columna HUÉRFANA: se agregó sin que nadie lo planeara.
 *
 * El registro es EXACTO (como `EXCEPCIONES_DE_RLS` de `respaldo-rol.test.ts`): una columna nueva sin camino de escritura falla, y una entrada que ya se puede escribir también
 * (hay que sacarla). `retencion_de_pago.archivo_id` NACE CERRADA a propósito (0133: etapa 1 sin PDF): darle un GRANT rompe esta prueba y obliga a registrar la etapa que la habilita.
 *
 * Tablas de Compras = las que alguna `insertInto("…")` de `src/modulos/compras/persistencia` escribe. Segundo control (heurístico): toda columna con INSERT otorgado a la
 * aplicación aparece nombrada en el código que inserta esa tabla. NO VE: una columna nombrada en el código pero que nunca se escribe con un valor real, ni una escritura hecha
 * por otro módulo o por SQL.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });

type Entrada =
  | Readonly<{ tipo: "LLENADA_POR_LA_BASE"; motivo: string }>
  | Readonly<{ tipo: "DIFERIDA"; motivo: string; etapa: string }>;

/**
 * Las columnas de Compras que el rol de la aplicación NO escribe, cada una con su motivo. Solo se achica: una entrada nueva se decide (y la decide el dueño si es una
 * columna diferida); no se agrega para hacer pasar la prueba.
 */
const SIN_CAMINO_DE_ESCRITURA: Readonly<Record<string, Entrada>> = {
  "recepcion.numero": {
    tipo: "LLENADA_POR_LA_BASE",
    motivo: "el número consecutivo de la recepción lo asigna el disparador de alta",
  },
  "pedido_de_pago.numero": {
    tipo: "LLENADA_POR_LA_BASE",
    motivo:
      "el número consecutivo del pedido de pago (PP-000123) lo asigna el disparador de alta bajo bloqueo por empresa (0196, DEC-COM-196)",
  },
  "recepcion.fecha_negocio": {
    tipo: "LLENADA_POR_LA_BASE",
    motivo:
      "la fecha de negocio la calcula el disparador de alta con la zona y el corte de la sucursal",
  },
  "comprobante_de_proveedor.fecha_negocio": {
    tipo: "LLENADA_POR_LA_BASE",
    motivo:
      "la fecha de negocio la calcula el disparador de alta con la zona y el corte de la sucursal",
  },
  "confirmacion_fiscal_de_comprobante.periodo": {
    tipo: "LLENADA_POR_LA_BASE",
    motivo:
      "el mes del crédito confirmado lo deriva el disparador de alta del momento de la confirmación en hora de Argentina (0335)",
  },
  "devolucion_a_proveedor.numero": {
    tipo: "LLENADA_POR_LA_BASE",
    motivo: "el número consecutivo de la devolución lo asigna el disparador de alta (0084)",
  },
  "devolucion_a_proveedor.fecha_negocio": {
    tipo: "LLENADA_POR_LA_BASE",
    motivo:
      "la fecha de negocio la calcula el disparador de alta con la zona y el corte de la sucursal",
  },
  "devolucion_a_proveedor.anulada_en": {
    tipo: "LLENADA_POR_LA_BASE",
    motivo:
      "el instante de la anulación lo pone el disparador al pasar la devolución a ANULADA (0084)",
  },
  "orden_de_compra.numero": {
    tipo: "LLENADA_POR_LA_BASE",
    motivo: "el número consecutivo de la orden lo asigna el disparador al pasar a PEDIDA (0066)",
  },
  "orden_de_compra.pedida_en": {
    tipo: "LLENADA_POR_LA_BASE",
    motivo: "el instante del pedido lo pone el disparador al pasar la orden a PEDIDA (0066)",
  },
  "orden_de_compra.fecha_negocio": {
    tipo: "LLENADA_POR_LA_BASE",
    motivo:
      "la fecha de negocio del pedido la calcula el disparador con la zona de la sucursal (0066)",
  },
  "orden_de_compra.cerrada_en": {
    tipo: "LLENADA_POR_LA_BASE",
    motivo: "el instante del cierre lo pone el disparador al pasar la orden a CERRADA (0066)",
  },
  "orden_de_compra.cierre_motivo": {
    tipo: "LLENADA_POR_LA_BASE",
    motivo:
      "COMPLETA o CON_SALDO lo decide el disparador según las líneas pendientes al cerrar (0066)",
  },
  "orden_de_compra.anulada_en": {
    tipo: "LLENADA_POR_LA_BASE",
    motivo: "el instante de la anulación lo pone el disparador al pasar la orden a ANULADA (0066)",
  },
  "diferencia_de_compra.base_de_comparacion": {
    tipo: "LLENADA_POR_LA_BASE",
    motivo:
      "NETO o TOTAL lo deriva el disparador de alta de la factura de origen (0146); el servidor no la manda, y si alguien la manda distinta el disparador la rechaza",
  },
  "diferencia_de_compra.pedida_en": {
    tipo: "LLENADA_POR_LA_BASE",
    motivo:
      "el instante en que se pidió el documento lo pone el disparador al pasar la diferencia a pedida (0146)",
  },
  "diferencia_de_compra.resuelta_en": {
    tipo: "LLENADA_POR_LA_BASE",
    motivo:
      "el instante de la resolución lo pone el disparador al pasar la diferencia a RESUELTA (0067)",
  },
  "retencion_de_pago.archivo_id": {
    tipo: "DIFERIDA",
    motivo:
      "el PDF del certificado de la retención: la etapa 1 guarda los datos sin archivo y el rol de la aplicación no tiene GRANT sobre la columna (0133)",
    etapa: "la etapa que sume el archivo del certificado (hoy sin fecha ni caso de uso)",
  },
};

const CARPETA_DE_PERSISTENCIA = fileURLToPath(
  new URL("../../src/modulos/compras/persistencia/", import.meta.url),
);

/** Cada tabla que Compras escribe, con el texto de los archivos que la insertan (sin las pruebas). */
function tablasQueEscribeCompras(): ReadonlyMap<string, string> {
  const textoPorTabla = new Map<string, string>();
  for (const nombre of readdirSync(CARPETA_DE_PERSISTENCIA)) {
    if (!nombre.endsWith(".ts") || nombre.includes(".test.")) continue;
    const texto = readFileSync(`${CARPETA_DE_PERSISTENCIA}${nombre}`, "utf8");
    for (const [, tabla] of texto.matchAll(/insertInto\("([a-z_]+)"\)/g)) {
      textoPorTabla.set(tabla as string, `${textoPorTabla.get(tabla as string) ?? ""}\n${texto}`);
    }
  }
  return textoPorTabla;
}

describe.skipIf(base === null)("COM-16: columnas de Compras sin camino de escritura", () => {
  const b = () => base as BaseDePruebas;
  let dueno: pg.Client;

  beforeAll(async () => {
    dueno = new pg.Client({ connectionString: b().dueno });
    await dueno.connect();
  });
  afterAll(async () => {
    await dueno.end();
  });

  const columnasDe = async (tablas: readonly string[]) =>
    (
      await dueno.query<{
        tabla: string;
        columna: string;
        escribe: boolean;
        se_llena_sola: boolean;
      }>(
        `select c.table_name as tabla, c.column_name as columna,
                (has_column_privilege('pedernal_app', format('public.%I', c.table_name)::regclass, c.column_name, 'INSERT')
                 or has_column_privilege('pedernal_app', format('public.%I', c.table_name)::regclass, c.column_name, 'UPDATE')) as escribe,
                (c.column_default is not null or c.is_generated <> 'NEVER' or c.is_identity = 'YES') as se_llena_sola
           from information_schema.columns c
          where c.table_schema = 'public' and c.table_name = any($1)
          order by 1, 2`,
        [tablas],
      )
    ).rows;

  it("las columnas que nadie escribe son exactamente las del registro, y cada tabla de Compras existe", async () => {
    const tablas = tablasQueEscribeCompras();
    expect(tablas.size).toBeGreaterThan(30);
    const columnas = await columnasDe([...tablas.keys()]);
    expect(new Set(columnas.map((c) => c.tabla))).toEqual(new Set(tablas.keys()));
    const huerfanas = columnas
      .filter((c) => !c.escribe && !c.se_llena_sola)
      .map((c) => `${c.tabla}.${c.columna}`)
      .sort();
    expect(huerfanas).toEqual(Object.keys(SIN_CAMINO_DE_ESCRITURA).sort());
  });

  it("cada entrada del registro lleva su motivo (y las diferidas, la etapa que las habilita)", () => {
    for (const [columna, e] of Object.entries(SIN_CAMINO_DE_ESCRITURA)) {
      expect(e.motivo.length, columna).toBeGreaterThan(20);
      if (e.tipo === "DIFERIDA") expect(e.etapa.length, columna).toBeGreaterThan(10);
    }
  });

  it("retencion_de_pago.archivo_id sigue SIN GRANT de INSERT ni UPDATE para ningún rol de la aplicación (darle uno rompe esta prueba y obliga a registrar la etapa)", async () => {
    const roles = await dueno.query<{ rolname: string }>(
      "select rolname from pg_roles where rolname like 'pedernal\\_%' and rolname <> 'pedernal_respaldo' order by 1",
    );
    expect(roles.rows.length).toBeGreaterThan(5);
    for (const { rolname } of roles.rows) {
      for (const privilegio of ["INSERT", "UPDATE", "REFERENCES"]) {
        const { rows } = await dueno.query<{ puede: boolean }>(
          "select has_column_privilege($1, 'public.retencion_de_pago', 'archivo_id', $2) as puede",
          [rolname, privilegio],
        );
        expect(rows[0]?.puede, `${rolname} ${privilegio}`).toBe(false);
      }
    }
  });

  it("toda columna con INSERT otorgado a la aplicación está nombrada en el código que inserta su tabla (heurística)", async () => {
    const tablas = tablasQueEscribeCompras();
    const columnas = await columnasDe([...tablas.keys()]);
    const sinCodigo = columnas
      .filter((c) => c.escribe)
      .filter((c) => !new RegExp(`\\b${c.columna}\\b`).test(tablas.get(c.tabla) ?? ""))
      .map((c) => `${c.tabla}.${c.columna}`);
    expect(sinCodigo).toEqual([]);
  });
});
