import { laFamiliaTieneUnSoloPrecio, type PrecioDeMiembro } from "./precio-unico-de-la-familia";

/** Lo que la carta sabe de un miembro de familia para decidir cómo se dibuja la familia: su precio de lista y sus medidas con el precio de cada una (ya en texto, «$ 3.300»). */
export type MiembroParaLaForma = Readonly<{
  precio: PrecioDeMiembro;
  medidas: readonly Readonly<{ nombre: string; precio: string }>[];
}>;

/** Hasta cuántas medidas entran como columnas de la tabla; con más se dibuja una lista (maqueta `familias.html`, «Más de 3 medidas: lista»). */
export const MAXIMO_DE_COLUMNAS_DE_MEDIDAS = 3;

/**
 * Cómo se dibuja una familia en la carta (regla aprobada: maqueta `familias.html` y ficha FAM §2; dueño, 10/12/2026). La familia YA es un renglón (dos o más miembros visibles en la misma sección, decidido
 * antes por el servidor); acá solo se decide la forma:
 *  - todos con medidas, hasta 3 en total → `TABLA` (filas = productos, columnas = medidas, `celdas[i][j]` = el precio del producto i en la medida j o `null` si no la ofrece);
 *  - todos con medidas, más de 3 → `LISTA`;
 *  - ninguno con medidas y todos al mismo precio → `LINEA` (el nombre de la familia y el precio una vez);
 *  - ninguno con medidas y con precios distintos, o algunos con medidas y otros no → `SUELTOS` (cada producto en su línea, con el nombre completo).
 * Función pura y única: ni la pantalla ni la lectura repiten la regla.
 */
export type FormaDeLaFamilia =
  | Readonly<{ tipo: "SUELTOS" }>
  | Readonly<{ tipo: "LINEA" }>
  | Readonly<{ tipo: "LISTA" }>
  | Readonly<{
      tipo: "TABLA";
      medidas: readonly string[];
      celdas: readonly (readonly (string | null)[])[];
    }>;

/**
 * Las medidas de la tabla en un solo orden: el de cada producto se respeta, y una medida que solo tiene otro producto se acomoda justo después de la medida anterior de ese producto que ya está
 * (un producto con Chico y Grande y otro con las tres dan Chico, Mediano, Grande; no Chico, Grande, Mediano). Una medida es la misma si se llama igual.
 */
function medidasEnOrden(miembros: readonly MiembroParaLaForma[]): readonly string[] {
  const orden: string[] = [];
  for (const miembro of miembros) {
    let despuesDe = -1;
    for (const { nombre } of miembro.medidas) {
      const donde = orden.indexOf(nombre);
      if (donde >= 0) {
        despuesDe = donde;
        continue;
      }
      orden.splice(despuesDe + 1, 0, nombre);
      despuesDe += 1;
    }
  }
  return orden;
}

export function formaDeLaFamilia(miembros: readonly MiembroParaLaForma[]): FormaDeLaFamilia {
  if (miembros.length < 2) return { tipo: "SUELTOS" };
  const conMedidas = miembros.filter((m) => m.medidas.length > 0).length;
  if (conMedidas === 0) {
    return laFamiliaTieneUnSoloPrecio(miembros.map((m) => m.precio))
      ? { tipo: "LINEA" }
      : { tipo: "SUELTOS" };
  }
  if (conMedidas !== miembros.length) return { tipo: "SUELTOS" };
  const medidas = medidasEnOrden(miembros);
  if (medidas.length > MAXIMO_DE_COLUMNAS_DE_MEDIDAS) return { tipo: "LISTA" };
  return {
    tipo: "TABLA",
    medidas,
    celdas: miembros.map((m) =>
      medidas.map((nombre) => m.medidas.find((x) => x.nombre === nombre)?.precio ?? null),
    ),
  };
}
