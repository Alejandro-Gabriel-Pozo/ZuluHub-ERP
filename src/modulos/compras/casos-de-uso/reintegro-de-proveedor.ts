import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { crearDirectorioDePartes } from "../../clientes/publico";
import { textoDeImporte } from "../dominio/decimal";
import { decidirPorHuella } from "../dominio/huella";
import { esUuid } from "../dominio/identificadores";
import {
  huellaDeAnularReintegro,
  huellaDelReintegro,
  importeEnEfectivo,
  leerReintegro,
} from "../dominio/reintegro-de-proveedor";
import { motivoDeAnulacionDesdeTexto } from "../dominio/registrar-compra";
import type { ReintegroGuardado } from "../persistencia/repositorio-de-reintegros";
import { autorizar, traducir } from "./comun";
import type { TxDeCompras } from "./contrato";
import type { ErrorDeCompras } from "./errores";
import type { DependenciasDeReintegros } from "./libro-de-reintegros";
import { exigirAlcanceDeLosCentros } from "./pago-a-cuenta-comun";
import { esErrorDePersistencia } from "../../../puertos/transacciones";

type R<S> = Resultado<S, ErrorDeCompras>;

const directorio = crearDirectorioDePartes();

/**
 * Las restricciones únicas que dicen «ya se anuló» cuando dos anulaciones del mismo reintegro corren a la vez: la de la cabecera `(empresa, anula_a)` y, como el libro corre primero y deriva sus claves del reintegro, la del
 * espejo del asiento y la clave de la imputación que deshace.
 */
const RESTRICCIONES_DEL_ESPEJO_UNICO: readonly string[] = [
  "reintegro_de_proveedor_anula_uk",
  "asiento_de_saldo_anula_uk",
  "asiento_de_saldo_clave_uk",
  "imputacion_de_saldo_clave_uk",
];

export type EntradaDeRegistrarReintegro = Readonly<{
  /** Un UUID que genera la pantalla al abrir: es la idempotencia del reintegro (el doble clic deja UN solo reintegro). */
  clave: string;
  proveedorId: string;
  moneda?: string;
  /** Fecha civil `YYYY-MM-DD` en que se cobró, no futura (el «hoy» de Argentina). */
  fecha: string;
  /** Los medios con que llegó la plata, cada uno con su importe (texto decimal): la suma es lo reintegrado. Un medio de cada tipo. */
  medios: readonly Readonly<{ medio: string; importe: string }>[];
  /**
   * Solo con un medio `EFECTIVO`, y con él es OBLIGATORIA (CP-4b): la plata de la línea en efectivo (no la del total) entra a esta caja abierta en la misma transacción. Sin ella, un reintegro con efectivo no se registra
   * (`SALIDA_DE_CAJA_INVALIDA`); sin efectivo no se admite. Sin sesión abierta en esa caja, el reintegro NO se registra (falla con su código) y se puede volver a pedir por otro medio.
   */
  ingresoDeCaja?: Readonly<{ cajaId: string; motivo: string }>;
  /** De qué saldos a favor sale y cuánto de cada uno (la suma es lo reintegrado). */
  creditos: readonly Readonly<{ tipo: string; id: string; orden: number; importe: string }>[];
  /** Obligatorio: queda en el reintegro, con quién y cuándo. */
  motivo: string;
}>;
export type SalidaDeRegistrarReintegro = Readonly<{ reintegroId: string; yaExistia: boolean }>;

/** El alcance de quien repite o anula sobre los centros de costo de un reintegro ya hecho: sin él no se devuelve nada de lo hecho. */
async function alcanceDelReintegroExistente(
  tx: TxDeCompras,
  contexto: ContextoOperativo,
  dependencias: DependenciasDeReintegros,
  reintegroId: string,
): Promise<Resultado<null, ErrorDeCompras>> {
  const centros = await dependencias.libroDeReintegros.centrosDeCostoDelReintegro(tx, contexto, {
    reintegroId,
  });
  if (!centros.ok) return err(centros.error);
  return exigirAlcanceDeLosCentros(tx, contexto, centros.valor);
}

/**
 * Registrar el reintegro de un proveedor (Compras CP-4a; decisiones del dueño del 04/12/2026): el proveedor DEVUELVE plata y uno o varios de sus saldos a favor (anticipo no usado, excedente de un pago, nota de crédito sin
 * aplicar) bajan. Un asiento `REINTEGRO_DE_PROVEEDOR` en el libro, imputado contra cada crédito, más la cabecera con sus medios; la línea en efectivo (CP-4b) entra a una caja abierta en la misma transacción, ANTES del libro (la cerradura
 * de la sesión de caja se toma antes que las del libro, como en el pago: ver el hallazgo del orden de cerraduras). Guard `comprobantes_de_proveedor.pagar` y alcance sobre
 * los centros de costo de lo asentado (un saldo «sin sucursal» exige TODAS). Qué crédito se puede reintegrar lo decide UNA regla (`esCreditoReintegrable`): una retención, un ajuste manual o un crédito sin saldo se rechazan.
 * Todo o nada: un fallo del libro o del alcance deshace el reintegro entero. Repetición (`CLAVE_DE_IDEMPOTENCIA`): misma clave y mismo pedido devuelve el reintegro con `yaExistia` sin escribir ni auditar, aunque el estado
 * haya cambiado; misma clave y otro pedido, `CLAVE_REUTILIZADA`. Dos reintegros a la vez sobre el mismo crédito que juntos lo pasan: gana uno (el tope lo impone la base). Moneda distinta de pesos, `MONEDA_NO_SOPORTADA`.
 */
export function armarRegistrarReintegroDeProveedor(dependencias: DependenciasDeReintegros) {
  return async function registrarReintegroDeProveedor(
    contexto: ContextoOperativo,
    entrada: EntradaDeRegistrarReintegro,
  ): Promise<R<SalidaDeRegistrarReintegro>> {
    const { empresaId } = contexto;
    if (contexto.personaId === null) return err("SIN_PERMISO");
    const persona = contexto.personaId;
    if (!esUuid(entrada.clave) || !esUuid(entrada.proveedorId)) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    if (entrada.moneda !== undefined && entrada.moneda !== "ARS") return err("MONEDA_NO_SOPORTADA");
    const pedido = leerReintegro(entrada, contexto.ahora);
    if (!pedido.ok) return pedido;
    // La clave y el proveedor se usan en minúscula: es la forma canónica del libro.
    const clave = entrada.clave.toLowerCase();
    const proveedorId = entrada.proveedorId.toLowerCase();
    const huella = huellaDelReintegro(proveedorId, pedido.valor);
    const total = textoDeImporte(pedido.valor.total);
    const enEfectivo = textoDeImporte(importeEnEfectivo(pedido.valor));
    return traducir(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeRegistrarReintegro>> => {
          const permiso = await autorizar(tx, contexto, dependencias.reglas, [
            "comprobantes_de_proveedor.pagar",
          ]);
          if (!permiso.ok) return permiso;
          // La repetición va ANTES de mirar el estado de hoy (proveedor dado de baja, crédito ya reintegrado): el mismo pedido devuelve lo hecho.
          const previa = await tx.reintegrosDeProveedor.porClave(empresaId, clave);
          if (previa !== null)
            return await deRepeticion(tx, contexto, dependencias, previa, huella);
          const proveedor = await directorio.parteParaOperacion(
            tx,
            empresaId,
            proveedorId,
            "PROVEEDOR",
          );
          if (!proveedor.ok) return err("PROVEEDOR_NO_ENCONTRADO");
          const reintegroId = await tx.reintegrosDeProveedor.insertar(empresaId, {
            proveedorId: proveedor.valor.id,
            fechaDeCobro: pedido.valor.fechaDeCobro,
            importe: total,
            medios: pedido.valor.medios,
            motivo: pedido.valor.motivo,
            clave,
            huella,
            registradoPor: persona,
          });
          if (reintegroId === undefined) {
            // Chocó con la clave: otro pedido igual ganó la carrera. Se decide como la repetición (misma huella: lo hecho; otra: clave reutilizada).
            const ganador = await tx.reintegrosDeProveedor.porClave(empresaId, clave);
            if (ganador === null) {
              throw new Error("el reintegro chocó con una restricción única que no es la clave");
            }
            return await deRepeticion(tx, contexto, dependencias, ganador, huella);
          }
          // La caja primero: sin sesión abierta el reintegro no se registra (y se puede pedir por otro medio); la cerradura de la sesión se toma antes que las del libro, como en el pago.
          let ingreso: Readonly<{ cajaId: string; movimientoId: string }> | null = null;
          if (pedido.valor.ingresoDeCaja !== null) {
            const { cajaId, motivo } = pedido.valor.ingresoDeCaja;
            // Sin el puerto de caja el efectivo no entra a ninguna parte: se rechaza antes de escribir en el libro.
            if (dependencias.ingresoDeCaja === undefined) return err("INGRESO_DE_CAJA_RECHAZADO");
            const entra = await dependencias.ingresoDeCaja.registrar(tx, contexto, {
              cajaId,
              reintegroId,
              importe: enEfectivo,
              motivo,
            });
            if (!entra.ok) return err(entra.error);
            ingreso = { cajaId, movimientoId: entra.valor.movimientoId };
          }
          const enElLibro = await dependencias.libroDeReintegros.registrarReintegro(tx, contexto, {
            reintegroId,
            proveedorId: proveedor.valor.id,
            total,
            creditos: pedido.valor.creditos.map((c) => ({
              tipo: c.tipo,
              id: c.id,
              orden: c.orden,
              importe: textoDeImporte(c.importe),
            })),
            hechoEn: contexto.ahora,
          });
          if (!enElLibro.ok) return err(enElLibro.error);
          // El alcance sobre lo que quedó asentado (sus centros de costo): un saldo sin sucursal es de quien alcanza TODAS.
          const alcance = await exigirAlcanceDeLosCentros(tx, contexto, enElLibro.valor.centros);
          if (!alcance.ok) return alcance;
          await tx.auditoria.registrar({
            empresaId,
            actorPersonaId: persona,
            accion: "REINTEGRO_DE_PROVEEDOR_REGISTRADO",
            entidad: "reintegro_de_proveedor",
            entidadId: reintegroId,
            despues: {
              proveedorId: proveedor.valor.id,
              fechaDeCobro: pedido.valor.fechaDeCobro,
              importe: total,
              medios: pedido.valor.medios,
              creditos: pedido.valor.creditos.map((c) => ({
                tipo: c.tipo,
                id: c.id,
                orden: c.orden,
                importe: textoDeImporte(c.importe),
              })),
              motivo: pedido.valor.motivo,
              ...(ingreso === null
                ? {}
                : {
                    cajaId: ingreso.cajaId,
                    movimientoDeCajaId: ingreso.movimientoId,
                    importeEnEfectivo: enEfectivo,
                  }),
            },
          });
          return ok({ reintegroId, yaExistia: false });
        },
      ),
    );
  };
}

/**
 * Lo que devuelve una clave que ya hizo algo: el mismo pedido (misma huella, y no un espejo) devuelve lo hecho, solo a quien alcanza lo que el reintegro tocó; otra cosa es `CLAVE_REUTILIZADA`.
 */
async function deRepeticion(
  tx: TxDeCompras,
  contexto: ContextoOperativo,
  dependencias: DependenciasDeReintegros,
  previa: ReintegroGuardado,
  huella: string,
): Promise<R<SalidaDeRegistrarReintegro>> {
  if (previa.anulaA !== null || decidirPorHuella(previa.huella, huella) !== "REPETIDA") {
    return err("CLAVE_REUTILIZADA");
  }
  const alcance = await alcanceDelReintegroExistente(tx, contexto, dependencias, previa.id);
  if (!alcance.ok) return alcance;
  return ok({ reintegroId: previa.id, yaExistia: true });
}

export type EntradaDeAnularReintegro = Readonly<{
  /** Un UUID que genera la pantalla al abrir: es la idempotencia de la anulación. */
  clave: string;
  reintegroId: string;
  /** Obligatorio. */
  motivo: string;
}>;
export type SalidaDeAnularReintegro = Readonly<{ anulado: true; yaExistia: boolean }>;

/**
 * Anular un reintegro (Compras CP-4a): queda el espejo del reintegro y el del asiento del libro (nada se borra), con quién, cuándo y por qué; las imputaciones se deshacen y los saldos a favor vuelven a estar disponibles. Guard
 * `comprobantes_de_proveedor.anular_pago` y alcance sobre los centros de costo de lo asentado. Repetición: el mismo pedido (misma clave y mismo motivo) devuelve lo hecho (`yaExistia`) aunque el estado haya cambiado; la misma
 * clave con otro contenido es `CLAVE_REUTILIZADA`; otra clave sobre un reintegro ya anulado es `REINTEGRO_YA_ANULADO` y no escribe. Dos anulaciones a la vez dejan UNA (la única del espejo en la base).
 */
export function armarAnularReintegro(dependencias: DependenciasDeReintegros) {
  return async function anularReintegro(
    contexto: ContextoOperativo,
    entrada: EntradaDeAnularReintegro,
  ): Promise<R<SalidaDeAnularReintegro>> {
    const { empresaId } = contexto;
    if (contexto.personaId === null) return err("SIN_PERMISO");
    const persona = contexto.personaId;
    const motivo = motivoDeAnulacionDesdeTexto(entrada.motivo);
    if (!motivo.ok) return motivo;
    if (!esUuid(entrada.clave)) return err("IDENTIFICADOR_INVALIDO");
    if (!esUuid(entrada.reintegroId)) return err("REINTEGRO_NO_ENCONTRADO");
    const clave = entrada.clave.toLowerCase();
    const reintegroId = entrada.reintegroId.toLowerCase();
    const huella = huellaDeAnularReintegro(reintegroId, motivo.valor);
    const resultado = await dependencias.transacciones.ejecutar(
      { contexto },
      async (tx): Promise<R<SalidaDeAnularReintegro>> => {
        const permiso = await autorizar(tx, contexto, dependencias.reglas, [
          "comprobantes_de_proveedor.anular_pago",
        ]);
        if (!permiso.ok) return permiso;
        const reintegro = await tx.reintegrosDeProveedor.obtener(empresaId, reintegroId);
        // Una fila espejo no es un reintegro que se pueda anular.
        if (reintegro === null || reintegro.anulaA !== null) return err("REINTEGRO_NO_ENCONTRADO");
        // La clave del pedido es la del espejo: repetirlo devuelve lo hecho, aunque el estado haya cambiado.
        const previa = await tx.reintegrosDeProveedor.porClave(empresaId, clave);
        if (previa !== null) {
          if (
            previa.anulaA !== reintegro.id ||
            decidirPorHuella(previa.huella, huella) !== "REPETIDA"
          ) {
            return err("CLAVE_REUTILIZADA");
          }
          const dentro = await alcanceDelReintegroExistente(
            tx,
            contexto,
            dependencias,
            reintegro.id,
          );
          return dentro.ok ? ok({ anulado: true, yaExistia: true }) : dentro;
        }
        if ((await tx.reintegrosDeProveedor.espejoDe(empresaId, reintegro.id)) !== null) {
          return err("REINTEGRO_YA_ANULADO");
        }
        const alcance = await alcanceDelReintegroExistente(
          tx,
          contexto,
          dependencias,
          reintegro.id,
        );
        if (!alcance.ok) return alcance;
        // El espejo primero: dos anulaciones a la vez chocan acá (único `(empresa, anula_a)`) y la que pierde no llega a tocar la caja ni el libro.
        await tx.reintegrosDeProveedor.anular(empresaId, reintegro, {
          por: persona,
          motivo: motivo.valor,
          clave,
          huella,
        });
        // Después la caja y recién después el libro (el mismo orden de cerraduras que al registrar). Sin ingreso de caja para este reintegro (no hubo efectivo) no hace nada; si la sesión ya no está abierta, o la
        // plata ya no está en ella, el reintegro NO se anula (todo o nada: este error deshace el espejo de arriba).
        if (dependencias.ingresoDeCaja !== undefined) {
          const devuelto = await dependencias.ingresoDeCaja.anular(tx, contexto, {
            reintegroId: reintegro.id,
            motivo: motivo.valor,
          });
          if (!devuelto.ok) return err(devuelto.error);
        }
        const enElLibro = await dependencias.libroDeReintegros.anularReintegro(tx, contexto, {
          reintegroId: reintegro.id,
        });
        if (!enElLibro.ok) return err(enElLibro.error);
        await tx.auditoria.registrar({
          empresaId,
          actorPersonaId: persona,
          accion: "REINTEGRO_DE_PROVEEDOR_ANULADO",
          entidad: "reintegro_de_proveedor",
          entidadId: reintegro.id,
          antes: { estado: "VIGENTE", importe: reintegro.importe },
          despues: { estado: "ANULADO", motivo: motivo.valor },
        });
        return ok({ anulado: true, yaExistia: false });
      },
    );
    // Dos anulaciones a la vez de un mismo reintegro: gana una y la base (único `(empresa, anula_a)`) rechaza a la otra; para quien perdió, el reintegro ya está anulado.
    if (
      !resultado.ok &&
      esErrorDePersistencia(resultado.error) &&
      resultado.error.tipo === "Unicidad" &&
      resultado.error.restriccion !== null &&
      RESTRICCIONES_DEL_ESPEJO_UNICO.includes(resultado.error.restriccion)
    ) {
      return err("REINTEGRO_YA_ANULADO");
    }
    return traducir(resultado);
  };
}
