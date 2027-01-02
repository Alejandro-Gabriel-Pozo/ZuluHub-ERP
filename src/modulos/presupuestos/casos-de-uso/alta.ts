import { accionesDeCaso } from "../../../capacidades/permisos/declaracion";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { PersonaId } from "../../../primitivas/identificadores/marca";
import { err, ok } from "../../../primitivas/resultado/resultado";
import { motivoDePresupuestoDesdeTexto } from "../../../primitivas/texto/textos-de-presupuesto";
import {
  contenidoDesdeEntrada,
  type Contenido,
  type EntradaDeContenido,
} from "../dominio/contenido";
import type { Presupuesto } from "../persistencia/repositorio-de-presupuestos";
import {
  dejarConstancia,
  esId,
  esVersion,
  exigirLaSucursal,
  huellaDe,
  huellaDelContenido,
  prepararCaso,
  presupuestoBloqueado,
  type R,
} from "./comun";
import type { DependenciasDePresupuestos, TxDePresupuestos } from "./contrato";
import { DECLARACIONES } from "./declaraciones";
import { traducirReemplazo, traducirSucursal } from "./traducir";

export type EntradaDeCrearPresupuesto = Readonly<{
  /** Lo genera la pantalla por intento: es el id del presupuesto y la clave de idempotencia del alta. */
  id: string;
  sucursalId: string;
  contenido: EntradaDeContenido;
}>;
export type SalidaDeAlta = Readonly<{ presupuesto: Presupuesto; yaExistia: boolean }>;

export type EntradaDeReemplazarPresupuesto = EntradaDeCrearPresupuesto &
  Readonly<{
    reemplazaA: string;
    versionEsperada: number;
    /** Por qué se anula el anterior (queda escrito en él). */
    motivo: string;
  }>;

/** El pedido ya validado: lo que hace falta para escribirlo y reconocer su repetición. */
type Pedido = Readonly<{
  id: string;
  sucursalId: string;
  contenido: Contenido;
  reemplazaA: string | null;
  huella: string;
}>;

function pedidoDe(entrada: EntradaDeCrearPresupuesto, reemplazaA: string | null): R<Pedido> {
  if (!esId(entrada.id) || !esId(entrada.sucursalId) || !esId(entrada.contenido.parteId)) {
    return err("IDENTIFICADOR_INVALIDO");
  }
  const contenido = contenidoDesdeEntrada(entrada.contenido);
  if (!contenido.ok) return contenido;
  return ok({
    id: entrada.id,
    sucursalId: entrada.sucursalId,
    contenido: contenido.valor,
    reemplazaA,
    huella: huellaDe([
      entrada.sucursalId.toLowerCase(),
      reemplazaA?.toLowerCase() ?? null,
      huellaDelContenido(contenido.valor),
    ]),
  });
}

/** Lo ya hecho con ese id, o `null`. La huella es la del ALTA: un presupuesto editado después sigue reconociendo su pedido original. */
async function yaCargado(
  tx: TxDePresupuestos,
  contexto: ContextoOperativo,
  pedido: Pedido,
): Promise<R<SalidaDeAlta> | null> {
  const existente = await tx.presupuestos.porId(contexto.empresaId, pedido.id);
  if (existente === null) return null;
  return existente.huella === pedido.huella
    ? ok({ presupuesto: existente, yaExistia: true })
    : err("CLAVE_REUTILIZADA");
}

/** Toma el número y escribe el encabezado, las secciones, los renglones y la constancia. Todo en la transacción de quien llama. */
async function escribir(
  tx: TxDePresupuestos,
  contexto: ContextoOperativo,
  persona: PersonaId,
  pedido: Pedido,
): Promise<R<SalidaDeAlta>> {
  if (!(await tx.presupuestos.esCliente(contexto.empresaId, pedido.contenido.parteId))) {
    return err("CLIENTE_INVALIDO");
  }
  const numero = await tx.presupuestos.tomarNumero(contexto.empresaId);
  const escrito = await tx.presupuestos.insertar(contexto.empresaId, {
    id: pedido.id,
    sucursalId: pedido.sucursalId,
    numero,
    huella: pedido.huella,
    reemplazaA: pedido.reemplazaA,
    creadoPor: persona,
    ahora: contexto.ahora,
    contenido: pedido.contenido,
  });
  // El id es de otra empresa (no se ve): se trata como reutilizado y no se confirma nada, ni el número.
  if (!escrito) return err("CLAVE_REUTILIZADA");
  await tx.presupuestos.insertarDetalle(
    contexto.empresaId,
    { id: pedido.id, sucursalId: pedido.sucursalId, revision: 1 },
    pedido.contenido,
  );
  const creado = await tx.presupuestos.porId(contexto.empresaId, pedido.id);
  if (creado === null) throw new Error("el presupuesto recién escrito no se puede leer");
  await dejarConstancia(tx, contexto, persona, "PRESUPUESTO_CREADO", creado);
  return ok({ presupuesto: creado, yaExistia: false });
}

/**
 * Cargar un presupuesto nuevo, en borrador (guards `presupuestos.preparar` y `presupuestos.ajustar_precio`; la sucursal en el alcance; el cliente, activo). Repetición (`CLAVE_DE_IDEMPOTENCIA`): el mismo pedido devuelve el ya
 * creado sin escribir, sin auditar y sin consumir número; el mismo id con otro contenido es `CLAVE_REUTILIZADA`. Concurrencia: dos altas a la vez se turnan en el contador y no saltean ni repiten.
 */
export function armarCrearPresupuesto(dependencias: DependenciasDePresupuestos) {
  return async function crearPresupuesto(
    contexto: ContextoOperativo,
    entrada: EntradaDeCrearPresupuesto,
  ): Promise<R<SalidaDeAlta>> {
    const pedido = pedidoDe(entrada, null);
    if (!pedido.ok) return pedido;
    return traducirSucursal(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeAlta>> => {
          const previo = await prepararCaso(
            tx,
            contexto,
            dependencias.reglas,
            accionesDeCaso(DECLARACIONES.crearPresupuesto),
          );
          if (!previo.ok) return previo;
          const alcance = await exigirLaSucursal(tx, contexto, pedido.valor.sucursalId);
          if (!alcance.ok) return alcance;
          return (
            (await yaCargado(tx, contexto, pedido.valor)) ??
            (await escribir(tx, contexto, previo.valor.persona, pedido.valor))
          );
        },
      ),
    );
  };
}

/**
 * «Hacer otro que lo reemplaza»: anula un presupuesto ya enviado o aceptado y carga el nuevo, en UNA transacción (o las dos cosas o ninguna). Exige preparar, ajustar precios Y anular. Repetición: el id del
 * nuevo. Dos reemplazos a la vez del mismo presupuesto: entra uno; el otro encuentra el anterior ya anulado y no deja nada.
 */
export function armarReemplazarPresupuesto(dependencias: DependenciasDePresupuestos) {
  return async function reemplazarPresupuesto(
    contexto: ContextoOperativo,
    entrada: EntradaDeReemplazarPresupuesto,
  ): Promise<R<SalidaDeAlta>> {
    if (!esId(entrada.reemplazaA)) return err("IDENTIFICADOR_INVALIDO");
    if (!esVersion(entrada.versionEsperada)) return err("VERSION_DESACTUALIZADA");
    const motivo = motivoDePresupuestoDesdeTexto(entrada.motivo);
    if (!motivo.ok) return err("TEXTO_INVALIDO");
    const pedido = pedidoDe(entrada, entrada.reemplazaA);
    if (!pedido.ok) return pedido;
    return traducirReemplazo(
      traducirSucursal(
        await dependencias.transacciones.ejecutar(
          { contexto },
          async (tx): Promise<R<SalidaDeAlta>> => {
            const previo = await prepararCaso(
              tx,
              contexto,
              dependencias.reglas,
              accionesDeCaso(DECLARACIONES.reemplazarPresupuesto),
            );
            if (!previo.ok) return previo;
            const alcance = await exigirLaSucursal(tx, contexto, pedido.valor.sucursalId);
            if (!alcance.ok) return alcance;
            const repetido = await yaCargado(tx, contexto, pedido.valor);
            if (repetido !== null) return repetido;
            const actual = await presupuestoBloqueado(tx, contexto, entrada.reemplazaA);
            if (!actual.ok) return actual;
            const anterior = actual.valor;
            if (anterior.estado !== "ENVIADO" && anterior.estado !== "ACEPTADO") {
              return err("ESTADO_NO_LO_PERMITE");
            }
            if (anterior.version !== entrada.versionEsperada) return err("VERSION_DESACTUALIZADA");
            const anulado = await tx.presupuestos.cambiarEstado(contexto.empresaId, anterior, {
              estado: "ANULADO",
              motivo: motivo.valor,
              persona: previo.valor.persona,
              ahora: contexto.ahora,
            });
            if (anulado === null) return err("VERSION_DESACTUALIZADA");
            await dejarConstancia(
              tx,
              contexto,
              previo.valor.persona,
              "PRESUPUESTO_ANULADO",
              anulado,
              {
                estado: anterior.estado,
              },
            );
            return escribir(tx, contexto, previo.valor.persona, pedido.valor);
          },
        ),
      ),
    );
  };
}
