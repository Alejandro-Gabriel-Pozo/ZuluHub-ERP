import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type pg from "pg";

/** Sin importar otro apoyo: este lo usan muchas pruebas y no tiene que acercarles el resto del sistema. */
const CARPETA_DE_MIGRACIONES = fileURLToPath(new URL("../../migraciones", import.meta.url));

/**
 * Apoyo para las pruebas de migraciones anteriores a 0365 (la que renombró «carta» a «vidriera»). Las reversiones van de la última a la primera: antes de revertir una migración vieja, que nombra las tablas y
 * columnas como se llamaban entonces, hay que revertir 0365. Volver a aplicar las migraciones pendientes (`reaplicarMigraciones`) la repone junto con las demás.
 */
export const MIGRACION_DEL_RENOMBRE = "0365_renombrar_carta_a_vidriera.sql";

export const sqlDeLaReversionDelRenombre = async (): Promise<string> =>
  // La política de 0482 sobre `vidriera_publica` es posterior al renombre y su nombre es nuevo: sin quitarla, la reversión del renombre frena.
  `DROP POLICY IF EXISTS vidriera_publica_publico_de_sitio ON vidriera_publica;\n${await readFile(
    join(CARPETA_DE_MIGRACIONES, "reversiones", "0365_revertir_renombrar_carta_a_vidriera.sql"),
    "utf8",
  )}`;

/** Deja la base con los nombres anteriores a 0365. Repetirla no hace nada. */
export async function revertirElRenombre(cliente: pg.Client): Promise<void> {
  // 0482 y 0483 crean políticas sobre `vidriera_publica` y `portal_tarjeta`: son posteriores y se revierten antes (si están aplicadas), de la última a la primera.
  for (const [politica, reversion] of [
    ["categoria_de_recurso_publico_de_sitio", "0483_revertir_lectura_publica_del_alojamiento.sql"],
    ["sitio_de_empresa_publico_de_sitio", "0482_revertir_lectura_publica_del_sitio.sql"],
  ] as const) {
    const { rows } = await cliente.query<{ hay: boolean }>(
      "select exists (select 1 from pg_policies where policyname = $1) as hay",
      [politica],
    );
    if (rows[0]?.hay === true) {
      await cliente.query(
        await readFile(join(CARPETA_DE_MIGRACIONES, "reversiones", reversion), "utf8"),
      );
    }
  }
  await cliente.query(await sqlDeLaReversionDelRenombre());
}

/** El nombre que tiene desde 0365 una restricción que una migración anterior declaró con «carta». */
export function nombreDesdeElRenombre(nombre: string): string {
  return nombre
    .replace("identidad_de_carta_empresa", "identidad_de_vidriera_de_empresa")
    .replace("lugar_en_carta_de_producto", "lugar_en_vidriera_de_producto")
    .replace("lugar_en_carta_pk", "lugar_en_vidriera_pk")
    .replace("conjunto_en_la_carta", "conjunto_en_la_vidriera")
    .replace("seccion_de_carta", "seccion_de_vidriera")
    .replace("carta_publica", "vidriera_publica")
    .replace("descripcion_en_carta", "descripcion_en_vidriera")
    .replace("se_muestra_en_carta", "se_muestra_en_vidriera")
    .replace("agrupar_en_carta", "agrupar_en_vidriera")
    .replace("forma_en_la_carta", "forma_en_la_vidriera")
    .replace("fuera_de_carta", "fuera_de_vidriera");
}
