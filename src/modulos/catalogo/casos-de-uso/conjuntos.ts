import type { ContextoOperativo } from "../../../contexto/contexto";
import { precioDeVentaDesdeTexto } from "../../../primitivas/dinero/precio-de-venta";
import { precioUnitarioATexto } from "../../../primitivas/dinero/precio-unitario";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import {
  claveDeNombre,
  nombreDeProductoDesdeTexto,
} from "../../../primitivas/texto/nombre-de-producto";
import { esUuid, precioDeVentaId, productoId, type ProductoId } from "../dominio/identificadores";
import { autorizar, exigirAlcanceTotal, traducir } from "./comun";
import {
  contenidoParaAuditar,
  exigirLaPerilla,
  mismoContenido,
  validarElContenido,
  type EntradaDeLugar,
} from "./contenido-de-conjunto";
import type { DependenciasDeCatalogo, TxDeCatalogo } from "./contrato";
import type { ErrorDeCatalogo } from "./errores";

type R<S> = Resultado<S, ErrorDeCatalogo>;

/**
 * Los combos (E8 §3.3 y §11; 0181): crear, guardar el contenido (versión nueva), pausar y reactivar. Permisos SIN acciones nuevas (dueño vía Padre, 14/12/2026,
 * DEC-CAT-055; `conjuntos.editar_contenido` se retiró el 23/11/2026): crear = `productos.crear` y `productos.cambiar_precio` (nace con su precio), guardar el
 * contenido = `productos.editar`, pausar y reactivar = `productos.desactivar` y `productos.reactivar`. Crear y cambiar el contenido exigen la perilla `conjuntos` del
 * plan (extra, apagada de base); pausar y reactivar no (una baja de plan no deja colgado lo ya cargado). Todo en la transacción serializable del adaptador, con
 * auditoría en la misma transacción. El precio y el contenido NUNCA salen de la pantalla sin validar: el contenido se valida contra los productos de la empresa en
 * esta transacción (`validarLugarFijo`, `validarPlatoDeLista`) y la base repite lo esencial (0181).
 */

export type { EntradaDeLugar } from "./contenido-de-conjunto";

export type EntradaDeCrearConjunto = Readonly<{
  /** Los tres `id` los manda la aplicación: son la clave de idempotencia del alta (el combo, su precio de la empresa y su versión 1). */
  id: string;
  precioId: string;
  versionId: string;
  nombre: string;
  /** Texto decimal exacto, ARS con IVA incluido: el precio del combo para toda la empresa. */
  precio: string;
  componentes: readonly EntradaDeLugar[];
}>;

export type SalidaDeCrearConjunto = Readonly<{
  productoId: ProductoId;
  version: number;
  yaExistia: boolean;
}>;

export type EntradaDeGuardarConjunto = Readonly<{
  productoId: string;
  /** El `id` de la versión nueva lo manda la aplicación. */
  versionId: string;
  /** El número de la versión vigente que vio quien edita (control de versión): otro número → `CONJUNTO_DESACTUALIZADO`. */
  versionEsperada: number;
  componentes: readonly EntradaDeLugar[];
}>;

export type SalidaDeGuardarConjunto = Readonly<{ version: number; yaExistia: boolean }>;

export type EntradaDeEstadoDeConjunto = Readonly<{ productoId: string }>;
export type SalidaDeEstadoDeConjunto = Readonly<{ yaEstaba: boolean }>;

/**
 * `crearConjunto`: el producto CONJUNTO, su precio de la empresa y la versión 1, todo junto. Orden: guard (`productos.crear` y `productos.cambiar_precio`), alcance
 * TODAS, la perilla `conjuntos`, los `id`, el nombre (la primitiva del producto), el precio y el contenido. Repetición: el mismo `id` con el mismo nombre, precio y
 * contenido → `yaExistia` sin escribir; con otra cosa, o un `id` de otro producto → `ID_REUTILIZADO`. Un nombre ya usado por cualquier producto de la empresa →
 * `PRODUCTO_DUPLICADO` (la única de la base). Audita `CONJUNTO_CREADO`.
 */
async function crear(
  tx: TxDeCatalogo,
  dependencias: DependenciasDeCatalogo,
  contexto: ContextoOperativo,
  entrada: EntradaDeCrearConjunto,
): Promise<R<SalidaDeCrearConjunto>> {
  const { empresaId } = contexto;
  const permiso = await autorizar(tx, contexto, dependencias.reglas, [
    "productos.crear",
    "productos.cambiar_precio",
  ]);
  if (!permiso.ok) return permiso;
  const alcance = await exigirAlcanceTotal(tx, contexto);
  if (!alcance.ok) return alcance;
  const perilla = await exigirLaPerilla(tx, contexto);
  if (!perilla.ok) return perilla;
  if (![entrada.id, entrada.precioId, entrada.versionId].every(esUuid)) {
    return err("IDENTIFICADOR_INVALIDO");
  }
  const nombre = nombreDeProductoDesdeTexto(entrada.nombre);
  if (!nombre.ok) return err("NOMBRE_DE_PRODUCTO_INVALIDO");
  const leido = precioDeVentaDesdeTexto(entrada.precio);
  if (!leido.ok) return err("PRECIO_INVALIDO");
  const precio = precioUnitarioATexto(leido.valor);
  const contenido = await validarElContenido(tx, contexto, entrada.componentes);
  if (!contenido.ok) return contenido;

  const id = productoId(entrada.id);
  const insertado = await tx.conjuntos.insertarCombo(empresaId, {
    id,
    nombre: nombre.valor,
    nombreClave: claveDeNombre(nombre.valor),
    creadoPor: contexto.personaId,
  });
  if (!insertado) {
    const combo = await tx.conjuntos.obtener(empresaId, id);
    const version = combo === null ? null : await tx.conjuntos.ultimaVersion(empresaId, id);
    const fila = await tx.precios.obtener(empresaId, entrada.precioId);
    const igual =
      combo !== null &&
      combo.nombre === nombre.valor &&
      version !== null &&
      version.id === entrada.versionId &&
      mismoContenido(version.componentes, contenido.valor) &&
      fila !== null &&
      fila.productoId === id &&
      fila.sucursalId === null &&
      fila.precio === precio;
    return igual
      ? ok({ productoId: id, version: version.numero, yaExistia: true })
      : err("ID_REUTILIZADO");
  }
  const fila = await tx.precios.insertar(empresaId, {
    id: precioDeVentaId(entrada.precioId),
    productoId: id,
    opcionId: null,
    sucursalId: null,
    precio,
    unidadId: "UNIDAD",
    pasoMinimo: "1",
    ahora: contexto.ahora,
    cargadoPor: contexto.personaId,
  });
  // El combo es nuevo en esta transacción: un `precioId` que ya existe es de otro producto.
  if (fila === null) return err("ID_REUTILIZADO");
  await tx.conjuntos.insertarVersion(empresaId, {
    id: entrada.versionId,
    productoId: id,
    numero: 1,
    componentes: contenido.valor,
    creadaPor: contexto.personaId,
    creadaEn: contexto.ahora,
  });
  await tx.auditoria.registrar({
    empresaId,
    actorPersonaId: contexto.personaId,
    accion: "CONJUNTO_CREADO",
    entidad: "producto",
    entidadId: id,
    despues: {
      nombre: nombre.valor,
      precio,
      precioId: fila.id,
      versionId: entrada.versionId,
      version: 1,
      componentes: contenidoParaAuditar(contenido.valor),
    },
  });
  return ok({ productoId: id, version: 1, yaExistia: false });
}

/**
 * `guardarConjunto`: el contenido completo como versión NUEVA (lo ya vendido conserva la suya). Orden: guard (`productos.editar`), alcance TODAS, la perilla, bloquear
 * el combo (`FOR UPDATE`: dos guardados a la vez se ordenan acá y en la base), validar el contenido; si es IGUAL al vigente → `yaExistia` sin versión nueva (se mira
 * antes que la versión esperada, para que el segundo clic no dé un falso conflicto); si la vigente no es la esperada → `CONJUNTO_DESACTUALIZADO`. Audita
 * `CONJUNTO_GUARDADO` con antes y después.
 */
async function guardar(
  tx: TxDeCatalogo,
  dependencias: DependenciasDeCatalogo,
  contexto: ContextoOperativo,
  entrada: EntradaDeGuardarConjunto,
): Promise<R<SalidaDeGuardarConjunto>> {
  const { empresaId } = contexto;
  const permiso = await autorizar(tx, contexto, dependencias.reglas, ["productos.editar"]);
  if (!permiso.ok) return permiso;
  const alcance = await exigirAlcanceTotal(tx, contexto);
  if (!alcance.ok) return alcance;
  const perilla = await exigirLaPerilla(tx, contexto);
  if (!perilla.ok) return perilla;
  if (!esUuid(entrada.productoId) || !esUuid(entrada.versionId)) {
    return err("IDENTIFICADOR_INVALIDO");
  }
  const combo = await tx.conjuntos.bloquear(empresaId, entrada.productoId);
  if (combo === null) return err("PRODUCTO_NO_ENCONTRADO");
  const contenido = await validarElContenido(tx, contexto, entrada.componentes);
  if (!contenido.ok) return contenido;
  const vigente = await tx.conjuntos.ultimaVersion(empresaId, combo.id);
  if (vigente !== null && mismoContenido(vigente.componentes, contenido.valor)) {
    return ok({ version: vigente.numero, yaExistia: true });
  }
  const numero = vigente === null ? 0 : vigente.numero;
  if (numero !== entrada.versionEsperada) return err("CONJUNTO_DESACTUALIZADO");
  await tx.conjuntos.insertarVersion(empresaId, {
    id: entrada.versionId,
    productoId: combo.id,
    numero: numero + 1,
    componentes: contenido.valor,
    creadaPor: contexto.personaId,
    creadaEn: contexto.ahora,
  });
  await tx.auditoria.registrar({
    empresaId,
    actorPersonaId: contexto.personaId,
    accion: "CONJUNTO_GUARDADO",
    entidad: "producto",
    entidadId: combo.id,
    antes:
      vigente === null
        ? null
        : { version: vigente.numero, componentes: contenidoParaAuditar(vigente.componentes) },
    despues: {
      versionId: entrada.versionId,
      version: numero + 1,
      componentes: contenidoParaAuditar(contenido.valor),
    },
  });
  return ok({ version: numero + 1, yaExistia: false });
}

/**
 * Pausar (`productos.desactivar`) o reactivar (`productos.reactivar`) un combo (S-3: «Pausado» es el producto inactivo; nada se borra). Sin la perilla: una baja de
 * plan no deja colgado lo ya cargado. Ya en ese estado → `yaEstaba` sin escribir ni auditar. Lo ya agregado a una cuenta conserva lo que vendió. Audita
 * `CONJUNTO_PAUSADO` o `CONJUNTO_REACTIVADO`.
 */
async function cambiarEstado(
  tx: TxDeCatalogo,
  dependencias: DependenciasDeCatalogo,
  contexto: ContextoOperativo,
  entrada: EntradaDeEstadoDeConjunto,
  activo: boolean,
): Promise<R<SalidaDeEstadoDeConjunto>> {
  const { empresaId } = contexto;
  const permiso = await autorizar(tx, contexto, dependencias.reglas, [
    activo ? "productos.reactivar" : "productos.desactivar",
  ]);
  if (!permiso.ok) return permiso;
  const alcance = await exigirAlcanceTotal(tx, contexto);
  if (!alcance.ok) return alcance;
  if (!esUuid(entrada.productoId)) return err("IDENTIFICADOR_INVALIDO");
  const combo = await tx.conjuntos.bloquear(empresaId, entrada.productoId);
  if (combo === null) return err("PRODUCTO_NO_ENCONTRADO");
  if (combo.activo === activo) return ok({ yaEstaba: true });
  await tx.conjuntos.cambiarActivo(empresaId, combo.id, activo);
  await tx.auditoria.registrar({
    empresaId,
    actorPersonaId: contexto.personaId,
    accion: activo ? "CONJUNTO_REACTIVADO" : "CONJUNTO_PAUSADO",
    entidad: "producto",
    entidadId: combo.id,
    antes: { activo: combo.activo },
    despues: { activo },
  });
  return ok({ yaEstaba: false });
}

export function armarCrearConjunto(dependencias: DependenciasDeCatalogo) {
  return async function crearConjunto(
    contexto: ContextoOperativo,
    entrada: EntradaDeCrearConjunto,
  ): Promise<R<SalidaDeCrearConjunto>> {
    const resultado = await dependencias.transacciones.ejecutar({ contexto }, (tx) =>
      crear(tx, dependencias, contexto, entrada),
    );
    return traducir(resultado);
  };
}

export function armarGuardarConjunto(dependencias: DependenciasDeCatalogo) {
  return async function guardarConjunto(
    contexto: ContextoOperativo,
    entrada: EntradaDeGuardarConjunto,
  ): Promise<R<SalidaDeGuardarConjunto>> {
    const resultado = await dependencias.transacciones.ejecutar({ contexto }, (tx) =>
      guardar(tx, dependencias, contexto, entrada),
    );
    return traducir(resultado);
  };
}

export function armarPausarConjunto(dependencias: DependenciasDeCatalogo) {
  return async function pausarConjunto(
    contexto: ContextoOperativo,
    entrada: EntradaDeEstadoDeConjunto,
  ): Promise<R<SalidaDeEstadoDeConjunto>> {
    const resultado = await dependencias.transacciones.ejecutar({ contexto }, (tx) =>
      cambiarEstado(tx, dependencias, contexto, entrada, false),
    );
    return traducir(resultado);
  };
}

export function armarReactivarConjunto(dependencias: DependenciasDeCatalogo) {
  return async function reactivarConjunto(
    contexto: ContextoOperativo,
    entrada: EntradaDeEstadoDeConjunto,
  ): Promise<R<SalidaDeEstadoDeConjunto>> {
    const resultado = await dependencias.transacciones.ejecutar({ contexto }, (tx) =>
      cambiarEstado(tx, dependencias, contexto, entrada, true),
    );
    return traducir(resultado);
  };
}
