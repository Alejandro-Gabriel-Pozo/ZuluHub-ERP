/**
 * El conteo de filas por tabla de UNA empresa, para comprobar que un rechazo no escribe NADA (ni comprobante, ni importes, ni libro de saldos, ni pagos, ni Caja, ni auditoría, ni registro de idempotencia) y qué escribe una carga que sí entra.
 * Recorre todas las tablas con `empresa_id`; una tabla nueva que escriba una carga queda cubierta sin tocar la prueba.
 */
type Consulta = <T extends Record<string, unknown>>(
  texto: string,
  parametros?: unknown[],
) => Promise<T[]>;

export async function contarFilasDeLaEmpresa(
  filas: Consulta,
  empresa: string,
): Promise<Readonly<Record<string, number>>> {
  const tablas = await filas<{ t: string }>(
    "select table_name as t from information_schema.columns where table_schema = 'public' and column_name = 'empresa_id' order by 1",
  );
  const salida: Record<string, number> = {};
  for (const { t } of tablas) {
    const [fila] = await filas<{ n: string }>(
      `select count(*)::text as n from "${t}" where empresa_id = $1`,
      [empresa],
    );
    salida[t] = Number(fila?.n);
  }
  return salida;
}

/** Lo que cambió entre dos conteos: tabla → filas de más (solo las que cambiaron). Vacío = no se escribió nada. */
export const diferenciaDeConteos = (
  antes: Readonly<Record<string, number>>,
  despues: Readonly<Record<string, number>>,
): Readonly<Record<string, number>> =>
  Object.fromEntries(
    Object.keys(despues)
      .map((t) => [t, (despues[t] ?? 0) - (antes[t] ?? 0)] as const)
      .filter(([, n]) => n !== 0),
  );
