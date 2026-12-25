import { exigirSucursal, type ErrorDeAlcance } from "../../../capacidades/permisos/alcance";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import { coincideConLaBusqueda } from "../../../capacidades/experiencia/vidriera/busqueda";
import type { ContextoOperativo } from "../../../contexto/contexto";
import {
  importeAJson,
  importeCero,
  sumar,
  type ImporteJson,
} from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import { LARGO_MAXIMO_DEL_NOMBRE_O_RAZON_SOCIAL } from "../../../primitivas/texto/nombre-o-razon-social";
import {
  esUuidCanonico,
  sucursalId,
  type EmpresaId,
  type SucursalId,
} from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { hoyEnArgentina } from "../../../primitivas/tiempo/fecha-civil-hasta-hoy";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import {
  cargosAbiertosDeLasPartes,
  creditosAbiertos,
  repartirLoMasAntiguo,
} from "../../saldos_de_partes/publico";
import { cargosParaElReparto } from "../casos-de-uso/cargos-para-el-reparto";
import type { TxDeCobranzaACuenta } from "../casos-de-uso/cobranza-a-cuenta";
import { DECLARACIONES_DE_LECTURAS_DE_COBRAR_DEUDA } from "../casos-de-uso/declaraciones-de-cobranza-a-cuenta";
import type {
  ApoyoDeLaCompensacion,
  DocumentoDeUnCargo,
} from "../casos-de-uso/puertos-de-compensacion";
import { ORIGEN_DEL_CARGO_DE_VENTA } from "../dominio/cargo-de-venta";
import { creditoAplicable } from "../dominio/cobranza-a-cuenta";
import { datosDeLosClientes } from "./datos-de-clientes";
import type { Transacciones } from "../../../puertos/transacciones";
import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";

/**
 * Las dos lecturas de «Cobrar deuda» (DEC-CCL-030), con la acción de cobrar a cuenta y NADA más que lo que hace falta para cobrar: nunca el límite, el historial ni las notas de la cuenta.
 * Buscar: solo por nombre, con un mínimo de letras y un tope de resultados; devuelve id y nombre. La hoja: las deudas de las sucursales que ve quien cobra (la MISMA lectura que el cobro,
 * `cargosParaElReparto`), su total y dos avisos sí/no (hay deuda en otra sucursal; hay saldo a favor), sin importes de eso. Solo lectura: no escribe ni audita.
 */
export const MINIMO_DE_LA_BUSQUEDA_DE_DEUDORES = 3;
/** El tope de lo que se escribe es el del nombre que se busca: la regla vive en su primitiva. */
export const LARGO_MAXIMO_DE_LA_BUSQUEDA_DE_DEUDORES = LARGO_MAXIMO_DEL_NOMBRE_O_RAZON_SOCIAL;
export const MAXIMO_DE_DEUDORES_ENCONTRADOS = 20;

export type DeudorEncontrado = Readonly<{ clienteId: string; nombre: string }>;

export type DeudaParaCobrarDelCliente = Readonly<{
  cargoId: string;
  /** De qué es (ticket o factura, con su número); `null` si el cargo no nació de ninguno (un ajuste o un comprobante cargado). */
  documento: DocumentoDeUnCargo | null;
  fecha: string;
  falta: ImporteJson;
  /** El ticket que originó el cargo, para llegar con él marcado; `null` si no vino de un ticket. */
  ticketId: string | null;
}>;

export type HojaDeLaDeuda = Readonly<{
  cliente: Readonly<{ id: string; nombre: string | null }>;
  /** Lo que debe en las sucursales que se ven, sin descontar saldo a favor. */
  total: ImporteJson;
  /** Lo más antiguo primero: el mismo orden en que se salda lo que no se marca. */
  deudas: readonly DeudaParaCobrarDelCliente[];
  hayDeudaEnOtraSucursal: boolean;
  tieneSaldoAFavor: boolean;
  /** El nombre de la sucursal pedida (rotula cada caja); `null` si no existe. */
  sucursal: string | null;
}>;

export type ErrorAlBuscarDeudores = "BUSQUEDA_CORTA" | MotivoDeRechazo | ErrorDePersistencia;
export type ErrorAlVerLaDeuda =
  "CLIENTE_NO_ENCONTRADO" | ErrorDeAlcance | MotivoDeRechazo | ErrorDePersistencia;

export type DependenciasDeCobrarDeuda<Tx extends TxDeCobranzaACuenta> = Readonly<{
  transacciones: Transacciones<Tx>;
  reglas: ReglasDeEmpresa;
  apoyo: ApoyoDeLaCompensacion<Tx>;
  /** El nombre de una sucursal de la empresa (rotula cada caja), o `null`: lo lee la composición. */
  nombreDeLaSucursal: (tx: Tx, empresa: EmpresaId, sucursal: SucursalId) => Promise<string | null>;
}>;

export function armarBuscarClientesConDeuda<Tx extends TxDeCobranzaACuenta>(
  d: DependenciasDeCobrarDeuda<Tx>,
) {
  return async function buscarClientesConDeuda(
    contexto: ContextoOperativo,
    entrada: Readonly<{ texto: string }>,
  ): Promise<Resultado<readonly DeudorEncontrado[], ErrorAlBuscarDeudores>> {
    const texto = entrada.texto.trim();
    const hoy = hoyEnArgentina(contexto.ahora);
    if (!hoy.ok) throw new Error("invariante rota: el reloj del contexto no da una fecha");
    return d.transacciones.ejecutar(
      { contexto, aislamiento: "read committed", soloLectura: true },
      async (
        tx,
      ): Promise<Resultado<readonly DeudorEncontrado[], "BUSQUEDA_CORTA" | MotivoDeRechazo>> => {
        const permiso = await exigirAccion(
          d.reglas,
          DECLARACIONES_DE_LECTURAS_DE_COBRAR_DEUDA.buscarClientesConDeuda.accion,
          () => tx.autorizacion.delActor(contexto),
        );
        if (!permiso.ok) return permiso;
        if (
          texto.length < MINIMO_DE_LA_BUSQUEDA_DE_DEUDORES ||
          texto.length > LARGO_MAXIMO_DE_LA_BUSQUEDA_DE_DEUDORES
        ) {
          return err("BUSQUEDA_CORTA");
        }
        const ids = (await tx.cuentasDeClientes.listar(contexto.empresaId)).map((f) => f.parteId);
        const conDeuda = [
          ...new Set(
            (await cargosAbiertosDeLasPartes(tx, contexto, ids, "A_COBRAR", hoy.valor)).map(
              (c) => c.parteId,
            ),
          ),
        ];
        const datos = await datosDeLosClientes(tx, contexto.empresaId, conDeuda);
        const encontrados = conDeuda.flatMap((clienteId) => {
          const nombre = datos.get(clienteId)?.nombre ?? null;
          return nombre !== null && coincideConLaBusqueda({ nombre, descripcion: null }, texto)
            ? [{ clienteId, nombre }]
            : [];
        });
        encontrados.sort(
          (a, b) =>
            a.nombre.localeCompare(b.nombre, "es") || a.clienteId.localeCompare(b.clienteId),
        );
        return ok(encontrados.slice(0, MAXIMO_DE_DEUDORES_ENCONTRADOS));
      },
    );
  };
}

export function armarDeudaParaCobrar<Tx extends TxDeCobranzaACuenta>(
  d: DependenciasDeCobrarDeuda<Tx>,
) {
  return async function deudaParaCobrar(
    contexto: ContextoOperativo,
    entrada: Readonly<{ clienteId: string; sucursalId: string }>,
  ): Promise<Resultado<HojaDeLaDeuda, ErrorAlVerLaDeuda>> {
    if (!esUuidCanonico(entrada.clienteId) || !esUuidCanonico(entrada.sucursalId)) {
      return err("CLIENTE_NO_ENCONTRADO");
    }
    const hoy = hoyEnArgentina(contexto.ahora);
    if (!hoy.ok) throw new Error("invariante rota: el reloj del contexto no da una fecha");
    // Una sola foto: el total, las deudas y los avisos salen del mismo momento.
    return d.transacciones.ejecutar(
      { contexto, aislamiento: "serializable", soloLectura: true },
      async (
        tx,
      ): Promise<
        Resultado<HojaDeLaDeuda, "CLIENTE_NO_ENCONTRADO" | ErrorDeAlcance | MotivoDeRechazo>
      > => {
        const permiso = await exigirAccion(
          d.reglas,
          DECLARACIONES_DE_LECTURAS_DE_COBRAR_DEUDA.deudaParaCobrar.accion,
          () => tx.autorizacion.delActor(contexto),
        );
        if (!permiso.ok) return permiso;
        const empresa = contexto.empresaId;
        // La sucursal pedida (rotula las cajas) tiene que ser de las de quien cobra.
        const delAlcance = exigirSucursal(
          await tx.autorizacion.sucursalesDelActor(contexto),
          sucursalId(entrada.sucursalId),
        );
        if (!delAlcance.ok) return delAlcance;
        if ((await tx.partes.obtener(empresa, entrada.clienteId)) === null) {
          return err("CLIENTE_NO_ENCONTRADO");
        }
        const leidos = await cargosParaElReparto(
          tx,
          contexto,
          entrada.clienteId,
          "SOLO_LO_VISIBLE",
        );
        if (!leidos.ok) throw new Error("invariante rota: leer solo lo visible no rechaza");
        const visibles = leidos.valor.cargos;
        const todos = await cargosAbiertosDeLasPartes(
          tx,
          contexto,
          [entrada.clienteId],
          "A_COBRAR",
          hoy.valor,
        );
        let total = importeCero(ARS);
        for (const c of visibles) total = sumar(total, c.pendiente);
        // El orden es el del reparto: se lo pide a la misma regla, repartiendo todo lo que se debe.
        const orden = total.unidades === 0n ? null : repartirLoMasAntiguo(visibles, total);
        if (orden !== null && !orden.ok) throw new Error("invariante rota: el total no se reparte");
        const porId = new Map(todos.map((c) => [c.asientoId, c]));
        const enOrden = (orden?.valor ?? []).flatMap((i) => {
          const c = porId.get(i.cargoId);
          return c === undefined ? [] : [c];
        });
        const documentos = await d.apoyo.documentosDeLosCargos(tx, empresa, enOrden);
        const creditos = await creditosAbiertos(tx, contexto, entrada.clienteId, "A_COBRAR");
        const datos = await datosDeLosClientes(tx, empresa, [entrada.clienteId]);
        const sucursal = await d.nombreDeLaSucursal(tx, empresa, sucursalId(entrada.sucursalId));
        return ok({
          cliente: {
            id: entrada.clienteId,
            nombre: datos.get(entrada.clienteId)?.nombre ?? null,
          },
          total: importeAJson(total),
          deudas: enOrden.map((c) => ({
            cargoId: c.asientoId,
            documento: documentos.get(c.asientoId) ?? null,
            fecha: c.fechaNegocio,
            falta: importeAJson(c.pendiente),
            ticketId: c.origenTipo === ORIGEN_DEL_CARGO_DE_VENTA ? c.origenId : null,
          })),
          hayDeudaEnOtraSucursal: todos.length > enOrden.length,
          tieneSaldoAFavor: creditos.some((c) => creditoAplicable(c.clase)),
          sucursal,
        });
      },
    );
  };
}
