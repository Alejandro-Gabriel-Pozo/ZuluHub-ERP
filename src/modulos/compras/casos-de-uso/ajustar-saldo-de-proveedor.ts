import type { ContextoOperativo } from "../../../contexto/contexto";
import { sucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { crearDirectorioDePartes } from "../../clientes/publico";
import { leerAjusteDeSaldo, type DireccionDelAjuste } from "../dominio/ajuste-de-saldo";
import { textoDeImporte } from "../dominio/decimal";
import { esUuid } from "../dominio/identificadores";
import { motivoDeAnulacionDesdeTexto } from "../dominio/registrar-compra";
import { autorizar, exigirAlcanceDeTodas, traducir } from "./comun";
import type { DependenciasDeCompras } from "./contrato";
import type { ErrorDeCompras } from "./errores";
import { esErrorDePersistencia } from "../../../puertos/transacciones";

type R<S> = Resultado<S, ErrorDeCompras>;

/** La restricción única `(empresa, anula_a)` del libro: un asiento se anula una sola vez. */
const RESTRICCION_DEL_ESPEJO_UNICO = "asiento_de_saldo_anula_uk";

const directorio = crearDirectorioDePartes();

export type EntradaDeAjustarSaldoDeProveedor = Readonly<{
  /** Un UUID que genera la pantalla al abrir: es la idempotencia del ajuste (el doble clic deja UN solo asiento). */
  clave: string;
  proveedorId: string;
  moneda?: string;
  direccion: DireccionDelAjuste;
  /** Texto decimal en pesos, mayor que cero; el sentido lo da `direccion`. */
  importe: string;
  /** Obligatorio: queda en el asiento, con quién y cuándo. */
  motivo: string;
  /** El reparto a mano por sucursal (la regla del gasto: porcentaje, suma 100); sin él, «sin sucursal». */
  reparto?: readonly Readonly<{ sucursalId: string | null; porcentaje: string }>[];
}>;
export type SalidaDeAjustarSaldoDeProveedor = Readonly<{ ajusteId: string; yaExistia: boolean }>;

/**
 * Ajustar a mano el saldo de un proveedor (Compras CP-5; decisión del dueño del 04/12/2026): un asiento `AJUSTE_DE_SALDO` del libro, «Debemos más» (+) o «Debemos menos» (−), con motivo SIEMPRE obligatorio, sin caja y sin imputar
 * a ninguna factura. Guard `cuenta_de_proveedor.ajustar` (gerente y administrador) y alcance sobre TODAS las sucursales (la deuda es de la empresa). Repetición (`CLAVE_DE_IDEMPOTENCIA`): misma clave y mismo pedido devuelve el
 * ajuste con `yaExistia` sin escribir ni auditar, aunque el proveedor se haya dado de baja después; misma clave y otro pedido, `CLAVE_REUTILIZADA`. Dos ajustes a la vez sobre el mismo proveedor entran los dos y suman. Todo o
 * nada: un fallo del libro deshace también la auditoría. El libro toma la parte del proveedor al final y no hay comprobantes que bloquear antes: no cruza el orden de bloqueo de un pago. Moneda distinta de pesos, `MONEDA_NO_SOPORTADA`.
 */
export function armarAjustarSaldoDeProveedor(dependencias: DependenciasDeCompras) {
  return async function ajustarSaldoDeProveedor(
    contexto: ContextoOperativo,
    entrada: EntradaDeAjustarSaldoDeProveedor,
  ): Promise<R<SalidaDeAjustarSaldoDeProveedor>> {
    const { empresaId } = contexto;
    if (contexto.personaId === null) return err("SIN_PERMISO");
    const persona = contexto.personaId;
    if (!esUuid(entrada.clave) || !esUuid(entrada.proveedorId)) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    if (entrada.moneda !== undefined && entrada.moneda !== "ARS") return err("MONEDA_NO_SOPORTADA");
    const pedido = leerAjusteDeSaldo(entrada);
    if (!pedido.ok) return pedido;
    const ajuste = pedido.valor;
    // La clave y el proveedor se usan en minúscula: es la forma canónica que exige el libro.
    const clave = entrada.clave.toLowerCase();
    const proveedorId = entrada.proveedorId.toLowerCase();
    const porcentajes = ajuste.porcentajes;
    const importe = textoDeImporte(ajuste.importe);
    return traducir(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeAjustarSaldoDeProveedor>> => {
          const permiso = await autorizar(tx, contexto, dependencias.reglas, [
            "cuenta_de_proveedor.ajustar",
          ]);
          if (!permiso.ok) return permiso;
          const alcance = await exigirAlcanceDeTodas(tx, contexto);
          if (!alcance.ok) return alcance;
          const pedidoAlLibro = {
            clave,
            proveedorId,
            direccion: ajuste.direccion,
            importe,
            motivo: ajuste.motivo,
            porcentajes,
            hechoEn: contexto.ahora,
          };
          // La repetición va ANTES de mirar el estado de hoy (proveedor dado de baja): el mismo pedido devuelve lo hecho.
          const repetido = await dependencias.libroDeProveedores.registrarAjusteDeSaldo(
            tx,
            contexto,
            { ...pedidoAlLibro, soloRepeticion: true },
          );
          if (!repetido.ok) return err(repetido.error);
          if (repetido.valor.yaExistia && repetido.valor.asientoId !== null) {
            return ok({ ajusteId: repetido.valor.asientoId, yaExistia: true });
          }
          const proveedor = await directorio.parteParaOperacion(
            tx,
            empresaId,
            proveedorId,
            "PROVEEDOR",
          );
          if (!proveedor.ok) return err("PROVEEDOR_NO_ENCONTRADO");
          // Las sucursales del reparto son de la empresa y están activas.
          for (const fila of porcentajes ?? []) {
            if (fila.sucursalId === null) continue;
            const sucursal = await tx.sucursales.obtener(empresaId, sucursalId(fila.sucursalId));
            if (sucursal === null) return err("SUCURSAL_NO_ENCONTRADA");
            if (!sucursal.activa) return err("SUCURSAL_INACTIVA");
          }
          const enElLibro = await dependencias.libroDeProveedores.registrarAjusteDeSaldo(
            tx,
            contexto,
            pedidoAlLibro,
          );
          if (!enElLibro.ok) return err(enElLibro.error);
          const ajusteId = enElLibro.valor.asientoId;
          if (ajusteId === null) throw new Error("el libro no devolvió el asiento del ajuste");
          // Otro pedido igual ganó la carrera dentro del libro: es la repetición, no se audita dos veces.
          if (enElLibro.valor.yaExistia) return ok({ ajusteId, yaExistia: true });
          await tx.auditoria.registrar({
            empresaId,
            actorPersonaId: persona,
            accion: "AJUSTE_DE_SALDO_REGISTRADO",
            entidad: "ajuste_de_saldo_de_proveedor",
            entidadId: ajusteId,
            despues: {
              proveedorId: proveedor.valor.id,
              direccion: ajuste.direccion,
              importe,
              motivo: ajuste.motivo,
              sucursales: (porcentajes ?? []).length,
            },
          });
          return ok({ ajusteId, yaExistia: false });
        },
      ),
    );
  };
}

export type EntradaDeAnularAjusteDeSaldo = Readonly<{
  /** Un UUID que genera la pantalla al abrir: es la idempotencia de la anulación. */
  clave: string;
  /** El asiento del ajuste (el que devolvió `ajustarSaldoDeProveedor` y muestra el estado de cuenta). */
  ajusteId: string;
  /** Obligatorio. */
  motivo: string;
}>;
export type SalidaDeAnularAjusteDeSaldo = Readonly<{ anulado: true; yaExistia: boolean }>;

/**
 * Anular un ajuste manual del saldo (Compras CP-5): el asiento espejo del libro (nada se borra ni se edita; el ajuste original sigue en el estado de cuenta con quién, cuándo y por qué), con motivo SIEMPRE obligatorio. Guard
 * `cuenta_de_proveedor.ajustar` (SUPUESTO, DEC-COM-078: sin permiso nuevo para anular) y alcance sobre TODAS. Un ajuste se anula UNA sola vez (lo impone la base: único `(empresa, anula_a)`): otra clave sobre un ajuste ya anulado es
 * `AJUSTE_YA_ANULADO`; el mismo pedido (misma clave y mismo motivo) devuelve lo hecho (`yaExistia`) y la misma clave con otro contenido es `CLAVE_REUTILIZADA`. Un asiento que no es un ajuste de la empresa es `AJUSTE_NO_ENCONTRADO`.
 * Corregir un ajuste mal hecho es anularlo y cargar otro.
 */
export function armarAnularAjusteDeSaldo(dependencias: DependenciasDeCompras) {
  return async function anularAjusteDeSaldo(
    contexto: ContextoOperativo,
    entrada: EntradaDeAnularAjusteDeSaldo,
  ): Promise<R<SalidaDeAnularAjusteDeSaldo>> {
    const { empresaId } = contexto;
    if (contexto.personaId === null) return err("SIN_PERMISO");
    const persona = contexto.personaId;
    const motivo = motivoDeAnulacionDesdeTexto(entrada.motivo);
    if (!motivo.ok) return motivo;
    if (!esUuid(entrada.clave)) return err("IDENTIFICADOR_INVALIDO");
    if (!esUuid(entrada.ajusteId)) return err("AJUSTE_NO_ENCONTRADO");
    const clave = entrada.clave.toLowerCase();
    const ajusteId = entrada.ajusteId.toLowerCase();
    const resultado = await dependencias.transacciones.ejecutar(
      { contexto },
      async (tx): Promise<R<SalidaDeAnularAjusteDeSaldo>> => {
        const permiso = await autorizar(tx, contexto, dependencias.reglas, [
          "cuenta_de_proveedor.ajustar",
        ]);
        if (!permiso.ok) return permiso;
        const alcance = await exigirAlcanceDeTodas(tx, contexto);
        if (!alcance.ok) return alcance;
        const enElLibro = await dependencias.libroDeProveedores.anularAjusteDeSaldo(tx, contexto, {
          clave,
          ajusteId,
          motivo: motivo.valor,
        });
        if (!enElLibro.ok) return err(enElLibro.error);
        if (enElLibro.valor.yaExistia) return ok({ anulado: true, yaExistia: true });
        await tx.auditoria.registrar({
          empresaId,
          actorPersonaId: persona,
          accion: "AJUSTE_DE_SALDO_ANULADO",
          entidad: "ajuste_de_saldo_de_proveedor",
          entidadId: ajusteId,
          antes: { estado: "VIGENTE" },
          despues: {
            estado: "ANULADO",
            proveedorId: enElLibro.valor.proveedorId,
            motivo: motivo.valor,
            espejoId: enElLibro.valor.asientoId,
          },
        });
        return ok({ anulado: true, yaExistia: false });
      },
    );
    // Dos anulaciones a la vez de un mismo ajuste: gana una y la base (único `(empresa, anula_a)`) rechaza a la otra; para quien perdió, el ajuste ya está anulado.
    if (
      !resultado.ok &&
      esErrorDePersistencia(resultado.error) &&
      resultado.error.tipo === "Unicidad" &&
      resultado.error.restriccion === RESTRICCION_DEL_ESPEJO_UNICO
    ) {
      return err("AJUSTE_YA_ANULADO");
    }
    return traducir(resultado);
  };
}
