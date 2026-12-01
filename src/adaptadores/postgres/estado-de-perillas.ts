import pg from "pg";

/**
 * Las perillas ajustadas de un cliente con base propia, para decidir qué falta ajustar. Solo lectura, con la cadena DIRECTA del dueño (las tablas tienen RLS forzada: se exige `rolsuper` o `rolbypassrls` y,
 * si no, falla en vez de decir «no hay nada»). Devuelve el último ajuste de cada perilla a nivel de TENANT (sin empresa) con su número, valor y vigencia, los tenants que hay y los administradores ADMIN
 * activos (el email es un dato personal: quien llama lo tapa y no lo imprime).
 */
export type EstadoDePerillas = Readonly<{
  tenants: readonly string[];
  ajustes: readonly Readonly<{
    perilla: string;
    numero: number;
    valor: string;
    vigenteDesde: Date;
  }>[];
  administradores: readonly string[];
}>;

export async function leerEstadoDePerillas(cadena: string): Promise<EstadoDePerillas> {
  const cliente = new pg.Client({ connectionString: cadena, connectionTimeoutMillis: 15_000 });
  await cliente.connect();
  try {
    const rol = await cliente.query<{ ve_todo: boolean }>(
      "SELECT (rolsuper OR rolbypassrls) AS ve_todo FROM pg_roles WHERE rolname = current_user",
    );
    if (rol.rows[0]?.ve_todo !== true) {
      throw new Error(
        "el rol de la cadena no ve todas las filas (sin rolsuper ni rolbypassrls): no se puede saber el estado de las perillas",
      );
    }
    const tenants = await cliente.query<{ id: string }>("SELECT id FROM tenant ORDER BY id");
    const ajustes = await cliente.query<{
      perilla: string;
      numero: number;
      valor: string;
      vigente_desde: Date;
    }>(
      `SELECT DISTINCT ON (perilla) perilla, numero, valor, vigente_desde
         FROM ajuste_de_perilla WHERE empresa_id IS NULL ORDER BY perilla, numero DESC`,
    );
    const admins = await cliente.query<{ email: string }>(
      "SELECT email FROM admin_plataforma WHERE activo AND rol = 'ADMIN' ORDER BY creado_en, email",
    );
    return {
      tenants: tenants.rows.map((t) => t.id),
      ajustes: ajustes.rows.map((a) => ({
        perilla: a.perilla,
        numero: a.numero,
        valor: a.valor,
        vigenteDesde: a.vigente_desde,
      })),
      administradores: admins.rows.map((a) => a.email),
    };
  } finally {
    await cliente.end();
  }
}
