import { exigirSucursal } from "../capacidades/permisos/alcance";
import type { DeclaracionDeCaso } from "../capacidades/permisos/declaracion";
import type { ReglasDeEmpresa } from "../capacidades/permisos/empresa";
import { exigirAcciones } from "../capacidades/permisos/exigir";
import type { MotivoDeRechazo } from "../capacidades/permisos/guard";
import type { ContextoOperativo } from "../contexto/contexto";
import { crearDirectorioDePartes } from "../modulos/clientes/publico";
import {
  MOVIMIENTOS_MAXIMOS_DEL_CLIENTE,
  ORIGEN_DEL_CARGO_DE_VENTA,
} from "../modulos/cuenta_corriente/publico";
import { crearTicketACobrar } from "../modulos/ventas/publico";
import {
  estaVencida,
  movimientosDeLasPartes,
  saldoDeParte,
} from "../modulos/saldos_de_partes/publico";
import { sucursalId } from "../primitivas/identificadores/marca";
import { importeAJson, type ImporteJson } from "../primitivas/dinero/importe";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import { hoyEnArgentina } from "../primitivas/tiempo/fecha-civil-hasta-hoy";
import type { ErrorDePersistencia, Transacciones } from "../puertos/transacciones";
import type { TxDeApp } from "./conexiones";

/**
 * Las lecturas del libro que necesita «Cobrar un ticket a cuenta» (CC-5 B2a): cuál es el cargo pendiente MÁS ANTIGUO de un cliente (con su vencimiento) y cuál es hoy su saldo. Viven en la
 * composición porque cruzan el libro de saldos con el directorio de clientes. Las dos exigen `cuenta_corriente.ver` (se llega a cobrar desde la ficha del cliente; lo aceptó el orquestador y lo lleva al dueño) y filtran por
 * la empresa del contexto: un cliente que no existe, que es de otra empresa o que no es cliente sale igual (`null`). Leen en una transacción de solo lectura y no escriben ni auditan.
 * El «más antiguo» es el de registro más viejo entre los cargos de ventas (originales, sin anular) con algo pendiente (empate por id del asiento): determinista, sin selector. Los cargos que ya tienen pagos aplicados
 * no se cobran por su ticket (DEC-VEN-142): sin pedir uno, se propone el más viejo sin pagos entre los de sucursales de quien cobra (DEC-VEN-143); si solo quedan con pagos, el más viejo de esos, para que la hoja diga por qué. Solo cuentan los cargos que nacieron de un
 * ticket (`ventas.ticket`): cualquier otro origen futuro no se cobra con esta pantalla. Chequeo: `test/integracion/cobrar-a-cuenta-web.test.ts`.
 */

export type CargoACobrar = Readonly<{
  asientoId: string;
  /** El ticket que originó el cargo: el que se cobra. */
  ticketId: string;
  venceEl: string | null;
  vencida: boolean;
  /** Lo que le falta saldar al cargo (el cobro es por el total del ticket: tiene que coincidir). */
  pendiente: ImporteJson;
  cliente: Readonly<{ id: string; nombre: string | null }>;
  /** TODOS los tickets pendientes del cliente en las sucursales de quien cobra, del más viejo al más nuevo (para elegir cuál cobrar). */
  tickets: readonly TicketPendiente[];
}>;

export type TicketPendiente = Readonly<{
  ticketId: string;
  numero: number;
  canal: "SALON" | "MOSTRADOR";
  fechaNegocio: string;
  /** Ya tiene pagos aplicados en la cuenta: no se cobra por el ticket (DEC-VEN-142). */
  conPagos: boolean;
}>;

export type ErrorDeCobroACuenta =
  MotivoDeRechazo | ErrorDePersistencia | "IDENTIFICADOR_INVALIDO" | "CUENTA_DEMASIADO_GRANDE";

export type DependenciasDeCobroACuenta = Readonly<{
  transacciones: Transacciones<TxDeApp>;
  reglas: ReglasDeEmpresa;
}>;

/** La acción que cada lectura exige al guard: la de ver la cuenta corriente. */
export const DECLARACIONES_DE_COBRO_A_CUENTA = {
  cargoACobrarDelCliente: { accion: "cuenta_corriente.ver" },
  saldoDelClienteACuenta: { accion: "cuenta_corriente.ver" },
  nombreDeLaSucursal: { accion: "cuenta_corriente.ver" },
  ticketACobrar: { accion: "ventas.ver" },
} as const satisfies Record<string, DeclaracionDeCaso>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const directorio = crearDirectorioDePartes();

export function crearCobroACuenta(d: DependenciasDeCobroACuenta) {
  const delTicket = crearTicketACobrar({ transacciones: d.transacciones, reglas: d.reglas });
  const leer = <T>(
    contexto: ContextoOperativo,
    trabajo: (tx: TxDeApp) => Promise<Resultado<T, ErrorDeCobroACuenta>>,
    acciones: readonly ["cuenta_corriente.ver", ..."ventas.ver"[]] = ["cuenta_corriente.ver"],
  ) =>
    d.transacciones.ejecutar(
      { contexto, aislamiento: "read committed", soloLectura: true },
      async (tx): Promise<Resultado<T, ErrorDeCobroACuenta>> => {
        const permiso = await exigirAcciones(d.reglas, acciones, () =>
          tx.autorizacion.delActor(contexto),
        );
        return permiso.ok ? trabajo(tx) : permiso;
      },
    );

  return {
    /** El ticket a cobrar (`ventas.ver`): lo lee ventas; se expone acá para que la hoja de cobro tenga una sola puerta. */
    ticketACobrar: delTicket.ticketACobrar,

    /** El cargo pendiente más antiguo del cliente que nació de un ticket, o el de `ticketId` si se pide uno; `null` si no hay (o el cliente no es de la empresa). */
    cargoACobrarDelCliente(
      contexto: ContextoOperativo,
      entrada: Readonly<{ clienteId: string; ticketId?: string | undefined }>,
    ): Promise<Resultado<CargoACobrar | null, ErrorDeCobroACuenta>> {
      if (!UUID.test(entrada.clienteId)) return Promise.resolve(err("IDENTIFICADOR_INVALIDO"));
      if (entrada.ticketId !== undefined && !UUID.test(entrada.ticketId)) {
        return Promise.resolve(err("IDENTIFICADOR_INVALIDO"));
      }
      return leer(
        contexto,
        async (tx) => {
          // El desactivado sigue pudiendo pagar lo que debe (DEC-CCL-056); quien no es cliente, está anonimizado o es de otra empresa no muestra nada.
          const cliente = await directorio.parteParaOperacion(
            tx,
            contexto.empresaId,
            entrada.clienteId,
            "CUSTOMER",
            { admiteDeBaja: true },
          );
          if (!cliente.ok) return ok(null);
          const hoy = hoyEnArgentina(contexto.ahora);
          if (!hoy.ok) throw new Error("el «hoy» de Argentina no se pudo calcular");
          // El libro del cliente (con el origen de cada asiento: de ahí sale el ticket). Cargo abierto = el original de un ticket, sin anular y con algo por saldar.
          const libro = await movimientosDeLasPartes(
            tx,
            contexto,
            [cliente.valor.id],
            "A_COBRAR",
            MOVIMIENTOS_MAXIMOS_DEL_CLIENTE,
          );
          if (libro.length > MOVIMIENTOS_MAXIMOS_DEL_CLIENTE) return err("CUENTA_DEMASIADO_GRANDE");
          // Todos los cargos de tickets con algo pendiente, del más viejo al más nuevo (empate por id del asiento).
          const abiertos = libro
            .filter(
              (c) =>
                c.naturaleza === "ORIGINAL" &&
                !c.anulado &&
                c.pendiente.unidades > 0n &&
                c.origenTipo === ORIGEN_DEL_CARGO_DE_VENTA,
            )
            .sort(
              (a, b) =>
                a.registradoEn.getTime() - b.registradoEn.getTime() ||
                a.asientoId.localeCompare(b.asientoId),
            );
          const resumenes = new Map(
            (
              await tx.lecturasDeVentas.resumenDeTickets(
                contexto.empresaId,
                abiertos.map((c) => c.origenId),
              )
            ).map((t) => [t.id, t]),
          );
          const alcance = await tx.autorizacion.sucursalesDelActor(contexto);
          const visibles = abiertos.flatMap((c) => {
            const t = resumenes.get(c.origenId);
            return t !== undefined && exigirSucursal(alcance, sucursalId(t.sucursalId)).ok
              ? [{ cargo: c, ticket: t, conPagos: c.pendiente.unidades < c.importe.unidades }]
              : [];
          });
          // Pedido uno, ese (si es de otra sucursal, la lectura del ticket lo rechaza); sin pedir, el que se puede cobrar acá.
          const cargo =
            entrada.ticketId === undefined
              ? (visibles.find((v) => !v.conPagos) ?? visibles[0])?.cargo
              : abiertos.find((c) => c.origenId === entrada.ticketId);
          if (cargo === undefined) return ok(null);
          const nombres = await directorio.nombresParaMostrar(tx, contexto.empresaId, [
            cliente.valor.id,
          ]);
          return ok({
            asientoId: cargo.asientoId,
            ticketId: cargo.origenId,
            venceEl: cargo.venceEl,
            vencida: estaVencida(cargo.venceEl, hoy.valor),
            pendiente: importeAJson(cargo.pendiente),
            cliente: { id: cliente.valor.id, nombre: nombres.get(cliente.valor.id) ?? null },
            tickets: visibles.map((v) => ({
              ticketId: v.ticket.id,
              numero: v.ticket.numero,
              canal: v.ticket.canal,
              fechaNegocio: v.ticket.fechaNegocio,
              conPagos: v.conPagos,
            })),
          });
        },
        ["cuenta_corriente.ver", "ventas.ver"],
      );
    },

    /** El nombre de una sucursal de la empresa (para rotular la caja en la hoja de cobro); `null` si no existe o es de otra empresa. */
    nombreDeLaSucursal(
      contexto: ContextoOperativo,
      entrada: Readonly<{ sucursalId: string }>,
    ): Promise<Resultado<string | null, ErrorDeCobroACuenta>> {
      if (!UUID.test(entrada.sucursalId)) return Promise.resolve(err("IDENTIFICADOR_INVALIDO"));
      return leer(contexto, async (tx) => {
        const sucursal = await tx.sucursales.obtener(
          contexto.empresaId,
          sucursalId(entrada.sucursalId),
        );
        return ok(sucursal === null ? null : sucursal.nombre);
      });
    },

    /** El saldo del libro del cliente (positivo debe, negativo a favor); `null` si no es un cliente de la empresa. Es el de «El saldo de {cliente} bajó a {saldo}». */
    saldoDelClienteACuenta(
      contexto: ContextoOperativo,
      entrada: Readonly<{ clienteId: string }>,
    ): Promise<Resultado<ImporteJson | null, ErrorDeCobroACuenta>> {
      if (!UUID.test(entrada.clienteId)) return Promise.resolve(err("IDENTIFICADOR_INVALIDO"));
      return leer(contexto, async (tx) => {
        // El desactivado sigue pudiendo pagar lo que debe (DEC-CCL-056); quien no es cliente, está anonimizado o es de otra empresa no muestra nada.
        const cliente = await directorio.parteParaOperacion(
          tx,
          contexto.empresaId,
          entrada.clienteId,
          "CUSTOMER",
          { admiteDeBaja: true },
        );
        if (!cliente.ok) return ok(null);
        return ok(importeAJson(await saldoDeParte(tx, contexto, cliente.valor.id, "A_COBRAR")));
      });
    },
  };
}
