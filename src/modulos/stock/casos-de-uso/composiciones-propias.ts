import type { ContextoOperativo } from "../../../contexto/contexto";
import { sucursalId as aSucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { esUuid } from "../persistencia/filas";
import { autorizar, exigirAlcanceDeSucursal, traducir } from "./comun";
import {
  guardarVersion,
  type EntradaDeGuardarComposicion,
  type SalidaDeGuardarComposicion,
} from "./composiciones";
import { leerVersionEsperada, resumenDeLaVersion } from "./composiciones-comun";
import type { DependenciasDeStock } from "./contrato";
import type { ErrorDeStock } from "./errores";

type R<S> = Resultado<S, ErrorDeStock>;

/** Receta propia de una sucursal (0116): lo mismo que la central, más la sucursal y la versión de la central que vio la persona; `versionEsperada` es la última PROPIA de esa sucursal (0 si nunca tuvo). */
export type EntradaDeGuardarComposicionPropia = EntradaDeGuardarComposicion &
  Readonly<{
    sucursalId: string;
    /** El número de la versión de la central que la persona vio al editar (el aviso «la central cambió» se calcula con él). */
    origenNumero: number;
  }>;
export type EntradaDeVolverALaCentral = Readonly<{
  productoId: string;
  sucursalId: string;
  /** El número de la última versión propia que vio la persona. */
  versionEsperada: number;
}>;
export type SalidaDeVolverALaCentral = Readonly<{ version: number; yaEstaba: boolean }>;

/**
 * Guardar la receta PROPIA de una sucursal (receta propia por sucursal, CYN 74): el conjunto final de componentes como versión nueva de esa sucursal (solo inserción), nacida de la versión de la
 * central que la persona vio (`origenNumero`). Guard `composiciones.editar` con alcance sobre ESA sucursal (el gerente de una sucursal edita la suya, no la de otra ni la central: confirmado por el
 * dueño el 27/11/2026); la sucursal tiene que existir en la empresa. Mismas reglas que `guardarComposicion` (validación, ciclos por sucursal, repetición con `yaExistia`, `versionEsperada`
 * contra la última propia, auditoría en la misma transacción). Nunca escribe ni cambia la central.
 */
export function armarGuardarComposicionPropia(dependencias: DependenciasDeStock) {
  return async function guardarComposicionPropia(
    contexto: ContextoOperativo,
    entrada: EntradaDeGuardarComposicionPropia,
  ): Promise<R<SalidaDeGuardarComposicion>> {
    const resultado = await dependencias.transacciones.ejecutar(
      { contexto },
      async (tx): Promise<R<SalidaDeGuardarComposicion>> => {
        if (typeof entrada.sucursalId !== "string" || !esUuid(entrada.sucursalId))
          return err("SUCURSAL_NO_ENCONTRADA");
        if (!Number.isSafeInteger(entrada.origenNumero) || entrada.origenNumero < 1)
          return err("IDENTIFICADOR_INVALIDO");
        return guardarVersion(tx, dependencias, contexto, entrada, {
          sucursalId: entrada.sucursalId.toLowerCase(),
          origenNumero: entrada.origenNumero,
        });
      },
    );
    return traducir(resultado);
  };
}

/**
 * Volver a la central: la sucursal deja de usar su receta propia y vuelve a la de la central. Inserta una versión propia VACÍA (las versiones son de solo inserción: el historial queda y no
 * se borra nada). Guard `composiciones.editar` con alcance sobre esa sucursal. Repetición (`yaEstaba`): sin propia, o con la última ya vacía, devuelve esa versión sin escribir ni auditar,
 * aunque la versión esperada sea vieja. Si no, compara `versionEsperada` (`COMPOSICION_DESACTUALIZADA`).
 */
export function armarVolverALaCentral(dependencias: DependenciasDeStock) {
  return async function volverALaCentral(
    contexto: ContextoOperativo,
    entrada: EntradaDeVolverALaCentral,
  ): Promise<R<SalidaDeVolverALaCentral>> {
    const { empresaId } = contexto;
    const resultado = await dependencias.transacciones.ejecutar(
      { contexto },
      async (tx): Promise<R<SalidaDeVolverALaCentral>> => {
        const permiso = await autorizar(tx, contexto, dependencias.reglas, [
          "composiciones.editar",
        ]);
        if (!permiso.ok) return permiso;
        if (typeof entrada.sucursalId !== "string" || !esUuid(entrada.sucursalId))
          return err("SUCURSAL_NO_ENCONTRADA");
        const sucursal = aSucursalId(entrada.sucursalId.toLowerCase());
        const alcance = await exigirAlcanceDeSucursal(tx, contexto, sucursal);
        if (!alcance.ok) return alcance;
        if ((await tx.sucursales.obtener(empresaId, sucursal)) === null)
          return err("SUCURSAL_NO_ENCONTRADA");
        const persona = contexto.personaId;
        if (persona === null) return err("SIN_PERMISO");
        const versionEsperada = leerVersionEsperada(entrada.versionEsperada);
        if (!versionEsperada.ok) return versionEsperada;
        if (typeof entrada.productoId !== "string" || !esUuid(entrada.productoId)) {
          return err("PRODUCTO_NO_ENCONTRADO");
        }
        const producto = await tx.productosParaStock.bloquearCompartido(
          empresaId,
          entrada.productoId,
        );
        if (producto === null) return err("PRODUCTO_NO_ENCONTRADO");
        const propia = await tx.composicionesDeStock.ultimaPropia(empresaId, producto.id, sucursal);
        // Sin propia ya rige la central: nada que escribir.
        if (propia === null) return ok({ version: 0, yaEstaba: true });
        if (propia.componentes.length === 0) return ok({ version: propia.numero, yaEstaba: true });
        if (propia.numero !== versionEsperada.valor) return err("COMPOSICION_DESACTUALIZADA");
        const central = await tx.composicionesDeStock.ultimaVersion(empresaId, producto.id);
        if (central === null) return err("SIN_COMPOSICION");

        const vuelta = await tx.composicionesDeStock.insertarVersion(empresaId, {
          productoId: producto.id,
          sucursalId: sucursal,
          origenNumero: central.numero,
          numero: propia.numero + 1,
          rinde: propia.rinde,
          pasos: null,
          creadaPor: persona,
          creadaEn: contexto.ahora,
          componentes: [],
        });
        await tx.auditoria.registrar({
          empresaId,
          actorPersonaId: contexto.personaId,
          accion: "COMPOSICION_VUELTA_A_LA_CENTRAL",
          entidad: "composicion",
          entidadId: vuelta.id,
          antes: { productoId: producto.id, sucursalId: sucursal, ...resumenDeLaVersion(propia) },
          despues: {
            productoId: producto.id,
            sucursalId: sucursal,
            origenNumero: central.numero,
            ...resumenDeLaVersion(vuelta),
          },
        });
        return ok({ version: vuelta.numero, yaEstaba: false });
      },
    );
    return traducir(resultado);
  };
}
