import type { ComponenteDeConjunto } from "../../src/modulos/catalogo/dominio/conjuntos";
import { productoId } from "../../src/modulos/catalogo/dominio/identificadores";
import { ok } from "../../src/primitivas/resultado/resultado";
import { nombreAlAzarDeProducto } from "./catalogo-apoyo";
import { nuevoId, valorDe, type EscenarioDeVentas, type MundoDeVentas } from "./ventas-apoyo";

const DESDE = "2026-01-01T00:00:00Z";

/**
 * Un combo (promoción) para vender en las pruebas de ventas: el producto CONJUNTO y su versión con el repositorio real del catálogo, en una transacción con el
 * contexto firmado del administrador (la base exige que la versión la cree la persona del contexto), y su precio de la empresa. Es lo que deja `crearConjunto`
 * (probado en `combos-casos-de-uso.test.ts`) sin pasar por la perilla del plan, que no se exige para vender (P21).
 */
export async function crearComboParaVender(
  m: MundoDeVentas,
  e: EscenarioDeVentas,
  componentes: readonly ComponenteDeConjunto[],
  precio = "5000",
): Promise<string> {
  const id = nuevoId();
  const nombre = nombreAlAzarDeProducto("Promo");
  valorDe(
    await m.entorno.ejecutar({ contexto: e.administrador }, async (tx) => {
      await tx.conjuntos.insertarCombo(e.administrador.empresaId, {
        id: productoId(id),
        nombre,
        nombreClave: nombre.normalize("NFC").toLowerCase(),
        creadoPor: e.administrador.personaId,
      });
      await tx.conjuntos.insertarVersion(e.administrador.empresaId, {
        id: nuevoId(),
        productoId: productoId(id),
        numero: 1,
        componentes,
        creadaPor: e.administrador.personaId,
        creadaEn: e.administrador.ahora,
      });
      return ok(null);
    }),
  );
  await m.precio({ empresa: e.empresa, producto: id, precio, desde: DESDE });
  return id;
}

/** Una versión nueva del combo (lo que deja `guardarConjunto`). */
export async function nuevaVersionDelCombo(
  m: MundoDeVentas,
  e: EscenarioDeVentas,
  combo: string,
  numero: number,
  componentes: readonly ComponenteDeConjunto[],
): Promise<void> {
  valorDe(
    await m.entorno.ejecutar({ contexto: e.administrador }, async (tx) => {
      await tx.conjuntos.insertarVersion(e.administrador.empresaId, {
        id: nuevoId(),
        productoId: productoId(combo),
        numero,
        componentes,
        creadaPor: e.administrador.personaId,
        creadaEn: e.administrador.ahora,
      });
      return ok(null);
    }),
  );
}

/** Una sección de la carta de la empresa (lo que el lugar «a elegir» nombra). */
export async function seccionParaCombos(
  m: MundoDeVentas,
  empresa: string,
  nombre: string,
): Promise<string> {
  const id = nuevoId();
  await m.dueno.query(
    "insert into seccion_de_vidriera (id, empresa_id, nombre, nombre_clave, orden) values ($1, $2, $3, $4, 0)",
    [id, empresa, nombre, nombre.toLowerCase()],
  );
  return id;
}
