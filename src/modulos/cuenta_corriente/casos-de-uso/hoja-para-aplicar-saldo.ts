import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { EmpresaNoOpera } from "../../../contexto/estados";
import {
  importeAJson,
  importeCero,
  importeDesdeJson,
  sumar,
  type ImporteJson,
} from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import { esUuidCanonico } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { hoyEnArgentina } from "../../../primitivas/tiempo/fecha-civil-hasta-hoy";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { cargosAbiertosDeLasPartes } from "../../saldos_de_partes/publico";
import { datosDeLosClientes } from "../consultas/datos-de-clientes";
import { esOrigenDeUnTicket } from "../tipo-de-movimiento";
import { asientoVisible } from "./cargos-para-el-reparto";
import type { DependenciasDeCobranzaACuenta, TxDeCobranzaACuenta } from "./cobranza-a-cuenta";
import { prepararCaso } from "./comun";
import { DECLARACIONES_DE_CONSULTAS_DE_COBRANZA_A_CUENTA } from "./declaraciones-de-cobranza-a-cuenta";
import type { ApoyoDeLaExportacion } from "./puertos-de-exportacion";
import { leerSaldoAFavor, type SaldoAFavorDelCliente } from "./saldo-a-favor-del-cliente";

export type TicketDeUnaDeuda = Readonly<{
  numero: number;
  canal: "SALON" | "MOSTRADOR";
  sucursal: string | null;
}>;

export type HojaParaAplicarSaldo = Readonly<{
  cliente: Readonly<{ id: string; nombre: string | null }>;
  saldoAFavor: SaldoAFavorDelCliente;
  deudas: readonly Readonly<{
    cargoId: string;
    fecha: string;
    venceEl: string | null;
    vencida: boolean;
    pendiente: ImporteJson;
    ticket: TicketDeUnaDeuda | null;
  }>[];
  /** La fecha y el ticket de cada deuda con una aplicación vigente (puede estar ya saldada): para poder nombrarla al deshacer. */
  aplicadas: readonly Readonly<{
    cargoId: string;
    fecha: string;
    ticket: TicketDeUnaDeuda | null;
  }>[];
}>;

export type ErrorAlVerLaHojaParaAplicar =
  | "CUENTA_NO_ENCONTRADA"
  | "CUENTA_DEMASIADO_GRANDE"
  | MotivoDeRechazo
  | EmpresaNoOpera
  | ErrorDePersistencia;

export type DependenciasDeLaHojaParaAplicar<Tx extends TxDeCobranzaACuenta> =
  DependenciasDeCobranzaACuenta<Tx> &
    Readonly<{
      /** El número de ticket y el nombre de la sucursal (de ventas y empresas): los lee la composición. */
      apoyo: Pick<ApoyoDeLaExportacion<Tx>, "ticketsDeLosMovimientos" | "nombresDeSucursales">;
    }>;

/**
 * La hoja de «Aplicar saldo a favor» con la acción de APLICAR y nada más de la cuenta (criterio de DEC-CCL-030; recepción, A-119): nunca el límite, el historial ni las notas. Solo las deudas abiertas y el
 * saldo a favor de las sucursales que ve quien la pide. Solo lectura, en una sola foto.
 */
export function armarHojaParaAplicarSaldo<Tx extends TxDeCobranzaACuenta>(
  d: DependenciasDeLaHojaParaAplicar<Tx>,
) {
  return async function hojaParaAplicarSaldo(
    contexto: ContextoOperativo,
    entrada: Readonly<{ clienteId: string }>,
  ): Promise<Resultado<HojaParaAplicarSaldo, ErrorAlVerLaHojaParaAplicar>> {
    const { clienteId } = entrada;
    if (!esUuidCanonico(clienteId)) return err("CUENTA_NO_ENCONTRADA");
    const hoy = hoyEnArgentina(contexto.ahora);
    if (!hoy.ok) throw new Error("invariante rota: el reloj del contexto no da una fecha");
    return d.transacciones.ejecutar(
      { contexto, aislamiento: "serializable", soloLectura: true },
      async (
        tx,
      ): Promise<
        Resultado<HojaParaAplicarSaldo, Exclude<ErrorAlVerLaHojaParaAplicar, ErrorDePersistencia>>
      > => {
        const previo = await prepararCaso(
          tx,
          contexto,
          d.reglas,
          DECLARACIONES_DE_CONSULTAS_DE_COBRANZA_A_CUENTA.hojaParaAplicarSaldo.accion,
        );
        if (!previo.ok) return previo;
        const empresa = contexto.empresaId;
        if ((await tx.cuentasDeClientes.obtenerPorParte(empresa, clienteId)) === null) {
          return err("CUENTA_NO_ENCONTRADA");
        }
        const leido = await leerSaldoAFavor(tx, contexto, clienteId);
        if (!leido.ok) return leido;
        const visibles = new Map<string, boolean>();
        const visible = async (id: string) => {
          const ya = visibles.get(id) ?? (await asientoVisible(tx, contexto, id));
          visibles.set(id, ya);
          return ya;
        };
        const creditos = [];
        for (const c of leido.valor.creditos) if (await visible(c.creditoId)) creditos.push(c);
        const aplicaciones = [];
        for (const a of leido.valor.aplicaciones) {
          if ((await visible(a.creditoId)) && (await visible(a.cargoId))) aplicaciones.push(a);
        }
        const cargos = [];
        for (const c of await cargosAbiertosDeLasPartes(
          tx,
          contexto,
          [clienteId],
          "A_COBRAR",
          hoy.valor,
        )) {
          if (await visible(c.asientoId)) cargos.push(c);
        }
        const aplicadas = [];
        for (const id of new Set(aplicaciones.map((a) => a.cargoId))) {
          const asiento = await tx.asientos.obtener(empresa, id);
          if (asiento !== null) aplicadas.push(asiento);
        }
        const tickets = await d.apoyo.ticketsDeLosMovimientos(
          tx,
          empresa,
          [
            ...new Set(
              [...cargos, ...aplicadas]
                .filter((c) => esOrigenDeUnTicket(c.origenTipo))
                .map((c) => c.origenId),
            ),
          ],
          [],
        );
        const sucursales = await d.apoyo.nombresDeSucursales(tx, empresa, [
          ...new Set([...tickets.porTicket.values()].map((t) => t.sucursalId)),
        ]);
        const ticketDe = (c: Readonly<{ origenTipo: string; origenId: string }>) => {
          const t = esOrigenDeUnTicket(c.origenTipo)
            ? tickets.porTicket.get(c.origenId)
            : undefined;
          return t === undefined
            ? null
            : {
                numero: t.numero,
                canal: t.esDelSalon ? ("SALON" as const) : ("MOSTRADOR" as const),
                sucursal: sucursales.get(t.sucursalId) ?? null,
              };
        };
        const datos = await datosDeLosClientes(tx, empresa, [clienteId]);
        let total = importeCero(ARS);
        for (const c of creditos) total = sumar(total, importeDesdeJson(c.pendiente));
        return ok({
          cliente: { id: clienteId, nombre: datos.get(clienteId)?.nombre ?? null },
          saldoAFavor: {
            creditos,
            total: importeAJson(total),
            aplicaciones,
          },
          deudas: cargos.map((c) => ({
            cargoId: c.asientoId,
            fecha: c.fechaNegocio,
            venceEl: c.venceEl,
            vencida: c.vencida,
            pendiente: importeAJson(c.pendiente),
            ticket: ticketDe(c),
          })),
          aplicadas: aplicadas.map((c) => ({
            cargoId: c.id,
            fecha: c.fechaNegocio,
            ticket: ticketDe(c),
          })),
        });
      },
    );
  };
}
