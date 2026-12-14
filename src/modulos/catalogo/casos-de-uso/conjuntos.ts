import { exigirPerilla } from "../../../capacidades/planes/derechos";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { precioDeVentaDesdeTexto } from "../../../primitivas/dinero/precio-de-venta";
import { precioUnitarioATexto } from "../../../primitivas/dinero/precio-unitario";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import {
  claveDeNombre,
  nombreDeProductoDesdeTexto,
} from "../../../primitivas/texto/nombre-de-producto";
import {
  validarContenidoDeConjunto,
  validarLugarFijo,
  validarPlatoDeLista,
  type ComponenteDeConjunto,
  type ErrorDeContenido,
  type ErrorDeLugar,
} from "../dominio/conjuntos";
import {
  esUuid,
  opcionId,
  precioDeVentaId,
  productoId,
  seccionDeCartaId,
  type ProductoId,
} from "../dominio/identificadores";
import { autorizar, exigirAlcanceTotal, traducir } from "./comun";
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

/** Un lugar como lo manda quien carga el combo (todo texto). La posición es el lugar en la lista (desde 1). */
export type EntradaDeLugar =
  | Readonly<{
      tipo: "FIJO";
      cantidad: number;
      productoId: string;
      varianteOpcionId?: string | null | undefined;
    }>
  | Readonly<{
      tipo: "ELECCION_EN_SECCION";
      cantidad: number;
      seccionDeCartaId: string;
      platos?:
        | readonly Readonly<{
            productoId: string;
            varianteOpcionId?: string | null | undefined;
            opcionIds?: readonly string[] | undefined;
          }>[]
        | undefined;
    }>;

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

/** Los `id` del pedido, leídos: un texto que no es un uuid no puede ser el id de nada. */
function leerLugares(
  lugares: readonly EntradaDeLugar[],
): Resultado<readonly ComponenteDeConjunto[], "IDENTIFICADOR_INVALIDO"> {
  const ids: string[] = [];
  const componentes = lugares.map((l): ComponenteDeConjunto => {
    if (l.tipo === "FIJO") {
      const variante = l.varianteOpcionId ?? null;
      ids.push(l.productoId, ...(variante === null ? [] : [variante]));
      return {
        tipo: "FIJO",
        cantidad: l.cantidad,
        productoId: productoId(l.productoId),
        varianteOpcionId: variante === null ? null : opcionId(variante),
      };
    }
    const platos = (l.platos ?? []).map((p) => {
      const variante = p.varianteOpcionId ?? null;
      const opciones = p.opcionIds ?? [];
      ids.push(p.productoId, ...(variante === null ? [] : [variante]), ...opciones);
      return {
        productoId: productoId(p.productoId),
        varianteOpcionId: variante === null ? null : opcionId(variante),
        opcionIds: opciones.map(opcionId),
      };
    });
    ids.push(l.seccionDeCartaId);
    return {
      tipo: "ELECCION_EN_SECCION",
      cantidad: l.cantidad,
      seccionDeCartaId: seccionDeCartaId(l.seccionDeCartaId),
      platos,
    };
  });
  return ids.every(esUuid) ? ok(componentes) : err("IDENTIFICADOR_INVALIDO");
}

/**
 * El contenido, validado: su forma (`validarContenidoDeConjunto`) y cada lugar contra los productos y secciones de la empresa leídos en ESTA transacción. Un producto,
 * una opción o una sección de otra empresa no se ven: salen como «no existe».
 */
async function validarElContenido(
  tx: TxDeCatalogo,
  contexto: ContextoOperativo,
  lugares: readonly EntradaDeLugar[],
): Promise<
  Resultado<
    readonly ComponenteDeConjunto[],
    ErrorDeContenido | ErrorDeLugar | "IDENTIFICADOR_INVALIDO"
  >
> {
  const leidos = leerLugares(lugares);
  if (!leidos.ok) return leidos;
  const forma = validarContenidoDeConjunto(leidos.valor);
  if (!forma.ok) return forma;
  const componentes = forma.valor;
  const ids = componentes.flatMap((c) =>
    c.tipo === "FIJO" ? [c.productoId] : c.platos.map((p) => p.productoId),
  );
  const productos = await tx.conjuntos.productosParaElCombo(contexto.empresaId, ids);
  for (const [indice, c] of componentes.entries()) {
    const posicion = indice + 1;
    if (c.tipo === "FIJO") {
      const fijo = validarLugarFijo(
        posicion,
        c.varianteOpcionId,
        productos.get(c.productoId) ?? null,
      );
      if (!fijo.ok) return fijo;
      continue;
    }
    const seccion = await tx.productos.obtenerSeccion(contexto.empresaId, c.seccionDeCartaId);
    if (seccion === null || !seccion.activa) {
      return err({ codigo: "COMPONENTE_INVALIDO", posicion, causa: "SECCION_NO_EXISTE" });
    }
    for (const plato of c.platos) {
      const valido = validarPlatoDeLista(
        posicion,
        c.seccionDeCartaId,
        plato,
        productos.get(plato.productoId) ?? null,
      );
      if (!valido.ok) return valido;
    }
  }
  return ok(componentes);
}

/** Dos contenidos son el mismo combo (para la repetición): mismo orden de lugares y platos; las opciones de un plato, en cualquier orden. */
function mismoContenido(
  a: readonly ComponenteDeConjunto[],
  b: readonly ComponenteDeConjunto[],
): boolean {
  const canonico = (cs: readonly ComponenteDeConjunto[]) =>
    JSON.stringify(
      cs.map((c) =>
        c.tipo === "FIJO"
          ? [c.tipo, c.cantidad, c.productoId, c.varianteOpcionId]
          : [
              c.tipo,
              c.cantidad,
              c.seccionDeCartaId,
              c.platos.map((p) => [p.productoId, p.varianteOpcionId, [...p.opcionIds].sort()]),
            ],
      ),
    );
  return canonico(a) === canonico(b);
}

/** La perilla `conjuntos` del plan, leída en esta transacción y sin caché: cargar y cambiar el contenido la exigen. */
async function exigirLaPerilla(tx: TxDeCatalogo, contexto: ContextoOperativo) {
  const derechos = await tx.derechos.deLaEmpresa(contexto);
  return exigirPerilla(derechos, "conjuntos", { empresaId: contexto.empresaId });
}

/** Lo que queda en la auditoría de un contenido: los lugares tal como se guardaron. */
const contenidoParaAuditar = (componentes: readonly ComponenteDeConjunto[]) =>
  componentes.map((c) =>
    c.tipo === "FIJO"
      ? {
          tipo: c.tipo,
          cantidad: c.cantidad,
          productoId: c.productoId,
          varianteOpcionId: c.varianteOpcionId,
        }
      : {
          tipo: c.tipo,
          cantidad: c.cantidad,
          seccionDeCartaId: c.seccionDeCartaId,
          platos: c.platos.map((p) => ({
            productoId: p.productoId,
            varianteOpcionId: p.varianteOpcionId,
            opcionIds: [...p.opcionIds],
          })),
        },
  );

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
