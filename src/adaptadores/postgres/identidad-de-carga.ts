import pg from "pg";
import { ErrorDeConfiguracion } from "./errores";
import { hostConPooler } from "./migraciones";

/**
 * Lo que la carga de la carta de un cliente (`cargar-carta-de-cliente.yml`) necesita saber de la base ANTES de actuar, leído con la cadena del dueño en una transacción de SOLO LECTURA (nada se
 * escribe): la empresa (exactamente una, activa y operable), la marca de su tenant y la persona que firma el contexto operativo. Esa persona es la MEMBRESÍA vigente de rol GERENTE (si no, ADMINISTRADOR)
 * con el usuario ya vinculado (la invitación se aceptó y entró alguna vez): los casos de uso la autorizan igual por su cuenta, esto solo elige a quién se le firma. Sin usuario inventado.
 * También lista las sucursales (informativo: la carga es de la empresa y las sucursales nuevas la ven).
 */

export type IdentidadDeCarga = Readonly<{
  empresaId: string;
  tenantId: string;
  marcaId: string;
  persona: Readonly<{ id: string; rol: "GERENTE" | "ADMINISTRADOR" }>;
  sucursales: readonly Readonly<{ id: string; nombre: string }>[];
}>;

export type ProblemaDeIdentidad =
  "SIN_EMPRESA" | "MAS_DE_UNA_EMPRESA" | "EMPRESA_NO_OPERA" | "SIN_PERSONA_QUE_PUEDA_CARGAR";

export type ResultadoDeIdentidad =
  | Readonly<{ ok: true; identidad: IdentidadDeCarga }>
  | Readonly<{ ok: false; problema: ProblemaDeIdentidad }>;

export async function leerIdentidadDeCarga(cadenaDelDueno: string): Promise<ResultadoDeIdentidad> {
  if (hostConPooler(cadenaDelDueno)) {
    throw new ErrorDeConfiguracion("la cadena del dueño apunta al pooler: usá la cadena directa");
  }
  const cliente = new pg.Client({
    connectionString: cadenaDelDueno,
    connectionTimeoutMillis: 30_000,
  });
  cliente.on("error", () => undefined);
  await cliente.connect();
  try {
    await cliente.query("BEGIN READ ONLY");
    const { rows: empresas } = await cliente.query<{
      id: string;
      tenant_id: string;
      marca_id: string;
      estado: string;
      estado_tenant: string;
    }>(
      `SELECT e.id, e.tenant_id, t.marca_id, e.estado, t.estado AS estado_tenant
         FROM empresa e JOIN tenant t ON t.id = e.tenant_id
        WHERE e.estado <> 'CANCELLED' ORDER BY e.creado_en, e.id`,
    );
    const [empresa, ...otras] = empresas;
    if (empresa === undefined) return { ok: false, problema: "SIN_EMPRESA" };
    if (otras.length > 0) return { ok: false, problema: "MAS_DE_UNA_EMPRESA" };
    if (empresa.estado !== "ACTIVE" || empresa.estado_tenant !== "ACTIVE") {
      return { ok: false, problema: "EMPRESA_NO_OPERA" };
    }
    const { rows: personas } = await cliente.query<{
      id: string;
      rol: "GERENTE" | "ADMINISTRADOR";
    }>(
      `SELECT m.persona_id AS id, m.rol
         FROM membresia m JOIN persona p ON p.id = m.persona_id
        WHERE m.empresa_id = $1 AND m.activo AND p.activo_global AND p.usuario_auth_id IS NOT NULL
          AND m.rol IN ('GERENTE', 'ADMINISTRADOR')
        ORDER BY (m.rol = 'GERENTE') DESC, m.creado_en, m.persona_id
        LIMIT 1`,
      [empresa.id],
    );
    const persona = personas[0];
    if (persona === undefined) return { ok: false, problema: "SIN_PERSONA_QUE_PUEDA_CARGAR" };
    const { rows: sucursales } = await cliente.query<{ id: string; nombre: string }>(
      "SELECT id, nombre FROM sucursal WHERE empresa_id = $1 ORDER BY nombre, id",
      [empresa.id],
    );
    return {
      ok: true,
      identidad: {
        empresaId: empresa.id,
        tenantId: empresa.tenant_id,
        marcaId: empresa.marca_id,
        persona,
        sucursales,
      },
    };
  } finally {
    await cliente.query("ROLLBACK").catch(() => undefined);
    await cliente.end();
  }
}
