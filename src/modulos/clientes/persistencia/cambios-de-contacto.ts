import { sql, type Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { ClientesDb } from "./esquema";
import { esUuid } from "./filas";

/** Qué pasó con un contacto desde una fecha: si se editó, quiénes lo editaron y qué valor tenía antes (`null` si no quedó guardado). */
export type CambioDeContacto = Readonly<{
  cambiado: boolean;
  por: readonly string[];
  anterior: string | null;
}>;

const SIN_CAMBIO: CambioDeContacto = { cambiado: false, por: [], anterior: null };

/** 3a, sin decisión del dueño todavía (DEC-COM-265): apagado, quien carga el primer contacto de una ficha que ya existía espera como con cualquier cambio. */
const EL_PRIMER_CONTACTO_NO_ESPERA: boolean = false;

/**
 * ¿La ficha nunca tuvo teléfono ni correo y lo único que pasó fue cargarle el primero, en una sola edición? Entonces no es un «contacto cambiado», como en un proveedor nuevo (lectura pendiente de OK de 3a). Falla cerrado: un valor
 * anterior guardado, dos ediciones, un contacto puesto al crearla o una edición sin valor guardado (anterior a 0281) alcanzan para que no lo sea. Borrado y vuelto a cargar cuenta como cambiado.
 */
async function esSuPrimerContacto(
  db: Kysely<ClientesDb>,
  empresa: EmpresaId,
  parteId: string,
): Promise<boolean> {
  const r = await sql<{ primero: boolean }>`
    select (count(*) > 0
        and bool_and(c.valor_anterior is null)
        and count(distinct c.cambiado_en) = 1
        and (p.email is null or bool_or(c.medio = 'EMAIL'))
        and (p.telefono is null or bool_or(c.medio = 'TELEFONO'))
        and count(*) >= (
          select count(*)
            from auditoria_empresa a, jsonb_array_elements_text(a.despues -> 'campos') as campo
           where a.empresa_id = ${empresa} and a.entidad = 'parte' and a.entidad_id = ${parteId}
             and a.accion = 'PARTE_EDITADA' and campo in ('email', 'telefono'))) as primero
      from contacto_anterior_de_parte c
      join parte p on p.id = c.parte_id and p.empresa_id = c.empresa_id
     where c.empresa_id = ${empresa} and c.parte_id = ${parteId}
     group by p.email, p.telefono
  `.execute(db);
  return r.rows[0]?.primero === true;
}

/**
 * QUIÉN y CUÁNDO salen de la auditoría (`PARTE_EDITADA`, que existe desde siempre); el VALOR ANTERIOR, de `contacto_anterior_de_parte` (0281). Si hubo más ediciones que valores guardados (un cambio previo a
 * 0281) el anterior no se conoce. El alta no cuenta; en una parte creada dentro del período, completar un contacto que no tenía tampoco (un proveedor nuevo no es «contacto cambiado»; dueño, 25/12/2026).
 */
export async function contactosCambiadosDesde(
  db: Kysely<ClientesDb>,
  empresa: EmpresaId,
  parteId: string,
  desde: Date,
): Promise<Readonly<{ email: CambioDeContacto; telefono: CambioDeContacto }>> {
  if (
    !esUuid(parteId) ||
    (EL_PRIMER_CONTACTO_NO_ESPERA && (await esSuPrimerContacto(db, empresa, parteId)))
  ) {
    return { email: SIN_CAMBIO, telefono: SIN_CAMBIO };
  }
  const ediciones = await sql<{ campo: string; persona: string | null }>`
    select campo, a.actor_persona_id as persona
      from auditoria_empresa a, jsonb_array_elements_text(a.despues -> 'campos') as campo
     where a.empresa_id = ${empresa} and a.entidad = 'parte' and a.entidad_id = ${parteId}
       and a.accion = 'PARTE_EDITADA' and a.creado_en >= ${desde}
  `.execute(db);
  const anteriores = await sql<{ medio: string; valor: string | null; nueva: boolean }>`
    select c.medio, c.valor_anterior as valor, p.creado_en >= ${desde} as nueva
      from contacto_anterior_de_parte c
      join parte p on p.id = c.parte_id and p.empresa_id = c.empresa_id
     where c.empresa_id = ${empresa} and c.parte_id = ${parteId} and c.cambiado_en >= ${desde}
     order by c.cambiado_en, c.id
  `.execute(db);
  const de = (campo: "email" | "telefono", medio: "EMAIL" | "TELEFONO"): CambioDeContacto => {
    const hechas = ediciones.rows.filter((f) => f.campo === campo);
    if (hechas.length === 0) return SIN_CAMBIO;
    const guardados = anteriores.rows.filter((f) => f.medio === medio);
    const todosGuardados = guardados.length >= hechas.length;
    if (todosGuardados && guardados.every((g) => g.nueva && g.valor === null)) return SIN_CAMBIO;
    return {
      cambiado: true,
      por: [...new Set(hechas.flatMap((f) => (f.persona === null ? [] : [f.persona])))],
      anterior: todosGuardados ? (guardados[0]?.valor ?? null) : null,
    };
  };
  return { email: de("email", "EMAIL"), telefono: de("telefono", "TELEFONO") };
}

/** Guarda lo que la ficha tenía antes de un cambio de teléfono o de correo. */
export async function anotarContactoAnterior(
  db: Kysely<ClientesDb>,
  empresa: EmpresaId,
  parteId: string,
  anteriores: readonly Readonly<{ medio: "TELEFONO" | "EMAIL"; valor: string | null }>[],
): Promise<void> {
  for (const a of anteriores) {
    await db
      .insertInto("contacto_anterior_de_parte")
      .values({ empresa_id: empresa, parte_id: parteId, medio: a.medio, valor_anterior: a.valor })
      .execute();
  }
}
