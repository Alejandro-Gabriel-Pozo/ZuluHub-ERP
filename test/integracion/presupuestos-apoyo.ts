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
/**
 * Quitar y volver a poner los presupuestos (0218) junto con lo que cuelga de `presupuesto`: la emisión firmada (0224), la marca de aceptado vencido (0220) y la respuesta sin envío (0236). Se revierte del último al primero y se
 * aplica al revés. Una migración nueva que apunte a `presupuesto` se suma acá: si no, la reversión de 0218 falla en quien use estos ayudantes.
 */
const EN_ORDEN = [
  { migracion: MIGRACION, reversion: REVERSION },
  {
    migracion: archivoDe(".", "_aceptar_presupuesto_vencido.sql"),
    reversion: archivoDe("reversiones", "_revertir_aceptar_presupuesto_vencido.sql"),
  },
  {
    migracion: archivoDe(".", "_emision_de_presupuesto.sql"),
    reversion: archivoDe("reversiones", "_revertir_emision_de_presupuesto.sql"),
  },
  {
    migracion: archivoDe(".", "_referencia_de_presupuesto.sql"),
    reversion: archivoDe("reversiones", "_revertir_referencia_de_presupuesto.sql"),
  },
  {
    migracion: archivoDe(".", "_respuesta_sin_envio.sql"),
    reversion: archivoDe("reversiones", "_revertir_respuesta_sin_envio.sql"),
  },
  {
    migracion: archivoDe(".", "_datos_de_cobro_solo_gerente.sql"),
    reversion: archivoDe("reversiones", "_revertir_datos_de_cobro_solo_gerente.sql"),
  },
  {
    migracion: archivoDe(".", "_titular_y_cargo_solo_gerente.sql"),
    reversion: archivoDe("reversiones", "_revertir_titular_y_cargo_solo_gerente.sql"),
  },
];
const juntos = async (archivos: readonly string[]) =>
  (await Promise.all(archivos.map(leer))).join("\n");
export const revertirLosPresupuestos = () => juntos(EN_ORDEN.map((x) => x.reversion).reverse());
export const aplicarLosPresupuestos = () => juntos(EN_ORDEN.map((x) => x.migracion));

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

/** La plantilla (una vez por empresa) y la emisión de la revisión vigente: sin ellas la base no deja pasar a ENVIADO (0224). Todo inventado; no hay PDF real. */
export async function sembrarEmision(
  s: SesionDePrueba,
  mundo: Pick<Mundo, "empresa" | "persona">,
  presupuestoId: string,
): Promise<void> {
  const imagen = randomUUID();
  const plantilla = randomUUID();
  const emision = randomUUID();
  const clave = (id: string) => `archivos/${mundo.empresa}/${id}`;
  acepta(
    await insertar(s, "archivo_de_presupuesto", {
      id: imagen,
      empresa_id: mundo.empresa,
      tipo_de_contenido: "image/png",
      tamano_en_bytes: 10,
      huella_sha256: randomUUID().replaceAll("-", "").repeat(2),
      clave_del_objeto: clave(imagen),
      cargado_por: mundo.persona,
    }),
  );
  const previas = await s.intentar(
    "select coalesce(max(version), 0)::int as v from plantilla_de_presupuesto where empresa_id = $1",
    [mundo.empresa],
  );
  acepta(previas);
  acepta(
    await insertar(s, "plantilla_de_presupuesto", {
      id: plantilla,
      empresa_id: mundo.empresa,
      version: (previas.ok ? Number(previas.rows[0]?.["v"]) : 0) + 1,
      firmante: "Persona de Prueba",
      cargo: "Gerencia",
      firma_id: imagen,
      huella: HUELLA,
      creada_por: mundo.persona,
    }),
  );
  acepta(
    await s.intentar(
      `insert into emision_de_presupuesto (id, empresa_id, sucursal_id, presupuesto_id, revision, plantilla_id, razon_social, cuit, domicilio, tamano_en_bytes, huella_sha256, clave_del_objeto, firmada_por, firmada_en)
       select $1, empresa_id, sucursal_id, id, revision, $3, 'Hostería de Prueba', '30123456781', 'Calle Falsa 123', 10, $4, $5, $6, $7 from presupuesto where id = $2`,
      [emision, presupuestoId, plantilla, HUELLA, clave(emision), mundo.persona, AHORA],
    ),
  );
}
