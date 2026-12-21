import type { ContextoOperativo } from "../../../contexto/contexto";
import { emailDeContactoDesdeTexto } from "../../../primitivas/contacto/email";
import { telefonoDesdeTexto } from "../../../primitivas/contacto/telefono";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { notaDeEstadiaDesdeTexto } from "../../../primitivas/texto/nota-de-estadia";
import { titularDeEstadiaDesdeTexto } from "../../../primitivas/texto/titular-de-estadia";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import {
  documentoDelTitular,
  importePactadoDeLaEstadia,
  nochesDeLaEstadia,
  personasDeLaEstadia,
} from "../dominio/estadias";
import type { DatosDeLaEstadia, Estadia } from "../persistencia/repositorio-de-estadias";
import {
  exigirQueLaHabitacionAdmita,
  formaDelPedidoDeArmado,
  resolverArmadoYCama,
  type PedidoDeArmado,
} from "./armado-de-la-estadia";
import { dejarConstancia, ES_UUID, exigirLaSucursal, prepararCaso } from "./comun";
import type { DependenciasDeReservas, TxDeReservas } from "./contrato";
import type { ErrorDeReservas } from "./errores";
import { habitacionBloqueada } from "./habitaciones";
import {
  accionDelPrecio,
  exigirElPermiso,
  huellaDelPacto,
  leerElPrecio,
  pactarEnTx,
  type PrecioLeido,
  type PrecioPedido,
} from "./precio-en-tx";
import { traducirErrores } from "./traducir";

type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;

/** Lo que escribe quien carga o corrige una estadía. Lo opcional que no se manda (`undefined` o `null`) queda sin dato. */
export type DatosDeEntradaDeLaEstadia = Readonly<{
  titular: string;
  telefono?: string | null | undefined;
  email?: string | null | undefined;
  documentoTipo?: string | null | undefined;
  documentoNumero?: string | null | undefined;
  adultos: number;
  menores: number;
  /** Texto decimal con punto y hasta dos decimales (ADR-006), en pesos. */
  importePactado?: string | null | undefined;
  nota?: string | null | undefined;
}>;

const ausente = (v: unknown): boolean => v === undefined || v === null;

/** Los datos del huésped validados y normalizados (cada uno con la regla única de su primitiva), o el primer error. */
export function leerLosDatosDeLaEstadia(
  e: DatosDeEntradaDeLaEstadia,
): Resultado<DatosDeLaEstadia, ErrorDeReservas> {
  if (typeof e.titular !== "string") return err("TITULAR_INVALIDO");
  const titular = titularDeEstadiaDesdeTexto(e.titular);
  if (!titular.ok) return err("TITULAR_INVALIDO");
  let telefono: string | null = null;
  if (!ausente(e.telefono)) {
    const t = typeof e.telefono === "string" ? telefonoDesdeTexto(e.telefono) : null;
    if (t === null || !t.ok) return err("CONTACTO_INVALIDO");
    telefono = t.valor;
  }
  let email: string | null = null;
  if (!ausente(e.email)) {
    const c = typeof e.email === "string" ? emailDeContactoDesdeTexto(e.email) : null;
    if (c === null || !c.ok) return err("CONTACTO_INVALIDO");
    email = c.valor;
  }
  const documento = documentoDelTitular(
    ausente(e.documentoTipo) ? undefined : e.documentoTipo,
    ausente(e.documentoNumero) ? undefined : e.documentoNumero,
  );
  if (!documento.ok) return documento;
  const personas = personasDeLaEstadia(e.adultos, e.menores);
  if (!personas.ok) return personas;
  const importe = importePactadoDeLaEstadia(e.importePactado);
  if (!importe.ok) return importe;
  let nota: string | null = null;
  if (!ausente(e.nota)) {
    const n = typeof e.nota === "string" ? notaDeEstadiaDesdeTexto(e.nota) : null;
    if (n === null || !n.ok) return err("NOTA_INVALIDA");
    nota = n.valor;
  }
  return ok({
    titular: titular.valor,
    telefono,
    email,
    documentoTipo: documento.valor?.tipo ?? null,
    documentoNumero: documento.valor?.numero ?? null,
    adultos: personas.valor.adultos,
    menores: personas.valor.menores,
    importePactado: importe.valor,
    nota,
  });
}

/** Los datos de una estadía ya cargada, con la forma de los que se leen de la pantalla. */
export function datosDe(estadia: Estadia): DatosDeLaEstadia {
  return {
    titular: estadia.titular,
    telefono: estadia.telefono,
    email: estadia.email,
    documentoTipo: estadia.documentoTipo,
    documentoNumero: estadia.documentoNumero,
    adultos: estadia.adultos,
    menores: estadia.menores,
    importePactado: estadia.importePactado,
    nota: estadia.nota,
  };
}

/** Dos datos iguales (el importe ya viene en su forma canónica de dos decimales, tanto de la pantalla como de la base). */
export function mismosDatos(a: DatosDeLaEstadia, b: DatosDeLaEstadia): boolean {
  return (
    a.titular === b.titular &&
    a.telefono === b.telefono &&
    a.email === b.email &&
    a.documentoTipo === b.documentoTipo &&
    a.documentoNumero === b.documentoNumero &&
    a.adultos === b.adultos &&
    a.menores === b.menores &&
    a.importePactado === b.importePactado &&
    a.nota === b.nota
  );
}

/** Lo que cambia entre dos estados de la estadía, sin datos de contacto (la constancia guarda identificadores, fechas, estados e importes). */
export function resumenParaLaConstancia(e: Estadia) {
  return {
    sucursalId: e.sucursalId,
    habitacionId: e.habitacionId,
    entrada: e.entrada,
    salida: e.salida,
    estado: e.estado,
    adultos: e.adultos,
    menores: e.menores,
    importePactado: e.importePactado,
    armadoId: e.armadoId,
    camaId: e.camaId,
  };
}

/** La estadía tomada `FOR UPDATE` y con su sucursal en el alcance de quien actúa. */
export async function estadiaBloqueada(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  estadiaId: string,
): Promise<R<Estadia>> {
  const estadia = await tx.estadias.bloquear(contexto.empresaId, estadiaId);
  if (estadia === null) return err("ESTADIA_NO_ENCONTRADA");
  const alcance = await exigirLaSucursal(tx, contexto, estadia.sucursalId);
  if (!alcance.ok) return alcance;
  return ok(estadia);
}

/** ¿La estadía ya cargada es EXACTAMENTE lo que pide este alta? (habitación, noches, armado, cama si se pidió y datos): lo usan la estadía suelta y la reserva con lista. */
export function esElMismoPedidoDeEstadia(
  e: Estadia,
  pedido: Readonly<{
    habitacionId: string;
    entrada: string;
    salida: string;
    armadoId?: string | null | undefined;
    camaId?: string | null | undefined;
  }>,
  datos: DatosDeLaEstadia,
): boolean {
  return (
    e.habitacionId === pedido.habitacionId &&
    e.entrada === pedido.entrada &&
    e.salida === pedido.salida &&
    e.armadoId === (pedido.armadoId ?? null) &&
    (pedido.camaId == null || e.camaId === pedido.camaId) &&
    mismosDatos(datosDe(e), datos)
  );
}

export type EntradaDeCrearEstadia = DatosDeEntradaDeLaEstadia &
  Readonly<{
    /** Lo genera la pantalla por intento: es el id de la estadía y la clave de idempotencia del alta. */
    id: string;
    habitacionId: string;
    /** La primera noche (`AAAA-MM-DD`). */
    entrada: string;
    /** El primer día libre otra vez (`AAAA-MM-DD`): la noche de ese día NO se ocupa. */
    salida: string;
    /** El precio pactado, si se pacta al cargarla: alta y precio en la misma transacción. No va junto con `importePactado`. */
    precio?: PrecioPedido | undefined;
  }> &
  PedidoDeArmado;
export type SalidaDeCrearEstadia = Readonly<{ estadia: Estadia; yaExistia: boolean }>;

/**
 * Cargar una estadía (guard `estadias.crear`; la sucursal de la habitación en el alcance): una habitación, las noches `[entrada, salida)`, el titular y sus datos. Nace CONFIRMADA y ocupa la
 * habitación en la misma transacción, con la constancia. No se carga en una habitación dada de baja en esas noches ni antes de su alta. Repetición (`CLAVE_DE_IDEMPOTENCIA`, el id que manda la
 * pantalla): el mismo pedido devuelve la estadía ya cargada (`yaExistia`) sin escribir ni auditar; el mismo id con otro contenido es `CLAVE_REUTILIZADA`. Concurrencia: la base no deja dos
 * ocupaciones vigentes de la habitación sobre la misma noche; quien llega segundo, aunque pida a la vez, recibe `RECURSO_OCUPADO` y no se guarda nada (nunca se decide leyendo).
 */
export function armarCrearEstadia(dependencias: DependenciasDeReservas) {
  return async function crearEstadia(
    contexto: ContextoOperativo,
    entrada: EntradaDeCrearEstadia,
  ): Promise<R<SalidaDeCrearEstadia>> {
    const { empresaId } = contexto;
    if (!ES_UUID.test(entrada.id) || !ES_UUID.test(entrada.habitacionId)) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    const noches = nochesDeLaEstadia(entrada.entrada, entrada.salida);
    if (!noches.ok) return noches;
    const datos = leerLosDatosDeLaEstadia(entrada);
    if (!datos.ok) return datos;
    const forma = formaDelPedidoDeArmado(entrada);
    if (!forma.ok) return forma;
    const precio = leerElPrecioDelAlta(entrada);
    if (!precio.ok) return precio;
    const pedido = {
      habitacionId: entrada.habitacionId,
      entrada: noches.valor.entrada,
      salida: noches.valor.salida,
    };
    const mismoPedido = (e: Estadia): boolean =>
      esElMismoPedidoDeEstadia(e, { ...pedido, ...entrada }, datos.valor);
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeCrearEstadia>> => {
          const previo = await prepararCaso(tx, contexto, dependencias.reglas, "estadias.crear");
          if (!previo.ok) return previo;
          if (precio.valor !== null) {
            const puede = await exigirElPermiso(
              tx,
              contexto,
              dependencias.reglas,
              accionDelPrecio(precio.valor),
            );
            if (!puede.ok) return puede;
          }
          // La habitación se toma FOR UPDATE: darla de baja a la vez espera, y después se ve.
          const habitacion = await habitacionBloqueada(tx, contexto, pedido.habitacionId);
          if (!habitacion.ok) return habitacion;
          const yaCargada = async (): Promise<R<SalidaDeCrearEstadia> | null> => {
            const existente = await tx.estadias.porId(empresaId, entrada.id);
            if (existente === null) return null;
            return mismoPedido(existente) &&
              (await esElMismoPrecio(tx, contexto, existente.id, precio.valor))
              ? ok({ estadia: existente, yaExistia: true })
              : err("CLAVE_REUTILIZADA");
          };
          const repetida = await yaCargada();
          if (repetida !== null) return repetida;
          const h = habitacion.valor;
          if (pedido.entrada < h.activoDesde) return err("HABITACION_AUN_NO_ACTIVA");
          if (h.inactivoDesde !== null && h.inactivoDesde < pedido.salida) {
            return err("HABITACION_DADA_DE_BAJA");
          }
          // El armado y la cama (opcionales) se resuelven con el catálogo; la habitación, tomada FOR UPDATE, tiene que admitir el armado.
          const elegido = await resolverArmadoYCama(tx, contexto, entrada);
          if (!elegido.ok) return elegido;
          const admite = await exigirQueLaHabitacionAdmita(
            tx,
            contexto,
            pedido.habitacionId,
            elegido.valor.armadoId,
          );
          if (!admite.ok) return admite;
          const creada = await tx.estadias.insertar(empresaId, {
            id: entrada.id,
            sucursalId: h.sucursalId,
            habitacionId: pedido.habitacionId,
            entrada: pedido.entrada,
            salida: pedido.salida,
            datos: datos.valor,
            armadoId: elegido.valor.armadoId,
            camaId: elegido.valor.camaId,
            creadaPor: previo.valor.persona,
            dadaDeAltaEn: contexto.ahora,
          });
          // No escribió: otra alta con ese id ganó (se lee lo hecho) o el id es de otra empresa (no se ve: lo trata como no escrito).
          if (creada === undefined) return (await yaCargada()) ?? err("CLAVE_REUTILIZADA");
          // Si la habitación ya está ocupada o bloqueada esas noches, la base rechaza acá (exclusión) y no queda nada a medias: la transacción se revierte entera.
          await tx.estadias.ocupar(empresaId, {
            sucursalId: creada.sucursalId,
            habitacionId: creada.habitacionId,
            estadiaId: creada.id,
            desde: creada.entrada,
            hasta: creada.salida,
            creadaEn: contexto.ahora,
          });
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "ESTADIA_CREADA",
            entidad: "estadia",
            entidadId: creada.id,
            despues: resumenParaLaConstancia(creada),
          });
          if (precio.valor !== null) {
            const pactado = await pactarEnTx(
              tx,
              contexto,
              dependencias.reglas,
              previo.valor.persona,
              creada,
              precio.valor,
            );
            if (!pactado.ok) return pactado;
          }
          return ok({ estadia: creada, yaExistia: false });
        },
      ),
      [
        "RECURSO_OCUPADO",
        "HABITACION_NO_ENCONTRADA",
        "RANGO_DE_NOCHES_INVALIDO",
        "TITULAR_INVALIDO",
        "CONTACTO_INVALIDO",
        "NOTA_INVALIDA",
        "DOCUMENTO_INVALIDO",
        "PERSONAS_INVALIDAS",
        "IMPORTE_INVALIDO",
        "ARMADO_NO_ENCONTRADO",
        "CAMA_NO_OFRECIDA",
        "HABITACION_NO_ADMITE_ARMADO",
        "PRODUCTO_NO_VENDIBLE",
        "MOTIVO_INVALIDO",
      ],
    );
  };
}

/** El precio de un alta: sin él, `null`; con él, bien formado y sin un importe suelto al lado (una sola fuente del total). */
export function leerElPrecioDelAlta(
  entrada: Readonly<{
    precio?: PrecioPedido | undefined;
    importePactado?: string | null | undefined;
  }>,
): Resultado<PrecioLeido | null, ErrorDeReservas> {
  if (entrada.precio === undefined) return ok(null);
  if ((entrada.importePactado ?? null) !== null) return err("PRECIO_DOBLE");
  return leerElPrecio(entrada.precio);
}

/** Al repetir un alta con precio: ese pacto tiene que ser el de esta estadía con ese pedido. */
export async function esElMismoPrecio(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  estadiaId: string,
  precio: PrecioLeido | null,
): Promise<boolean> {
  if (precio === null) return true;
  const pacto = await tx.renglonesPactados.pactoPorId(contexto.empresaId, precio.id);
  return pacto !== null && pacto.huella === huellaDelPacto(estadiaId, precio);
}

export type EntradaDeEditarEstadia = DatosDeEntradaDeLaEstadia &
  Readonly<{
    estadiaId: string;
    /** La versión que vio quien edita: si cambió mientras tanto, no se pisa. */
    versionEsperada: number;
  }>;
export type SalidaDeEditarEstadia = Readonly<{ estadia: Estadia; yaEstaba: boolean }>;

/**
 * Corregir los datos del huésped de una estadía abierta, confirmada o en casa (guard `estadias.editar`; la sucursal en el alcance): titular, teléfono, correo, documento, personas, importe
 * pactado y nota. Las fechas y la habitación se cambian al reprogramar. Repetición (`SIN_CAMBIOS`): editar con lo que la estadía ya tiene devuelve `yaEstaba` sin escribir ni auditar, aunque la
 * versión sea vieja. Concurrencia: control de versión (`VERSION_DESACTUALIZADA`) sobre la estadía tomada `FOR UPDATE`; dos ediciones a la vez no se pisan.
 */
export function armarEditarEstadia(dependencias: DependenciasDeReservas) {
  return async function editarEstadia(
    contexto: ContextoOperativo,
    entrada: EntradaDeEditarEstadia,
  ): Promise<R<SalidaDeEditarEstadia>> {
    if (!ES_UUID.test(entrada.estadiaId)) return err("IDENTIFICADOR_INVALIDO");
    if (!Number.isSafeInteger(entrada.versionEsperada) || entrada.versionEsperada < 1) {
      return err("VERSION_DESACTUALIZADA");
    }
    const datos = leerLosDatosDeLaEstadia(entrada);
    if (!datos.ok) return datos;
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeEditarEstadia>> => {
          const previo = await prepararCaso(tx, contexto, dependencias.reglas, "estadias.editar");
          if (!previo.ok) return previo;
          const actual = await estadiaBloqueada(tx, contexto, entrada.estadiaId);
          if (!actual.ok) return actual;
          const e = actual.valor;
          if (e.estado !== "CONFIRMADA" && e.estado !== "EN_CASA") return err("ESTADIA_CERRADA");
          if (mismosDatos(datosDe(e), datos.valor)) return ok({ estadia: e, yaEstaba: true });
          if (e.version !== entrada.versionEsperada) return err("VERSION_DESACTUALIZADA");
          if (
            datos.valor.importePactado !== null &&
            (await tx.renglonesPactados.total(contexto.empresaId, e.id)) !== null
          ) {
            return err("PRECIO_DOBLE");
          }
          const cambiada = await tx.estadias.corregirDatos(
            contexto.empresaId,
            e.id,
            e.version,
            datos.valor,
          );
          if (cambiada === null) return err("VERSION_DESACTUALIZADA");
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "ESTADIA_EDITADA",
            entidad: "estadia",
            entidadId: e.id,
            antes: resumenParaLaConstancia(e),
            despues: resumenParaLaConstancia(cambiada),
          });
          return ok({ estadia: cambiada, yaEstaba: false });
        },
      ),
      [
        "TITULAR_INVALIDO",
        "CONTACTO_INVALIDO",
        "NOTA_INVALIDA",
        "DOCUMENTO_INVALIDO",
        "PERSONAS_INVALIDAS",
        "IMPORTE_INVALIDO",
        "ESTADIA_CERRADA",
      ],
    );
  };
}
