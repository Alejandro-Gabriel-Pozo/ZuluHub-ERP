import type { ContextoOperativo } from "../../../contexto/contexto";
import { esAlicuotaDeComprobante } from "../../../primitivas/comprobante-fiscal/tipos-de-comprobante";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { claveDeNombre } from "../../../primitivas/texto/nombre-de-producto";
import { nombreDeRubroDeGastoDesdeTexto } from "../../../primitivas/texto/nombre-de-rubro-de-gasto";
import type { Concepto } from "../persistencia/repositorio-de-conceptos";
import { dejarConstancia, exigirAlcanceTotal, FORMA_DE_LA_CLAVE, prepararCaso } from "./comun";
import type { DependenciasDeVentaSinEmision } from "./contrato";
import type { ErrorDeVentaSinEmision } from "./errores";
import { traducirErrores } from "./traducir";

type R<S> = Resultado<S, ErrorDeVentaSinEmision | ErrorDePersistencia>;

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type EntradaDeCrearConcepto = Readonly<{
  /** Lo genera la pantalla por intento: es la clave de idempotencia del alta (el mismo pedido repetido trae la misma clave). */
  clave: string;
  nombre: string;
  /** La alícuota con la que se propone el concepto al cargar (una de las ocho de la primitiva `comprobante-fiscal`). */
  alicuotaPorDefecto: string;
}>;
export type SalidaDeCrearConcepto = Readonly<{ concepto: Concepto; yaExistia: boolean }>;

const mismoContenido = (c: Concepto, nombreClave: string, alicuota: string): boolean =>
  c.nombreClave === nombreClave && c.alicuotaPorDefecto === alicuota;

/**
 * Crear un concepto (CVC-2b; guard `ventas_cargadas.administrar_conceptos`, alcance TODAS: la lista es de toda la empresa, DEC-CVC-005). El nombre se valida con la lista de permitidos
 * (la misma regla que el rubro de gasto: una letra, de una línea, hasta 80) y su clave (NFC y minúsculas) la deriva la aplicación; la alícuota es una de las ocho.
 * Repetición (`CLAVE_DE_IDEMPOTENCIA`): el MISMO pedido otra vez (misma clave, mismo contenido) devuelve el concepto ya creado (`yaExistia`) sin escribir ni auditar; la misma clave con otro
 * contenido es `CLAVE_REUTILIZADA`. Concurrencia: dos pedidos con claves distintas y el mismo nombre (dos pestañas) dejan UN concepto: el alta es `INSERT ... ON CONFLICT DO NOTHING` sobre
 * las únicas de la base, y quien pierde recibe `CONCEPTO_YA_EXISTE`, sin escribir ni auditar. La auditoría entra en la misma transacción.
 */
export function armarCrearConcepto(dependencias: DependenciasDeVentaSinEmision) {
  return async function crearConcepto(
    contexto: ContextoOperativo,
    entrada: EntradaDeCrearConcepto,
  ): Promise<R<SalidaDeCrearConcepto>> {
    const { empresaId } = contexto;
    if (!FORMA_DE_LA_CLAVE.test(entrada.clave)) return err("CLAVE_INVALIDA");
    const nombre = nombreDeRubroDeGastoDesdeTexto(entrada.nombre);
    if (!nombre.ok) return err("CONCEPTO_NOMBRE_INVALIDO");
    if (!esAlicuotaDeComprobante(entrada.alicuotaPorDefecto)) return err("ALICUOTA_INVALIDA");
    const alicuota = entrada.alicuotaPorDefecto;
    const nombreClave = claveDeNombre(nombre.valor);
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeCrearConcepto>> => {
          const previo = await prepararCaso(
            tx,
            contexto,
            dependencias.reglas,
            "ventas_cargadas.administrar_conceptos",
          );
          if (!previo.ok) return previo;
          const alcance = await exigirAlcanceTotal(tx, contexto);
          if (!alcance.ok) return alcance;
          const creado = await tx.conceptosDeVentaCargada.insertar(empresaId, {
            nombre: nombre.valor,
            nombreClave,
            alicuotaPorDefecto: alicuota,
            claveDeIdempotencia: entrada.clave,
            creadoPor: previo.valor.persona,
          });
          if (creado !== undefined) {
            await dejarConstancia(tx, contexto, previo.valor.persona, {
              accion: "CONCEPTO_DE_VENTA_CARGADA_CREADO",
              entidad: "concepto_de_venta_cargada",
              entidadId: creado.id,
              despues: { nombre: creado.nombre, alicuotaPorDefecto: creado.alicuotaPorDefecto },
            });
            return ok({ concepto: creado, yaExistia: false });
          }
          // No escribió: ya había un concepto con esa clave o con ese nombre.
          const mismaClave = await tx.conceptosDeVentaCargada.porClave(empresaId, entrada.clave);
          if (mismaClave !== null) {
            return mismoContenido(mismaClave, nombreClave, alicuota)
              ? ok({ concepto: mismaClave, yaExistia: true })
              : err("CLAVE_REUTILIZADA");
          }
          return err("CONCEPTO_YA_EXISTE");
        },
      ),
      ["CONCEPTO_YA_EXISTE", "CONCEPTO_NOMBRE_INVALIDO", "ALICUOTA_INVALIDA"],
    );
  };
}

export type EntradaDeDesactivarConcepto = Readonly<{ conceptoId: string; versionEsperada: number }>;
export type SalidaDeDesactivarConcepto = Readonly<{ concepto: Concepto; yaEstaba: boolean }>;

/**
 * Desactivar un concepto (guard `ventas_cargadas.administrar_conceptos`, alcance TODAS): no se borra, queda a la vista y deja de poder elegirse en comprobantes nuevos; lo ya cargado no
 * cambia (el renglón copia el nombre y la alícuota). El concepto se toma bloqueado (`FOR UPDATE`): desactivarlo y usarlo en un renglón a la vez se serializan.
 * Repetición (`YA_ESTABA`): desactivar uno que ya está desactivado devuelve lo vigente aunque la versión esperada sea vieja, sin escribir ni auditar; con la versión vieja sobre uno
 * activo, `VERSION_DESACTUALIZADA`.
 */
export function armarDesactivarConcepto(dependencias: DependenciasDeVentaSinEmision) {
  return async function desactivarConcepto(
    contexto: ContextoOperativo,
    entrada: EntradaDeDesactivarConcepto,
  ): Promise<R<SalidaDeDesactivarConcepto>> {
    const { empresaId } = contexto;
    if (!ES_UUID.test(entrada.conceptoId)) return err("IDENTIFICADOR_INVALIDO");
    return dependencias.transacciones.ejecutar(
      { contexto },
      async (tx): Promise<R<SalidaDeDesactivarConcepto>> => {
        const previo = await prepararCaso(
          tx,
          contexto,
          dependencias.reglas,
          "ventas_cargadas.administrar_conceptos",
        );
        if (!previo.ok) return previo;
        const alcance = await exigirAlcanceTotal(tx, contexto);
        if (!alcance.ok) return alcance;
        const actual = await tx.conceptosDeVentaCargada.bloquear(empresaId, entrada.conceptoId);
        if (actual === null) return err("CONCEPTO_NO_ENCONTRADO");
        if (!actual.activo) return ok({ concepto: actual, yaEstaba: true });
        if (actual.version !== entrada.versionEsperada) return err("VERSION_DESACTUALIZADA");
        const desactivado = await tx.conceptosDeVentaCargada.desactivar(
          empresaId,
          actual.id,
          actual.version,
        );
        if (desactivado === null) return err("VERSION_DESACTUALIZADA");
        await dejarConstancia(tx, contexto, previo.valor.persona, {
          accion: "CONCEPTO_DE_VENTA_CARGADA_DESACTIVADO",
          entidad: "concepto_de_venta_cargada",
          entidadId: actual.id,
          antes: { activo: true },
          despues: { activo: false },
        });
        return ok({ concepto: desactivado, yaEstaba: false });
      },
    );
  };
}
