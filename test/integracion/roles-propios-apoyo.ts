import { randomUUID } from "node:crypto";
import type pg from "pg";
import { empresaId, personaId } from "../../src/primitivas/identificadores/marca";
import { comoEmpresa } from "./entorno";
import {
  crearAsignacionDeBase,
  crearMembresiaDeBase,
  crearPersonaDeBase,
} from "./fixtures-identidad";

/** Lo que todo rol propio lleva sí o sí (los pisos de la plataforma): la base no deja guardar un rol sin ellas. */
export const PISOS_DE_LA_PLATAFORMA = [
  "gerencia.aceptar_traspaso",
  "gerencia.rechazar_traspaso",
  "gerencia.ver_traspaso",
  "permisos.ver_propios",
];

/**
 * Una persona con un ROL PROPIO de la empresa («Gerente de sucursal») con esas acciones y asignada a UNA sola sucursal: así se arma hoy quien opera en una sucursal con permisos de gerente, sin tocar
 * el modelo de permisos (el gerente y el administrador operan en todas las sucursales; el rol propio, solo en las asignadas). Escribe como dueño de la base (la escena de la prueba).
 */
export async function personaConRolPropio(
  dueno: pg.Client,
  datos: Readonly<{
    empresa: string;
    sucursal: string;
    acciones: readonly string[];
    ahora: Date;
  }>,
) {
  const p = await crearPersonaDeBase(dueno);
  await crearMembresiaDeBase(dueno, datos.empresa, p.id, "OPERADOR");
  await crearAsignacionDeBase(dueno, datos.empresa, p.id, datos.sucursal);
  const rol = randomUUID();
  await dueno.query(
    "insert into rol_de_empresa (id, empresa_id, nombre, nombre_clave) values ($1, $2, $3, $3)",
    [rol, datos.empresa, `Gerente de sucursal ${rol}`],
  );
  await dueno.query(
    "insert into version_de_rol (empresa_id, rol_id, numero, acciones, creado_por, creado_en) values ($1, $2, 1, $3::text[], $4, now())",
    [datos.empresa, rol, [...PISOS_DE_LA_PLATAFORMA, ...datos.acciones], p.id],
  );
  await dueno.query("alter table membresia disable trigger membresia_cambio");
  await dueno.query(
    "update membresia set rol = 'PROPIO', rol_propio_id = $3 where empresa_id = $1 and persona_id = $2",
    [datos.empresa, p.id, rol],
  );
  await dueno.query("alter table membresia enable trigger membresia_cambio");
  return {
    ...comoEmpresa(empresaId(datos.empresa), personaId(p.id)),
    ahora: datos.ahora,
  };
}
