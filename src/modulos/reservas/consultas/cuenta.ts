import {
  importeATexto,
  importeDesdeJson,
  importeDesdeTexto,
  restar,
} from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import { senasDeLaEstadiaEnTx } from "../casos-de-uso/facturacion-en-tx";
import { faltaCobrarDirectoEnTx } from "../casos-de-uso/falta-cobrar-directo-en-tx";
import { exigirSucursal } from "../../../capacidades/permisos/alcance";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { comprobarQueOpera } from "../../../contexto/estados";
import { sucursalId as aSucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import {
  fechaCivilDesdeTexto,
  sumarDiasCiviles,
  type FechaCivil,
} from "../../../primitivas/tiempo/fecha-civil";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { cargarEstadosDeLaEmpresa } from "../../empresas/publico";
import { ES_UUID, hoyDelPedido } from "../casos-de-uso/comun";
import type { DependenciasDeReservas, TxDeReservas } from "../casos-de-uso/contrato";
import type { ErrorDeReservas } from "../casos-de-uso/errores";
import { propuestaDeLaSena, type TipoDeResolucion } from "../casos-de-uso/propuesta-de-sena";
import type { Cargo, Cuenta } from "../persistencia/repositorio-de-cuenta";
import type { Estadia } from "../persistencia/repositorio-de-estadias";
import {
  elRenglonSePuedePasar,
  nochesSinPrecio,
  saldoDeLaEstadia,
} from "../casos-de-uso/cuenta-en-tx";
import type { Renglon } from "../persistencia/repositorio-de-precio";
import { DECLARACIONES_DE_CONSULTAS_DE_RESERVAS as D } from "./declaraciones";
import {
  loQueSigueCobrado,
  todosLosCobrosDeLaEstadiaEnTx,
  type CobroDeSenaConHistoria,
} from "./cobros-en-tx";
import { nombresDeLoCobrado } from "./precio";

type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;

// Serializable (la de fábrica): los cargos, el saldo y las noches sin pasar salen de una sola foto.
const LECTURA = { soloLectura: true } as const;

export type EntradaDeLaCuentaDeLaEstadia = Readonly<{ estadiaId: string }>;
export type CuentaDeLaEstadia = Readonly<{
  /** `null` si todavía no se abrió. */
  cuenta: Cuenta | null;
  cargos: readonly Cargo[];
  /** Las noches sin precio cargado: no están en `sinPasar` ni en `saldo`. Vacía en una cancelada o que no se presentó. */
  nochesSinPrecio: readonly string[];
  /** Solo lo que ya está en la cuenta (la suma de sus cargos). No se muestra como «saldo». */
  enLaCuenta: string;
  /** Lo que falta pagar: la cuenta más las noches sin pasar menos lo cobrado (`saldoDeLaEstadia`). Es el único «saldo» que se muestra. */
  saldo: string;
  /** Lo que todavía se le puede cobrar al huésped (`faltaCobrarDirectoEnTx`, el mismo del tope del cobro): sin lo facturado a cuenta; «0.00» si no queda nada. */
  faltaCobrarDirecto: string;
  /** Los cobros de seña de la estadía, en el orden en que se hicieron; uno anulado sigue en la lista y no cuenta en el saldo. */
  cobros: readonly (Omit<CobroDeSenaConHistoria, "cajaCerrada" | "descontado"> &
    Readonly<{ sePuedeAnular: boolean; sePuedeDevolver: boolean }> &
    ResolucionDeUnCobro)[];
  /** Las noches pactadas que todavía no se pasaron a la cuenta, con si hoy se pueden pasar y, si no, desde qué día. */
  sinPasar: readonly (Renglon & Readonly<{ sePuedePasar: boolean; desde: string | null }>)[];
  /** El encabezado: qué habitación, de quién y cuándo. */
  estadia: Readonly<{
    habitacion: string;
    titular: string;
    entrada: string;
    salida: string;
    estado: string;
    parteId: string | null;
  }>;
  /** El nombre de cada producto que figura en los cargos y en las noches sin pasar. */
  productos: readonly Readonly<{ id: string; nombre: string }>[];
  /** Lo que la pantalla avisa del cliente de la estadía: sin cliente no hay a quién abrirle la cuenta; sin documento puede hacer falta para facturar. */
  delCliente: "SIN_CLIENTE" | "SIN_DOCUMENTO" | null;
}>;

type ResolucionDeUnCobro = Readonly<{
  /** Las retenciones y los «a favor» vigentes de la seña. */
  resoluciones: readonly Readonly<{ id: string; tipo: TipoDeResolucion; importe: string }>[];
  /** Con una cancelada o no presentada: lo que falta resolver, lo propuesto retener y qué se ofrece. `null` si no hay nada que resolver. */
  porResolver: Readonly<{
    propuesto: string;
    destino: TipoDeResolucion;
    /** Lo que queda de la seña sin usar ni dejar a favor. */
    libre: string;
    retener: boolean;
    aFavor: boolean;
  }> | null;
}>;

export async function loDelCliente(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  parteId: string | null,
): Promise<CuentaDeLaEstadia["delCliente"]> {
  const parte = parteId === null ? null : await tx.partes.obtener(contexto.empresaId, parteId);
  if (parte === null) return "SIN_CLIENTE";
  return parte.documento === null ? "SIN_DOCUMENTO" : null;
}

/** El primer día en que una noche que hoy no se puede pasar se va a poder: la de la entrada, ese día; las demás, al siguiente. */
function desdeCuando(noche: string, entrada: string): string {
  if (noche <= entrada) return entrada;
  const civil = fechaCivilDesdeTexto(noche);
  if (!civil.ok) throw new Error("una noche que no es una fecha");
  const siguiente = sumarDiasCiviles(civil.valor, 1);
  if (!siguiente.ok) throw new Error(siguiente.error);
  return siguiente.valor;
}

/** La cuenta de una estadía (guard `folios.ver`; la sucursal en el alcance de quien mira): sus cargos, el saldo y lo que falta pasar. Los importes los suma la base. */
export function crearConsultasDeCuenta(dependencias: DependenciasDeReservas) {
  return {
    /** Si el cobro de ese intento (su clave) está registrado en esa estadía. Solo lee: es lo que se pregunta tras un corte, sin volver a cobrar. */
    cobroDeLaClave: async (
      contexto: ContextoOperativo,
      entrada: Readonly<{ estadiaId: string; clave: string }>,
    ): Promise<R<Readonly<{ entro: boolean }>>> => {
      if (![entrada.estadiaId, entrada.clave].every((v) => ES_UUID.test(v))) {
        return err("IDENTIFICADOR_INVALIDO");
      }
      return dependencias.transacciones.ejecutar(
        { contexto, ...LECTURA },
        async (tx): Promise<R<Readonly<{ entro: boolean }>>> => {
          const permiso = await exigirAccion(dependencias.reglas, D.cobroDeLaClave.accion, () =>
            tx.autorizacion.delActor(contexto),
          );
          if (!permiso.ok) return permiso;
          const estadia = await tx.estadias.porId(contexto.empresaId, entrada.estadiaId);
          if (estadia === null) return err("ESTADIA_NO_ENCONTRADA");
          const alcance = exigirSucursal(
            await tx.autorizacion.sucursalesDelActor(contexto),
            aSucursalId(estadia.sucursalId),
          );
          if (!alcance.ok) return alcance;
          const cobro = await tx.cobrosDeEstadia.porId(
            contexto.empresaId,
            entrada.clave.toLowerCase(),
          );
          return ok({ entro: cobro?.estadiaId === estadia.id });
        },
      );
    },
    cuentaDeLaEstadia: async (
      contexto: ContextoOperativo,
      entrada: EntradaDeLaCuentaDeLaEstadia,
    ): Promise<R<CuentaDeLaEstadia>> => {
      if (typeof entrada.estadiaId !== "string" || !ES_UUID.test(entrada.estadiaId)) {
        return err("IDENTIFICADOR_INVALIDO");
      }
      const hoy = hoyDelPedido(contexto);
      if (!hoy.ok) return hoy;
      return dependencias.transacciones.ejecutar(
        { contexto, ...LECTURA },
        async (tx): Promise<R<CuentaDeLaEstadia>> => {
          const permiso = await exigirAccion(dependencias.reglas, D.cuentaDeLaEstadia.accion, () =>
            tx.autorizacion.delActor(contexto),
          );
          if (!permiso.ok) return permiso;
          const opera = comprobarQueOpera(
            contexto.empresaId,
            await cargarEstadosDeLaEmpresa(tx, contexto.empresaId),
          );
          if (!opera.ok) return opera;
          const estadia = await tx.estadias.porId(contexto.empresaId, entrada.estadiaId);
          if (estadia === null) return err("ESTADIA_NO_ENCONTRADA");
          const alcance = exigirSucursal(
            await tx.autorizacion.sucursalesDelActor(contexto),
            aSucursalId(estadia.sucursalId),
          );
          if (!alcance.ok) return alcance;
          const cuenta = await tx.cuentasDeEstadia.principalDe(contexto.empresaId, estadia.id);
          const renglones = await tx.renglonesPactados.vigentes(contexto.empresaId, estadia.id);
          const cargos =
            cuenta === null ? [] : await tx.cuentasDeEstadia.cargos(contexto.empresaId, cuenta.id);
          const sinPasar = renglones
            .filter((r) => r.liquidacionId === null)
            .map((r) => {
              const sePuedePasar = elRenglonSePuedePasar(r, estadia, hoy.valor);
              return {
                ...r,
                sePuedePasar,
                desde: sePuedePasar ? null : desdeCuando(r.noche, estadia.entrada),
              };
            });
          const fila = await tx.estadias.deLaListaPorId(contexto.empresaId, estadia.id);
          if (fila === null) return err("ESTADIA_NO_ENCONTRADA");
          const enLaCuenta =
            cuenta === null
              ? "0.00"
              : await tx.cuentasDeEstadia.sumaDeLosCargos(contexto.empresaId, cuenta.id);
          const delCliente = await loDelCliente(tx, contexto, estadia.parteId);
          const cobros = await cobrosConSuOferta(tx, contexto, estadia, delCliente === null);
          const { directo } = await faltaCobrarDirectoEnTx(tx, contexto, estadia, cuenta);
          return ok({
            cuenta,
            cargos,
            nochesSinPrecio:
              estadia.estado === "CANCELADA" || estadia.estado === "NO_SHOW"
                ? []
                : nochesSinPrecio(
                    estadia.entrada as FechaCivil,
                    estadia.salida as FechaCivil,
                    renglones.map((r) => r.noche),
                  ),
            enLaCuenta,
            saldo: saldoDeLaEstadia(
              enLaCuenta,
              sinPasar,
              cobros.filter((c) => !c.anulado).map((c) => loQueSigueCobrado(c).monto),
            ),
            faltaCobrarDirecto: directo,
            cobros,
            sinPasar,
            estadia: {
              habitacion: fila.habitacion,
              titular: fila.titular,
              entrada: fila.entrada,
              salida: fila.salida,
              estado: fila.estado,
              parteId: fila.parteId,
            },
            productos: await nombresDeLoCobrado(tx, contexto, [
              ...sinPasar,
              ...cargos.flatMap((c) =>
                c.productoId === null ? [] : [{ productoId: c.productoId }],
              ),
            ]),
            delCliente,
          });
        },
      );
    },
  };
}

/**
 * Los cobros de la cuenta, con si «Anular» y «Devolver» tienen sentido (ninguno con la seña ya descontada). Devolver: una seña (no un pago) sin anular, sin factura y con algo sin devolver. Anular: no con la seña ya anulada, con la caja de ese cobro cerrada, con algo ya devuelto ni con una factura que siga valiendo (antes va su nota de crédito). Es lo que
 * se OFRECE: el servidor y la base lo vuelven a decidir al anular.
 */
async function cobrosConSuOferta(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  estadia: Estadia,
  clienteIdentificado: boolean,
) {
  const todos = await todosLosCobrosDeLaEstadiaEnTx(tx, contexto, {
    estadiaId: estadia.id,
    sucursalId: estadia.sucursalId,
  });
  if (todos === null) return [];
  const facturadas = new Set(
    (await senasDeLaEstadiaEnTx(tx, contexto, estadia.id))
      .filter((s) => s.factura !== null)
      .map((s) => s.cobroId),
  );
  const resoluciones = (
    await tx.cobrosDeEstadia.resolucionesDeLaEstadia(contexto.empresaId, estadia.id)
  ).filter((r) => !r.anulada);
  const sinResolver = estadia.estado === "CANCELADA" || estadia.estado === "NO_SHOW";
  const porResolverDe = async (
    c: CobroDeSenaConHistoria,
  ): Promise<ResolucionDeUnCobro["porResolver"]> => {
    if (!sinResolver || c.anulado || c.tipo !== "SENA") return null;
    const guardado = await tx.cobrosDeEstadia.porId(contexto.empresaId, c.cobroId);
    if (guardado === null) return null;
    const libre = restar(
      importeDesdeTexto(ARS, guardado.libreEnLaCuenta),
      importeDesdeJson(c.aFavor),
    );
    if (libre.unidades <= 0n) return null;
    const vigente = (tipo: TipoDeResolucion) =>
      resoluciones.some((r) => r.cobroId === c.cobroId && r.tipo === tipo);
    const retener = !vigente("RETENCION");
    const aFavor = clienteIdentificado && !vigente("A_FAVOR");
    if (!retener && !aFavor) return null;
    const { importe, destino } = await propuestaDeLaSena(tx, contexto, estadia, c, libre);
    return {
      propuesto: importeATexto(importe),
      destino,
      libre: importeATexto(libre),
      retener,
      aFavor,
    };
  };
  const porResolver = new Map<string, ResolucionDeUnCobro["porResolver"]>();
  // De a una: la transacción no admite consultas a la vez.
  for (const c of todos) porResolver.set(c.cobroId, await porResolverDe(c));
  return todos.map(({ cajaCerrada, descontado, ...c }) => ({
    ...c,
    resoluciones: resoluciones
      .filter((r) => r.cobroId === c.cobroId)
      .map((r) => ({ id: r.id, tipo: r.tipo, importe: r.importe })),
    porResolver: porResolver.get(c.cobroId) ?? null,
    sePuedeAnular:
      !c.anulado &&
      !descontado &&
      !cajaCerrada &&
      !facturadas.has(c.cobroId) &&
      importeDesdeJson(c.devuelto).unidades === 0n &&
      importeDesdeJson(c.retenido).unidades === 0n &&
      importeDesdeJson(c.aFavor).unidades === 0n,
    sePuedeDevolver:
      !c.anulado &&
      !descontado &&
      c.tipo === "SENA" &&
      !facturadas.has(c.cobroId) &&
      restar(importeDesdeJson(loQueSigueCobrado(c)), importeDesdeJson(c.aFavor)).unidades > 0n,
  }));
}
