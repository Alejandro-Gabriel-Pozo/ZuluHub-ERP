import { randomUUID } from "node:crypto";
import type pg from "pg";
import { acepta, type Mundo } from "./fiscal-apoyo";
import type { Intento, SesionDePrueba } from "./sesiones";
import { cuitUnico, nombreUnico } from "./unicos";

/**
 * Montaje de las pruebas de la migración 0178: una estadía completa (con la habitación, su ocupación y datos personales) y un cliente (`parte`) de una empresa, por SQL directo con el rol de la
 * aplicación. Una sola fuente para los dos archivos de prueba de 0178.
 */
const AHORA = "2026-12-11T12:00:00Z";
const ALTA = "2026-12-01";

export const fallo = (r: Intento): string => (r.ok ? "ok" : (r.restriccion ?? r.codigo));
const idDe = (r: Intento): string => {
  acepta(r);
  return r.ok ? String(r.rows[0]?.["id"]) : "";
};

/** Un cliente de la empresa del mundo, confirmado con el dueño de la base (el rol de la aplicación no da de alta partes: eso lo hace el módulo de clientes). */
export async function crearParte(
  dueno: pg.Client,
  mundo: Pick<Mundo, "empresa" | "persona">,
): Promise<string> {
  const id = randomUUID();
  await dueno.query(
    `insert into parte (id, empresa_id, idempotencia_alta, naturaleza, nombre, documento_tipo, documento_numero, creado_por)
     values ($1, $2, gen_random_uuid(), 'JURIDICA', $3, 'CUIT', $4, $5)`,
    [id, mundo.empresa, nombreUnico("Cliente"), cuitUnico(), mundo.persona],
  );
  return id;
}

/** Una estadía CONFIRMADA con teléfono, correo, documento y nota, su habitación y su ocupación. */
export async function crearEstadia(s: SesionDePrueba, mundo: Mundo): Promise<string> {
  const tipo = randomUUID();
  acepta(
    await s.intentar(
      `insert into categoria_de_recurso (id, empresa_id, sucursal_id, nombre, encuadre, creada_en, creada_por)
       values ($1, $2, $3, $4, 'HOSPEDAJE', $5, $6)`,
      [tipo, mundo.empresa, mundo.sucursal, nombreUnico("Tipo"), AHORA, mundo.persona],
    ),
  );
  acepta(
    await s.intentar(
      `insert into capacidad_de_categoria (id, empresa_id, categoria_id, vigente_desde, maximo_adultos, maximo_menores, plazas, plazas_en_cama_compartida,
         maximo_camas_extra, maximo_cunas, cargada_en, cargada_por) values ($1, $2, $3, $4, 2, 0, 2, 0, 0, 0, $5, $6)`,
      [randomUUID(), mundo.empresa, tipo, ALTA, AHORA, mundo.persona],
    ),
  );
  const hab = idDe(
    await s.intentar(
      `insert into recurso (id, empresa_id, sucursal_id, nombre, activo_desde, creado_por, dado_de_alta_en)
       values ($1, $2, $3, $4, $5, $6, $7) returning id`,
      [randomUUID(), mundo.empresa, mundo.sucursal, nombreUnico("Hab"), ALTA, mundo.persona, AHORA],
    ),
  );
  acepta(
    await s.intentar(
      `insert into categoria_del_recurso (id, empresa_id, sucursal_id, recurso_id, categoria_id, vigente_desde, asignada_en, asignada_por)
       values ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [randomUUID(), mundo.empresa, mundo.sucursal, hab, tipo, ALTA, AHORA, mundo.persona],
    ),
  );
  const id = idDe(
    await s.intentar(
      `insert into estadia (id, empresa_id, sucursal_id, recurso_id, entrada, salida, titular, telefono, email, documento_tipo, documento_numero, adultos, importe_pactado, nota,
         creada_por, dado_de_alta_en)
       values ($1, $2, $3, $4, '2026-12-20', '2026-12-23', 'Ana Pérez', '+54 299 4000000', 'ana@ejemplo.com', 'DNI', '30111222', 2, '1500.00', 'Pide cuna', $5, $6) returning id`,
      [randomUUID(), mundo.empresa, mundo.sucursal, hab, mundo.persona, AHORA],
    ),
  );
  acepta(
    await s.intentar(
      `insert into ocupacion_de_agenda (id, empresa_id, sucursal_id, recurso_id, noches, estadia_id, creada_en)
       values ($1, $2, $3, $4, daterange('2026-12-20', '2026-12-23', '[)'), $5, $6)`,
      [randomUUID(), mundo.empresa, mundo.sucursal, hab, id, AHORA],
    ),
  );
  return id;
}

export type Cierre = "FINALIZADA" | "CANCELADA" | "NO_SHOW";

/** Lleva la estadía a un estado cerrado por las transiciones permitidas. */
export async function cerrarEstadia(
  s: SesionDePrueba,
  mundo: Mundo,
  id: string,
  como: Cierre,
): Promise<void> {
  const cambiar = async (set: string) =>
    acepta(await s.intentar(`update estadia set ${set} where id = $1`, [id, mundo.persona, AHORA]));
  if (como === "CANCELADA") {
    await cambiar(
      "estado = 'CANCELADA', cancelada_por = $2, cancelada_en = $3, motivo_de_cancelacion = 'x'",
    );
  } else if (como === "NO_SHOW") {
    await cambiar("estado = 'NO_SHOW', no_show_por = $2, no_show_en = $3");
  } else {
    await cambiar("estado = 'EN_CASA', entrada_registrada_por = $2, entrada_registrada_en = $3");
    await cambiar("estado = 'FINALIZADA', salida_registrada_por = $2, salida_registrada_en = $3");
  }
}

/** La sentencia de anonimización completa (la única admitida). */
export const ANONIMIZAR =
  "update estadia set titular = 'Anonimizado', telefono = null, email = null, documento_tipo = null, documento_numero = null, nota = null, anonimizada_en = now() where id = $1";

/** Anonimiza una parte creada por `crearParte` con el dueño de la base (lo que hace el caso de uso de Clientes: vacía los datos y pasa a ANONIMIZADA; la fecha la fija la base). */
export const ANONIMIZAR_PARTE =
  "update parte set estado = 'ANONIMIZADA', nombre = null, documento_tipo = null, documento_numero = null where id = $1";
