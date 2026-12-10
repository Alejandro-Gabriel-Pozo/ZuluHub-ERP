import pg from "pg";

/**
 * El estado de los módulos de un cliente con base propia, para decidir qué falta (workflow `activar-modulos-de-cliente.yml`). Solo lectura, con la cadena DIRECTA del dueño (las tablas tienen RLS
 * forzada: se exige `rolsuper` o `rolbypassrls` y, si no, falla en vez de decir «no hay nada»). Devuelve los tenants y las empresas que hay, los administradores ADMIN activos (el email es un dato
 * personal: quien llama lo tapa y no lo imprime), las asignaciones de plan del tenant con el contenido de cada versión, las versiones de ese plan (publicadas y borrador), la política de cambio
 * de plan vigente y los módulos de cada empresa con su `version` (que forma la clave de idempotencia de activar o desactivar).
 */
export type VersionDePlanLeida = Readonly<{
  id: string;
  planId: string;
  planCodigo: string;
  /** `null` en el borrador. */
  numero: number | null;
  estado: "BORRADOR" | "PUBLICADA";
  /** La `version` de la fila (la espera optimista del borrador). */
  version: number;
  nombreComercial: string;
  modulos: readonly string[];
  /** Las perillas tal como están guardadas (el mismo formato que recibe `guardarBorradorDePlan`). */
  perillas: Readonly<Record<string, unknown>>;
}>;

export type AsignacionDePlanLeida = Readonly<{
  numero: number;
  versionDePlanId: string;
  vigenteDesde: Date;
}>;

export type ModuloDeEmpresaLeido = Readonly<{
  empresaId: string;
  modulo: string;
  activo: boolean;
  version: number;
}>;

export type EstadoDeModulos = Readonly<{
  tenants: readonly string[];
  empresas: readonly string[];
  asignaciones: readonly AsignacionDePlanLeida[];
  /** Todas las versiones (publicadas y borrador) de los planes que el tenant tuvo asignados. */
  versiones: readonly VersionDePlanLeida[];
  /** Días de anticipación que pide hoy una suba de plan (política vigente), o `null` si no hay política cargada. */
  diasDeAnticipacionDeSuba: number | null;
  modulos: readonly ModuloDeEmpresaLeido[];
  administradores: readonly string[];
}>;

type FilaDeVersion = {
  id: string;
  plan_id: string;
  codigo: string;
  numero: number | null;
  estado: "BORRADOR" | "PUBLICADA";
  version: number;
  nombre_comercial: string;
  modulos: string[];
  perillas: Record<string, unknown>;
};

export async function leerEstadoDeModulos(cadena: string): Promise<EstadoDeModulos> {
  const cliente = new pg.Client({ connectionString: cadena, connectionTimeoutMillis: 15_000 });
  await cliente.connect();
  try {
    const rol = await cliente.query<{ ve_todo: boolean }>(
      "SELECT (rolsuper OR rolbypassrls) AS ve_todo FROM pg_roles WHERE rolname = current_user",
    );
    if (rol.rows[0]?.ve_todo !== true) {
      throw new Error(
        "el rol de la cadena no ve todas las filas (sin rolsuper ni rolbypassrls): no se puede saber el estado de los módulos",
      );
    }
    const tenants = await cliente.query<{ id: string }>("SELECT id FROM tenant ORDER BY id");
    const empresas = await cliente.query<{ id: string }>("SELECT id FROM empresa ORDER BY id");
    const asignaciones = await cliente.query<{
      numero: number;
      version_de_plan_id: string;
      vigente_desde: Date;
    }>(
      "SELECT numero, version_de_plan_id, vigente_desde FROM plan_de_tenant ORDER BY tenant_id, numero",
    );
    const versiones = await cliente.query<FilaDeVersion>(
      `SELECT v.id, v.plan_id, p.codigo, v.numero, v.estado, v.version, v.nombre_comercial, v.modulos, v.perillas
         FROM version_de_plan v JOIN plan p ON p.id = v.plan_id
        WHERE v.plan_id IN (SELECT DISTINCT d.plan_id FROM plan_de_tenant t JOIN version_de_plan d ON d.id = t.version_de_plan_id)
        ORDER BY v.plan_id, v.numero NULLS LAST`,
    );
    const politica = await cliente.query<{ dias: number }>(
      "SELECT dias_de_anticipacion_de_suba AS dias FROM politica_de_cambio_de_plan ORDER BY version DESC LIMIT 1",
    );
    const modulos = await cliente.query<{
      empresa_id: string;
      modulo: string;
      activo: boolean;
      version: number;
    }>(
      "SELECT empresa_id, modulo, activo, version FROM modulo_de_empresa ORDER BY empresa_id, modulo",
    );
    const admins = await cliente.query<{ email: string }>(
      "SELECT email FROM admin_plataforma WHERE activo AND rol = 'ADMIN' ORDER BY creado_en, email",
    );
    return {
      tenants: tenants.rows.map((t) => t.id),
      empresas: empresas.rows.map((e) => e.id),
      asignaciones: asignaciones.rows.map((a) => ({
        numero: a.numero,
        versionDePlanId: a.version_de_plan_id,
        vigenteDesde: a.vigente_desde,
      })),
      versiones: versiones.rows.map((v) => ({
        id: v.id,
        planId: v.plan_id,
        planCodigo: v.codigo,
        numero: v.numero,
        estado: v.estado,
        version: v.version,
        nombreComercial: v.nombre_comercial,
        modulos: v.modulos,
        perillas: v.perillas,
      })),
      diasDeAnticipacionDeSuba: politica.rows[0]?.dias ?? null,
      modulos: modulos.rows.map((m) => ({
        empresaId: m.empresa_id,
        modulo: m.modulo,
        activo: m.activo,
        version: m.version,
      })),
      administradores: admins.rows.map((a) => a.email),
    };
  } finally {
    await cliente.end();
  }
}
