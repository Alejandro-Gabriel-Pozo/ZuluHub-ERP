import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { notaDeEstadiaDesdeTexto } from "../../../primitivas/texto/nota-de-estadia";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { importeSueltoEnCero, nochesDeLaEstadia } from "../dominio/estadias";
import { HABITACIONES_DE_UNA_RESERVA } from "../dominio/reservas";
import type { DatosDeLaEstadia, Estadia } from "../persistencia/repositorio-de-estadias";
import type { Reserva } from "../persistencia/repositorio-de-reservas";
import {
  exigirQueLaHabitacionAdmita,
  formaDelPedidoDeArmado,
  resolverArmadoYCama,
} from "./armado-de-la-estadia";
import { dejarConstancia, ES_UUID, exigirLaSucursal, prepararCaso } from "./comun";
import { consultaAbierta } from "../dominio/consulta-de-alojamiento";
import type { DependenciasDeReservas } from "./contrato";
import type { ErrorDeReservas } from "./errores";
import {
  esElMismoPrecio,
  exigirElPermisoDelAlta,
  leerElPrecioDelAlta,
  pactarEnTx,
  type PrecioLeido,
} from "./precio-en-tx";
import {
  esElMismoPedidoDeEstadia,
  leerLosDatosDeLaEstadia,
  type EntradaDeCrearEstadia,
} from "./estadias";
import { resumenConCapacidad } from "./constancia-de-estadia";
import { habitacionBloqueada } from "./habitaciones";
import { traducirErrores } from "./traducir";

type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;

export type EntradaDeCrearReserva = Readonly<{
  /** Lo genera la pantalla por intento: es el id de la reserva y la clave de idempotencia del alta (cada habitación lleva además el suyo). */
  id: string;
  nota?: string | null | undefined;
  /** Las habitaciones, cada una con su estadía (mismos datos que cargar una estadía suelta). */
  habitaciones: readonly EntradaDeCrearEstadia[];
  /** La consulta de la que sale: suelta lo que retenía y queda reservada, en la misma transacción. */
  consultaId?: string | undefined;
  /** La versión de la consulta que se estaba viendo; obligatoria con `consultaId`. */
  versionDeLaConsulta?: number | undefined;
}>;
export type SalidaDeCrearReserva = Readonly<{
  reserva: Reserva;
  estadias: readonly Estadia[];
  yaExistia: boolean;
}>;

type Pedida = Readonly<{
  entrada: EntradaDeCrearEstadia;
  noches: Readonly<{ entrada: string; salida: string }>;
  datos: DatosDeLaEstadia;
  precio: PrecioLeido | null;
}>;

/**
 * Cargar una reserva con varias habitaciones (guard `estadias.crear`; la sucursal de las habitaciones en el alcance; SUPUESTO (DEC-RES-039): no hay permiso aparte, cargar una reserva es cargar sus estadías):
 * una cabecera con UN número legible por sucursal sin huecos y una estadía por habitación, TODO O NADA. Orden de escrituras: se bloquean las habitaciones por id ascendente (y se resuelven
 * armado y cama), recién después se toma el número (`UPDATE` del contador de la sucursal, que lo retiene hasta el COMMIT), se inserta la reserva y por último cada estadía con su ocupación; si
 * una habitación está ocupada la base rechaza y no queda nada (ni número). Todas las habitaciones son de la misma sucursal. Repetición (`CLAVE_DE_IDEMPOTENCIA`, el id de la reserva): el MISMO
 * pedido devuelve lo ya cargado (`yaExistia`) sin escribir ni auditar; el mismo id con otro contenido es `CLAVE_REUTILIZADA`.
 */
export function armarCrearReserva(dependencias: DependenciasDeReservas) {
  return async function crearReserva(
    contexto: ContextoOperativo,
    entrada: EntradaDeCrearReserva,
  ): Promise<R<SalidaDeCrearReserva>> {
    const { empresaId } = contexto;
    if (!ES_UUID.test(entrada.id)) return err("IDENTIFICADOR_INVALIDO");
    const { consultaId } = entrada;
    if (consultaId !== undefined && !ES_UUID.test(consultaId)) return err("IDENTIFICADOR_INVALIDO");
    if (!Array.isArray(entrada.habitaciones)) return err("RESERVA_SIN_HABITACIONES");
    if (entrada.habitaciones.length < HABITACIONES_DE_UNA_RESERVA.minimo) {
      return err("RESERVA_SIN_HABITACIONES");
    }
    if (entrada.habitaciones.length > HABITACIONES_DE_UNA_RESERVA.maximo) {
      return err("RESERVA_CON_DEMASIADAS_HABITACIONES");
    }
    let nota: string | null = null;
    if (entrada.nota !== undefined && entrada.nota !== null) {
      const n = typeof entrada.nota === "string" ? notaDeEstadiaDesdeTexto(entrada.nota) : null;
      if (n === null || !n.ok) return err("NOTA_INVALIDA");
      nota = n.valor;
    }
    const pedidas: Pedida[] = [];
    const lista: readonly EntradaDeCrearEstadia[] = entrada.habitaciones;
    for (const h of lista) {
      if (!ES_UUID.test(h.id) || !ES_UUID.test(h.habitacionId))
        return err("IDENTIFICADOR_INVALIDO");
      const noches = nochesDeLaEstadia(h.entrada, h.salida);
      if (!noches.ok) return noches;
      const datos = leerLosDatosDeLaEstadia(h);
      if (!datos.ok) return datos;
      const forma = formaDelPedidoDeArmado(h);
      if (!forma.ok) return forma;
      const precio = leerElPrecioDelAlta(h);
      if (!precio.ok) return precio;
      pedidas.push({ entrada: h, noches: noches.valor, datos: datos.valor, precio: precio.valor });
    }
    if (new Set(pedidas.map((p) => p.entrada.id)).size !== pedidas.length) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeCrearReserva>> => {
          const previo = await prepararCaso(tx, contexto, dependencias.reglas, "estadias.crear");
          if (!previo.ok) return previo;
          for (const p of pedidas) {
            const puede = await exigirElPermisoDelAlta(
              tx,
              contexto,
              dependencias.reglas,
              p.precio,
              p.datos.importePactado,
            );
            if (!puede.ok) return puede;
          }
          // La consulta se toma antes que las habitaciones, igual que al retener: así no se traban entre sí.
          let consulta = null;
          if (consultaId !== undefined) {
            const puede = await prepararCaso(
              tx,
              contexto,
              dependencias.reglas,
              "consultas.atender",
            );
            if (!puede.ok) return puede;
            consulta = await tx.consultas.bloquear(empresaId, consultaId);
            if (consulta === null) return err("CONSULTA_NO_ENCONTRADA");
            const alcance = await exigirLaSucursal(tx, contexto, consulta.sucursalId);
            if (!alcance.ok) return alcance;
          }
          // Las habitaciones se toman FOR UPDATE por id ascendente (dos altas que se cruzan no se abrazan) ANTES de tocar el contador.
          const ordenadas = [...new Set(pedidas.map((p) => p.entrada.habitacionId))].sort();
          const habitaciones = new Map<string, Awaited<ReturnType<typeof habitacionBloqueada>>>();
          for (const id of ordenadas)
            habitaciones.set(id, await habitacionBloqueada(tx, contexto, id));
          const yaCargada = async (): Promise<R<SalidaDeCrearReserva> | null> => {
            const existente = await tx.reservas.porId(empresaId, entrada.id);
            if (existente === null) return null;
            const estadias = await tx.estadias.delaReserva(empresaId, existente.id);
            const igual =
              existente.nota === nota &&
              estadias.length === pedidas.length &&
              pedidas.every((p) => {
                const e = estadias.find((x) => x.id === p.entrada.id);
                return (
                  e !== undefined &&
                  esElMismoPedidoDeEstadia(e, { ...p.entrada, ...p.noches }, p.datos)
                );
              });
            if (!igual) return err("CLAVE_REUTILIZADA");
            if (consulta !== null && consulta.reservaId !== existente.id) {
              return err("CLAVE_REUTILIZADA");
            }
            for (const p of pedidas) {
              if (!(await esElMismoPrecio(tx, contexto, p.entrada.id, p.precio))) {
                return err("CLAVE_REUTILIZADA");
              }
            }
            return ok({ reserva: existente, estadias, yaExistia: true });
          };
          const repetida = await yaCargada();
          if (repetida !== null) return repetida;
          if (pedidas.some((p) => importeSueltoEnCero(p.datos.importePactado))) {
            return err("IMPORTE_INVALIDO");
          }
          let sucursalId: string | null = null;
          for (const id of ordenadas) {
            const h = habitaciones.get(id);
            if (h === undefined || !h.ok) return h ?? err("HABITACION_NO_ENCONTRADA");
            if (sucursalId !== null && h.valor.sucursalId !== sucursalId) {
              return err("RESERVA_DE_VARIAS_SUCURSALES");
            }
            sucursalId = h.valor.sucursalId;
          }
          if (sucursalId === null) return err("RESERVA_SIN_HABITACIONES");
          const armadosElegidos = new Map<
            string,
            Readonly<{ armadoId: string | null; camaId: string | null }>
          >();
          for (const p of pedidas) {
            const h = habitaciones.get(p.entrada.habitacionId);
            if (h === undefined || !h.ok) return h ?? err("HABITACION_NO_ENCONTRADA");
            if (p.noches.entrada < h.valor.activoDesde) return err("HABITACION_AUN_NO_ACTIVA");
            if (h.valor.inactivoDesde !== null && h.valor.inactivoDesde < p.noches.salida) {
              return err("HABITACION_DADA_DE_BAJA");
            }
            const elegido = await resolverArmadoYCama(tx, contexto, p.entrada);
            if (!elegido.ok) return elegido;
            const admite = await exigirQueLaHabitacionAdmita(
              tx,
              contexto,
              p.entrada.habitacionId,
              elegido.valor.armadoId,
            );
            if (!admite.ok) return admite;
            armadosElegidos.set(p.entrada.id, elegido.valor);
          }
          if (consulta !== null) {
            if (consulta.sucursalId !== sucursalId) return err("CONSULTA_NO_ENCONTRADA");
            if (consulta.version !== entrada.versionDeLaConsulta) return err("CONSULTA_CAMBIADA");
            if (!consultaAbierta(consulta.estado)) return err("TRANSICION_NO_PERMITIDA");
            // Antes de ocupar: lo retenido es para esta reserva. Si algo falla después, la retención queda como estaba.
            await tx.consultas.liberarRetenciones(empresaId, consulta.id, contexto.ahora);
          }
          // Recién ahora el número: el candado del contador se retiene el menor tiempo posible (hasta el COMMIT).
          await tx.reservas.asegurarContador(empresaId, sucursalId);
          const numero = await tx.reservas.tomarNumero(empresaId, sucursalId);
          const reserva = await tx.reservas.insertar(empresaId, {
            id: entrada.id,
            sucursalId,
            numero,
            nota,
            creadaPor: previo.valor.persona,
            dadaDeAltaEn: contexto.ahora,
          });
          // No escribió: otra alta con ese id ganó (se lee lo hecho; la transacción se deshace y el número no se gasta) o el id es de otra empresa (no se ve).
          if (reserva === undefined) return (await yaCargada()) ?? err("CLAVE_REUTILIZADA");
          const estadias: Estadia[] = [];
          for (const p of pedidas) {
            const elegido = armadosElegidos.get(p.entrada.id);
            const creada = await tx.estadias.insertar(empresaId, {
              id: p.entrada.id,
              sucursalId,
              habitacionId: p.entrada.habitacionId,
              entrada: p.noches.entrada,
              salida: p.noches.salida,
              datos: p.datos,
              armadoId: elegido?.armadoId ?? null,
              camaId: elegido?.camaId ?? null,
              reservaId: reserva.id,
              creadaPor: previo.valor.persona,
              dadaDeAltaEn: contexto.ahora,
            });
            // Una estadía con ese id ya existe (suelta o de otra reserva): no se pisa; se deshace todo.
            if (creada === undefined) return err("CLAVE_REUTILIZADA");
            await tx.estadias.ocupar(empresaId, {
              sucursalId,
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
              despues: {
                ...(await resumenConCapacidad(tx, contexto, creada)),
                reservaId: reserva.id,
              },
            });
            if (p.precio !== null) {
              const pactado = await pactarEnTx(
                tx,
                contexto,
                dependencias.reglas,
                previo.valor.persona,
                creada,
                p.precio,
              );
              if (!pactado.ok) return pactado;
            }
            estadias.push(creada);
          }
          if (consulta !== null) {
            await tx.consultas.marcarReservada(empresaId, consulta.id, reserva.id);
            await dejarConstancia(tx, contexto, previo.valor.persona, {
              accion: "CONSULTA_RESERVADA",
              entidad: "consulta",
              entidadId: consulta.id,
              antes: { estado: consulta.estado },
              despues: { estado: "RESERVADA", reservaId: reserva.id },
            });
          }
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "RESERVA_CREADA",
            entidad: "reserva",
            entidadId: reserva.id,
            despues: {
              numero: reserva.numero,
              sucursalId,
              habitaciones: estadias.length,
            },
          });
          return ok({ reserva, estadias, yaExistia: false });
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
        "SUCURSAL_NO_ENCONTRADA",
        "RESERVA_SIN_HABITACIONES",
        "PRODUCTO_NO_VENDIBLE",
        "MOTIVO_INVALIDO",
      ],
    );
  };
}
