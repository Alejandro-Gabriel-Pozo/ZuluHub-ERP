import type { ContextoOperativo } from "../../../contexto/contexto";
import { precioDeVentaDesdeTexto } from "../../../primitivas/dinero/precio-de-venta";
import { precioUnitarioATexto } from "../../../primitivas/dinero/precio-unitario";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import {
  claveDeNombre,
  nombreDeProductoDesdeTexto,
} from "../../../primitivas/texto/nombre-de-producto";
import type { ClaveAccion } from "../../../capacidades/modulos/catalogo";
import type { Auditoria } from "../../../puertos/auditoria";
import { esUuid, precioDeVentaId } from "../dominio/identificadores";
import type {
  ComboGuardado,
  RepositorioDeConjuntos,
} from "../persistencia/repositorio-de-conjuntos";
import type { RepositorioDePrecios } from "../persistencia/repositorio-de-precios";

/** Lo único que este archivo pide de la transacción del catálogo (se declara acá para que el archivo no dependa de sus hermanos). */
export type TxDeDatos = Readonly<{
  precios: Pick<RepositorioDePrecios, "obtener" | "ultimaDelAlcance" | "insertar">;
  conjuntos: Pick<RepositorioDeConjuntos, "renombrar">;
  auditoria: Auditoria;
}>;

/** Los rechazos propios de los datos; todos son errores del catálogo (`ErrorDeCatalogo`). */
export type ErrorDeDatos =
  | "IDENTIFICADOR_INVALIDO"
  | "NOMBRE_DE_PRODUCTO_INVALIDO"
  | "PRECIO_INVALIDO"
  | "CONJUNTO_DESACTUALIZADO"
  | "ID_REUTILIZADO"
  | "PRODUCTO_NO_ENCONTRADO";

/** El guard del servidor con las acciones que se piden (lo cablea `conjuntos.ts` con `autorizar`): devuelve su motivo de rechazo tal cual. */
export type ExigirAcciones<E> = (
  acciones: readonly [ClaveAccion, ...ClaveAccion[]],
) => Promise<Resultado<null, E>>;

type R<S, E = never> = Resultado<S, ErrorDeDatos | E>;

/**
 * El nombre y el precio de una promoción tal como los vio quien edita (DEC-CAT-067). Todo o nada junto con el contenido: es parte de la misma entrada de
 * `guardarConjunto`, en la misma transacción. `nombreEsperado` y `precioIdEsperado` son el control de versión de cada campo; `precioId` lo manda la aplicación
 * y es la clave de idempotencia de la fila de precio nueva.
 */
export type DatosDeConjunto = Readonly<{
  nombre: string;
  nombreEsperado: string;
  /** Texto decimal exacto, ARS con IVA incluido. */
  precio: string;
  precioId: string;
  /** La fila de precio de la empresa que vio quien edita (`null` si no había ninguna). */
  precioIdEsperado: string | null;
}>;

/** Lo que de verdad cambia (`null`: ese campo queda como está). */
export type CambioDeDatos = Readonly<{
  nombre: Readonly<{ anterior: string; nuevo: string }> | null;
  precio: Readonly<{
    anteriorId: string | null;
    anterior: string | null;
    nuevoId: string;
    nuevo: string;
  }> | null;
}>;

/**
 * Decide qué cambia, SIN escribir (todo se valida antes de la primera escritura, así que un rechazo no deja nada a medias). Cada campo se compara con lo vigente:
 * si ya es lo pedido no cambia ni exige versión (un reintento tras un éxito no da un falso conflicto); si cambia, la versión que vio quien edita tiene que ser la
 * vigente (`CONJUNTO_DESACTUALIZADO`). El precio, además, exige `productos.cambiar_precio` (se pide solo cuando el precio cambia de verdad) y un `precioId`
 * ya usado con otro contenido es `ID_REUTILIZADO`.
 */
export async function planearLosDatos<E>(
  tx: TxDeDatos,
  contexto: ContextoOperativo,
  combo: ComboGuardado,
  datos: DatosDeConjunto,
  exigir: ExigirAcciones<E>,
): Promise<R<CambioDeDatos, E>> {
  const { empresaId } = contexto;
  if (!esUuid(datos.precioId)) return err("IDENTIFICADOR_INVALIDO");
  const nombre = nombreDeProductoDesdeTexto(datos.nombre);
  if (!nombre.ok) return err("NOMBRE_DE_PRODUCTO_INVALIDO");
  const leido = precioDeVentaDesdeTexto(datos.precio);
  if (!leido.ok) return err("PRECIO_INVALIDO");
  const precio = precioUnitarioATexto(leido.valor);

  let cambioDeNombre: CambioDeDatos["nombre"] = null;
  if (nombre.valor !== combo.nombre) {
    if (datos.nombreEsperado !== combo.nombre) return err("CONJUNTO_DESACTUALIZADO");
    cambioDeNombre = { anterior: combo.nombre, nuevo: nombre.valor };
  }

  const repetida = await tx.precios.obtener(empresaId, datos.precioId);
  if (repetida !== null) {
    const igual =
      repetida.productoId === combo.id &&
      repetida.opcionId === null &&
      repetida.sucursalId === null &&
      repetida.precio === precio;
    return igual ? ok({ nombre: cambioDeNombre, precio: null }) : err("ID_REUTILIZADO");
  }
  const ultima = await tx.precios.ultimaDelAlcance(empresaId, combo.id, null, null);
  if (ultima !== null && ultima.precio === precio) {
    return ok({ nombre: cambioDeNombre, precio: null });
  }
  const permiso = await exigir(["productos.editar", "productos.cambiar_precio"]);
  if (!permiso.ok) return permiso;
  if ((ultima === null ? null : ultima.id) !== datos.precioIdEsperado) {
    return err("CONJUNTO_DESACTUALIZADO");
  }
  return ok({
    nombre: cambioDeNombre,
    precio: {
      anteriorId: ultima === null ? null : ultima.id,
      anterior: ultima === null ? null : ultima.precio,
      nuevoId: datos.precioId,
      nuevo: precio,
    },
  });
}

/** Escribe lo que `planearLosDatos` decidió y audita un registro por cada campo que cambió (quién, cuándo —lo pone la auditoría— y valor anterior y nuevo). */
export async function aplicarLosDatos(
  tx: TxDeDatos,
  contexto: ContextoOperativo,
  combo: ComboGuardado,
  cambio: CambioDeDatos,
): Promise<R<null>> {
  const { empresaId } = contexto;
  if (cambio.nombre !== null) {
    const hecho = await tx.conjuntos.renombrar(
      empresaId,
      combo.id,
      cambio.nombre.nuevo,
      claveDeNombre(cambio.nombre.nuevo),
    );
    if (hecho === null) return err("PRODUCTO_NO_ENCONTRADO");
    await tx.auditoria.registrar({
      empresaId,
      actorPersonaId: contexto.personaId,
      accion: "CONJUNTO_RENOMBRADO",
      entidad: "producto",
      entidadId: combo.id,
      antes: { nombre: cambio.nombre.anterior },
      despues: { nombre: cambio.nombre.nuevo },
    });
  }
  if (cambio.precio !== null) {
    const fila = await tx.precios.insertar(empresaId, {
      id: precioDeVentaId(cambio.precio.nuevoId),
      productoId: combo.id,
      opcionId: null,
      sucursalId: null,
      precio: cambio.precio.nuevo,
      unidadId: "UNIDAD",
      pasoMinimo: "1",
      ahora: contexto.ahora,
      cargadoPor: contexto.personaId,
    });
    // Se miró que no existía dentro de esta misma transacción: un `precioId` que aparece ahora es de otro.
    if (fila === null) return err("ID_REUTILIZADO");
    await tx.auditoria.registrar({
      empresaId,
      actorPersonaId: contexto.personaId,
      accion: "CONJUNTO_PRECIO_CAMBIADO",
      entidad: "producto",
      entidadId: combo.id,
      antes: { precioId: cambio.precio.anteriorId, precio: cambio.precio.anterior },
      despues: { precioId: fila.id, precio: cambio.precio.nuevo },
    });
  }
  return ok(null);
}
