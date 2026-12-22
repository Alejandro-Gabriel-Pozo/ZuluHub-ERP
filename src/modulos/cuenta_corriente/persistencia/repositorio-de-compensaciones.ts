import type { Kysely } from "kysely";
import { sql } from "kysely";
import { importeATexto, importeDesdeTexto, type Importe } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import {
  esUuidCanonico,
  type EmpresaId,
  type PersonaId,
} from "../../../primitivas/identificadores/marca";
import type { CuentaDelClienteDb } from "./esquema";

export type CompensacionNueva = Readonly<{
  empresa: EmpresaId;
  clave: string;
  parteId: string;
  importe: Importe;
  referencia: string | null;
  huella: string;
  asientoACobrarId: string;
  asientoAPagarId: string;
  registradaPor: PersonaId;
  registradaEn: Date;
}>;

export type CompensacionGuardada = Readonly<{
  id: string;
  clave: string;
  parteId: string;
  importe: Importe;
  referencia: string | null;
  huella: string;
  asientoACobrarId: string;
  asientoAPagarId: string;
}>;

/** Una compensación de la parte para mostrar: cuándo (día en Argentina), por cuánto, su referencia, si ya se anuló y los dos asientos (para leer sus centros de costo). */
export type CompensacionDeLaParte = Readonly<{
  clave: string;
  registradaEn: Date;
  importe: Importe;
  referencia: string | null;
  anulada: boolean;
  asientoACobrarId: string;
  asientoAPagarId: string;
}>;

/**
 * Persistencia de la compensación entre las dos cuentas de una parte (0211, C): solo inserción (disparadores de la base, también para el dueño). Todo filtra por la empresa. La única por (empresa, clave) es el
 * árbitro de dos pedidos iguales a la vez: uno inserta y el otro choca.
 */
export interface RepositorioDeCompensaciones {
  /** La compensación de ese pedido (`clave`), si la hay. */
  deLaClave(empresa: EmpresaId, clave: string): Promise<CompensacionGuardada | null>;
  /** Las compensaciones de la parte, las más nuevas primero, hasta `limite`. `anulada`: sus dos asientos tienen su espejo. Todo filtra por la empresa. */
  delaParte(
    empresa: EmpresaId,
    parteId: string,
    limite: number,
  ): Promise<readonly CompensacionDeLaParte[]>;
  insertar(nueva: CompensacionNueva): Promise<void>;
}

export function crearRepositorioDeCompensaciones(
  db: Kysely<CuentaDelClienteDb>,
): RepositorioDeCompensaciones {
  return {
    async deLaClave(empresa, clave) {
      if (!esUuidCanonico(clave)) return null;
      const f = await db
        .selectFrom("compensacion_de_saldo")
        .select([
          "id",
          "clave",
          "parte_id",
          "referencia",
          "huella",
          "asiento_a_cobrar_id",
          "asiento_a_pagar_id",
          sql<string>`importe::text`.as("importe"),
        ])
        .where("empresa_id", "=", empresa)
        .where("clave", "=", clave)
        .executeTakeFirst();
      return f === undefined
        ? null
        : {
            id: f.id,
            clave: f.clave,
            parteId: f.parte_id,
            importe: importeDesdeTexto(ARS, f.importe),
            referencia: f.referencia,
            huella: f.huella,
            asientoACobrarId: f.asiento_a_cobrar_id,
            asientoAPagarId: f.asiento_a_pagar_id,
          };
    },

    async delaParte(empresa, parteId, limite) {
      if (!esUuidCanonico(parteId)) return [];
      const filas = await db
        .selectFrom("compensacion_de_saldo")
        .select([
          "clave",
          "registrada_en",
          "referencia",
          "asiento_a_cobrar_id",
          "asiento_a_pagar_id",
          sql<string>`importe::text`.as("importe"),
          sql<boolean>`exists (
            select 1 from asiento_de_saldo a
             where a.empresa_id = compensacion_de_saldo.empresa_id and a.anula_a = compensacion_de_saldo.asiento_a_cobrar_id)`.as(
            "anulada",
          ),
        ])
        .where("empresa_id", "=", empresa)
        .where("parte_id", "=", parteId)
        .orderBy("registrada_en", "desc")
        .orderBy("id", "desc")
        .limit(limite)
        .execute();
      return filas.map((f) => ({
        clave: f.clave,
        registradaEn: f.registrada_en,
        importe: importeDesdeTexto(ARS, f.importe),
        referencia: f.referencia,
        anulada: f.anulada,
        asientoACobrarId: f.asiento_a_cobrar_id,
        asientoAPagarId: f.asiento_a_pagar_id,
      }));
    },

    async insertar(nueva) {
      await db
        .insertInto("compensacion_de_saldo")
        .values({
          empresa_id: nueva.empresa,
          clave: nueva.clave,
          parte_id: nueva.parteId,
          importe: importeATexto(nueva.importe),
          referencia: nueva.referencia,
          huella: nueva.huella,
          asiento_a_cobrar_id: nueva.asientoACobrarId,
          asiento_a_pagar_id: nueva.asientoAPagarId,
          registrada_por: nueva.registradaPor,
          registrada_en: nueva.registradaEn,
        })
        .execute();
    },
  };
}
