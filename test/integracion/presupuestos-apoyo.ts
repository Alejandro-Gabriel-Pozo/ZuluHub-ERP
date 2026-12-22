import { randomUUID } from "node:crypto";
import { readdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type pg from "pg";
import { expect } from "vitest";
import { crearParte } from "./reservas-estadia-cliente-apoyo";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
import { acepta, type Mundo } from "./fiscal-apoyo";
import type { SesionDePrueba } from "./sesiones";

/**
 * Apoyo de las pruebas de presupuestos (migración y concurrencia): la migración y su reversión buscadas por el NOMBRE (el número definitivo se asigna al mergear), un cliente, y el alta como la hará
 * la aplicación (subir el contador, insertar el encabezado y sus renglones, todo en la misma transacción).
 */
function archivoDe(carpeta: string, sufijo: string): string {
  const hallados = readdirSync(join(CARPETA_DE_MIGRACIONES, carpeta)).filter((a) =>
    a.endsWith(sufijo),
  );
  if (hallados.length !== 1) throw new Error(`se esperaba un solo archivo *${sufijo}`);
  return join(carpeta, hallados[0] as string);
}
const MIGRACION = archivoDe(".", "_presupuestos.sql");
const REVERSION = archivoDe("reversiones", "_revertir_presupuestos.sql");
const leer = (archivo: string): Promise<string> =>
  readFile(join(CARPETA_DE_MIGRACIONES, archivo), "utf8");
export const revertirLosPresupuestos = () => leer(REVERSION);
export const aplicarLosPresupuestos = () => leer(MIGRACION);

const HUELLA = "a".repeat(64);
export const AHORA = "2026-12-22T12:00:00Z";

export async function crearCliente(
  dueno: pg.Client,
  mundo: Pick<Mundo, "empresa" | "persona">,
): Promise<string> {
  const id = await crearParte(dueno, mundo);
  await dueno.query(
    "insert into parte_rol (empresa_id, parte_id, rol, activo) values ($1, $2, 'CUSTOMER', true)",
    [mundo.empresa, id],
  );
  return id;
}

/** Sube el contador de la empresa y devuelve el número que toca. Se llama adentro de la transacción del alta. */
export async function siguienteNumero(s: SesionDePrueba, empresa: string): Promise<number> {
  acepta(
    await s.intentar(
      "insert into contador_de_presupuesto (empresa_id, ultimo) values ($1, 0) on conflict (empresa_id) do nothing",
      [empresa],
    ),
  );
  const r = await s.intentar(
    "update contador_de_presupuesto set ultimo = ultimo + 1 where empresa_id = $1 returning ultimo",
    [empresa],
  );
  acepta(r);
  return r.ok ? Number(r.rows[0]?.["ultimo"]) : 0;
}

type Columnas = Readonly<Record<string, unknown>>;

export function insertar(s: SesionDePrueba, tabla: string, fila: Columnas) {
  const columnas = Object.keys(fila);
  return s.intentar(
    `insert into ${tabla} (${columnas.join(",")}) values (${columnas.map((_, i) => `$${i + 1}`).join(",")})`,
    Object.values(fila),
  );
}

export const encabezado = (
  mundo: Pick<Mundo, "empresa" | "persona" | "sucursal">,
  parte: string,
  numero: number,
  extra: Columnas = {},
): Columnas => ({
  id: randomUUID(),
  empresa_id: mundo.empresa,
  sucursal_id: mundo.sucursal,
  numero,
  parte_id: parte,
  modo_de_precio: "IVA_INCLUIDO",
  total: "121.00",
  validez_hasta: "2027-01-31",
  titulo: "Presupuesto de prueba",
  huella: HUELLA,
  creado_por: mundo.persona,
  dado_de_alta_en: AHORA,
  ...extra,
});

export const seccion = (
  mundo: Pick<Mundo, "empresa">,
  presupuesto: string,
  extra: Columnas = {},
): Columnas => ({
  empresa_id: mundo.empresa,
  presupuesto_id: presupuesto,
  revision: 1,
  posicion: 1,
  titulo: "Restaurante",
  ...extra,
});

export const renglon = (
  mundo: Pick<Mundo, "empresa" | "sucursal">,
  presupuesto: string,
  extra: Columnas = {},
): Columnas => ({
  empresa_id: mundo.empresa,
  sucursal_id: mundo.sucursal,
  presupuesto_id: presupuesto,
  revision: 1,
  posicion: 1,
  seccion_posicion: 1,
  origen: "LIBRE",
  descripcion: "Servicio de alojamiento",
  cantidad: "1",
  precio_unitario: "121",
  alicuota: "21",
  importe: "121.00",
  ...extra,
});

/** El alta completa de un presupuesto de $121 con un renglón; devuelve su id. */
export async function darDeAlta(
  s: SesionDePrueba,
  mundo: Pick<Mundo, "empresa" | "persona" | "sucursal">,
  parte: string,
  extra: Columnas = {},
): Promise<string> {
  const fila = encabezado(mundo, parte, await siguienteNumero(s, mundo.empresa), extra);
  const id = String(fila["id"]);
  const r = await insertar(s, "presupuesto", fila);
  expect(r).toMatchObject({ ok: true });
  acepta(await insertar(s, "presupuesto_seccion", seccion(mundo, id)));
  acepta(await insertar(s, "presupuesto_renglon", renglon(mundo, id)));
  return id;
}
