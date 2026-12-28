import type { ContextoOperativo } from "../../../contexto/contexto";
import { huellaDeComando } from "../../../primitivas/libro/publico";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import {} from "../dominio/precio-pactado";
import type { Cuenta } from "../persistencia/repositorio-de-cuenta";
import type { Estadia } from "../persistencia/repositorio-de-estadias";
import type { Renglon } from "../persistencia/repositorio-de-precio";
import { dejarConstancia, ES_UUID, hoyDelPedido, prepararCaso } from "./comun";
import type { DependenciasDeReservas, TxDeReservas } from "./contrato";
import { bloquearCuentaYEstadia, cargarLasNochesEnTx, elRenglonSePuedePasar } from "./cuenta-en-tx";
import type { ErrorDeReservas } from "./errores";
import { exigirElPermiso } from "./precio-en-tx";
import { traducirErrores } from "./traducir";

type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;

const DE_LA_BASE = ["CLIENTE_NO_IDENTIFICADO", "CUENTA_CERRADA"] as const;

/** Abre la cuenta principal de la estadía (tomada y sin cuenta) con su constancia. */
export async function abrirEnTx(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  persona: Parameters<typeof cargarLasNochesEnTx>[2],
  estadia: Estadia,
  responsableParteId: string,
  id?: string,
): Promise<R<Cuenta>> {
  const cuenta = await tx.cuentasDeEstadia.abrir(contexto.empresaId, estadia.id, {
    ...(id === undefined ? {} : { id }),
    sucursalId: estadia.sucursalId,
    responsableParteId,
    abiertaPor: persona,
    abiertaEn: contexto.ahora,
  });
  if (cuenta === undefined) return err("CLAVE_REUTILIZADA");
  await dejarConstancia(tx, contexto, persona, {
    accion: "CUENTA_DE_ESTADIA_ABIERTA",
    entidad: "folio",
    entidadId: cuenta.id,
    despues: {
      estadiaId: estadia.id,
      sucursalId: estadia.sucursalId,
      responsableParteId,
    },
  });
  return ok(cuenta);
}

export type EntradaDeAbrirCuenta = Readonly<{
  /** Lo genera la pantalla por intento: es el id de la cuenta y la clave de idempotencia. */
  id: string;
  estadiaId: string;
  /** Quién paga; sin dato, el cliente de la estadía. */
  responsableParteId?: string | undefined;
}>;
export type SalidaDeAbrirCuenta = Readonly<{ cuenta: Cuenta; yaEstaba: boolean }>;

/**
 * Abrir la cuenta de una estadía (guard `folios.abrir`; la sucursal en el alcance), con un responsable identificado. Si el responsable no es el cliente de la estadía exige además
 * `estadias.ajustar_precio`. Repetición (`YA_ESTABA`): una estadía con cuenta devuelve esa, sin escribir ni auditar, aunque la pida otra clave; con OTRO responsable, `CUENTA_CON_OTRO_RESPONSABLE`.
 * Concurrencia: la estadía se toma `FOR UPDATE`; dos aperturas a la vez dejan una sola cuenta.
 */
export function armarAbrirCuentaDeLaEstadia(dependencias: DependenciasDeReservas) {
  return async function abrirCuentaDeLaEstadia(
    contexto: ContextoOperativo,
    entrada: EntradaDeAbrirCuenta,
  ): Promise<R<SalidaDeAbrirCuenta>> {
    const { responsableParteId } = entrada;
    if (
      !ES_UUID.test(entrada.id) ||
      !ES_UUID.test(entrada.estadiaId) ||
      (responsableParteId !== undefined && !ES_UUID.test(responsableParteId))
    ) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    const pedido = responsableParteId?.toLowerCase();
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeAbrirCuenta>> => {
          const previo = await prepararCaso(tx, contexto, dependencias.reglas, "folios.abrir");
          if (!previo.ok) return previo;
          const tomadas = await bloquearCuentaYEstadia(tx, contexto, entrada.estadiaId);
          if (!tomadas.ok) return tomadas;
          const { estadia, cuenta } = tomadas.valor;
          if (cuenta !== null) {
            return pedido !== undefined && pedido !== cuenta.responsableParteId
              ? err("CUENTA_CON_OTRO_RESPONSABLE")
              : ok({ cuenta, yaEstaba: true });
          }
          // La clave ya es de otra cuenta (de otra estadía).
          if ((await tx.cuentasDeEstadia.porId(contexto.empresaId, entrada.id)) !== null) {
            return err("CLAVE_REUTILIZADA");
          }
          if (estadia.estado === "CANCELADA" || estadia.estado === "NO_SHOW") {
            return err("ESTADIA_CERRADA");
          }
          const responsable = pedido ?? estadia.parteId;
          if (responsable === null) return err("CLIENTE_NO_IDENTIFICADO");
          if (responsable !== estadia.parteId) {
            const puede = await exigirElPermiso(
              tx,
              contexto,
              dependencias.reglas,
              "estadias.ajustar_precio",
            );
            if (!puede.ok) return puede;
          }
          const abierta = await abrirEnTx(
            tx,
            contexto,
            previo.valor.persona,
            estadia,
            responsable,
            entrada.id,
          );
          return abierta.ok ? ok({ cuenta: abierta.valor, yaEstaba: false }) : abierta;
        },
      ),
      DE_LA_BASE,
    );
  };
}

export type EntradaDePasarNoches = Readonly<{
  /** Lo genera la pantalla por intento: la clave de idempotencia del pase. */
  id: string;
  estadiaId: string;
  /** Los renglones que se vieron en la pantalla y se quieren pasar. */
  renglonIds: readonly string[];
}>;
export type SalidaDePasarNoches = Readonly<{
  cuentaId: string;
  /** La suma de los cargos de la cuenta (texto decimal). */
  /** Lo que ya está en la cuenta. NO es el saldo de la estadía, que además cuenta las noches sin pasar. */
  sumaDeLosCargos: string;
  yaEstaba: boolean;
}>;

/**
 * Pasar noches pactadas a la cuenta de la estadía (guard `estadias.liquidar`): un cargo por renglón, todo o nada. Solo de una estadía en casa o finalizada y solo noches que una salida
 * anticipada ya no puede sacar. Si la estadía no tiene cuenta la abre con su cliente (exige `folios.abrir`). Repetición (`CLAVE_DE_IDEMPOTENCIA`): la misma clave y los mismos renglones no
 * escriben; con otros, `CLAVE_REUTILIZADA`. Concurrencia: se toman la cuenta y la estadía; dos pases a la vez cargan cada noche una sola vez (`NOCHE_YA_PASADA` para quien llega segundo).
 */
export function armarPasarNochesALaCuenta(dependencias: DependenciasDeReservas) {
  return async function pasarNochesALaCuenta(
    contexto: ContextoOperativo,
    entrada: EntradaDePasarNoches,
  ): Promise<R<SalidaDePasarNoches>> {
    if (!ES_UUID.test(entrada.id) || !ES_UUID.test(entrada.estadiaId)) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    if (!Array.isArray(entrada.renglonIds)) return err("CAMBIOS_INVALIDOS");
    const ids: readonly string[] = entrada.renglonIds;
    if (
      ids.length < 1 ||
      ids.length > 1000 ||
      !ids.every((i) => typeof i === "string" && ES_UUID.test(i)) ||
      new Set(ids).size !== ids.length
    ) {
      return err("CAMBIOS_INVALIDOS");
    }
    const hoy = hoyDelPedido(contexto);
    if (!hoy.ok) return hoy;
    const huella = huellaDeComando("LIQUIDAR", [entrada.estadiaId], [[...ids].sort()]);
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDePasarNoches>> => {
          const previo = await prepararCaso(tx, contexto, dependencias.reglas, "estadias.liquidar");
          if (!previo.ok) return previo;
          const tomadas = await bloquearCuentaYEstadia(tx, contexto, entrada.estadiaId);
          if (!tomadas.ok) return tomadas;
          const { estadia } = tomadas.valor;
          let { cuenta } = tomadas.valor;
          const hecha = await tx.cuentasDeEstadia.liquidacionPorId(contexto.empresaId, entrada.id);
          if (hecha !== null) {
            if (hecha.huella !== huella || cuenta === null) return err("CLAVE_REUTILIZADA");
            const sumaDeLosCargos = await tx.cuentasDeEstadia.sumaDeLosCargos(
              contexto.empresaId,
              cuenta.id,
            );
            return ok({ cuentaId: cuenta.id, sumaDeLosCargos, yaEstaba: true });
          }
          if (estadia.estado !== "EN_CASA" && estadia.estado !== "FINALIZADA") {
            return err("TRANSICION_NO_PERMITIDA");
          }
          const vigentes = await tx.renglonesPactados.vigentes(contexto.empresaId, estadia.id);
          const pedidos: Renglon[] = [];
          for (const id of ids) {
            const r = vigentes.find((v) => v.id === id);
            if (r === undefined) return err("RENGLON_NO_ENCONTRADO");
            if (r.liquidacionId !== null) return err("NOCHE_YA_PASADA");
            if (!elRenglonSePuedePasar(r, estadia, hoy.valor)) {
              return err("NOCHE_TODAVIA_NO_SE_PUEDE_PASAR");
            }
            pedidos.push(r);
          }
          if (cuenta === null) {
            const puede = await exigirElPermiso(tx, contexto, dependencias.reglas, "folios.abrir");
            if (!puede.ok) return puede;
            if (estadia.parteId === null) return err("CLIENTE_NO_IDENTIFICADO");
            const abierta = await abrirEnTx(
              tx,
              contexto,
              previo.valor.persona,
              estadia,
              estadia.parteId,
            );
            if (!abierta.ok) return abierta;
            cuenta = abierta.valor;
          }
          const cargadas = await cargarLasNochesEnTx(tx, contexto, previo.valor.persona, {
            cuenta,
            estadia,
            renglones: pedidos,
            liquidacionId: entrada.id,
            huella,
          });
          if (!cargadas.ok) return cargadas;
          const sumaDeLosCargos = await tx.cuentasDeEstadia.sumaDeLosCargos(
            contexto.empresaId,
            cuenta.id,
          );
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "NOCHES_PASADAS_A_LA_CUENTA",
            entidad: "folio",
            entidadId: cuenta.id,
            despues: {
              estadiaId: estadia.id,
              sucursalId: estadia.sucursalId,
              noches: pedidos.map((r) => r.noche),
              sumaDeLosCargos,
            },
          });
          return ok({ cuentaId: cuenta.id, sumaDeLosCargos, yaEstaba: false });
        },
      ),
      DE_LA_BASE,
    );
  };
}
