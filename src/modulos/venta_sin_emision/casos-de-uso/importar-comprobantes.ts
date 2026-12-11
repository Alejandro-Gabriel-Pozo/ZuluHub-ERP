import type { ContextoOperativo } from "../../../contexto/contexto";
import {
  FICHA_DE_TIPO_DE_VENTA_CARGADA,
  type TipoDeVentaCargada,
} from "../../../primitivas/comprobante-fiscal/tipos-de-venta-cargada";
import { err, ok } from "../../../primitivas/resultado/resultado";
import type {
  FilaConProblema,
  FilaDeComprobanteImportado,
  MotivoDeFilaConProblema,
} from "../dominio/importacion/fila-importada";
import type { PuntoDeVentaExterno } from "../persistencia/repositorio-de-puntos";
import { dejarConstancia, prepararCaso } from "./comun";
import {
  agruparPorPunto,
  aAlta,
  clasificarLasDelPunto,
  importe,
  type Clasificada,
  type MotivoDeFilaDeImportacion,
} from "./importar-comprobantes-apoyo";
import type { DependenciasDeVentaSinEmision, TxDeVentaSinEmision } from "./contrato";
import { ES_UUID } from "./pedido-de-comprobante";
import type { R } from "./registrar-comprobante";
import { traducirErrores } from "./traducir";
import { laSucursalDeLaPersona } from "../consultas/comprobantes";

/**
 * Importar comprobantes de ARCA (CVC-7b; brief PR-CVC-7 §8; guard `ventas_cargadas.importar`: gerente y administrador). El archivo NUNCA se guarda: la composición lo lee y entrega las filas ya interpretadas y su sha256; acá
 * solo quedan el sha256, las cantidades, quién y cuándo, y los comprobantes. Dos pasos:
 *  - Vista previa: agrupa por punto de venta de la UNA sucursal en la que trabaja la persona (la elegida si es de su alcance, la única abierta si no eligió; nunca «todas»). Cada punto sale «de la sucursal», «de otra sucursal»
 *    (sin contar nada de esa otra sucursal), «no registrado» o «inactivo»; en los de la sucursal se cuenta lo nuevo, lo ya cargado (un comprobante vigente con ese punto, tipo y número) y lo que tiene problemas. Subir el MISMO
 *    archivo (mismo sha256) de la misma empresa devuelve la importación que ya había: no crea otra. Las filas de la vista previa NO se guardan (SUPUESTO, DEC-CVC-052): confirmar vuelve a leer el archivo.
 *  - Confirmar UN lote (las filas de UN punto): vuelve a recibir el archivo, compara su sha256 con el de la importación (distinto: se rechaza sin escribir), revalida contra la base de ese momento y, en UNA transacción, inserta
 *    lo nuevo (pendiente de completar, origen ARCA), deja el lote y la auditoría. «Todo o nada» por lote. La clave primaria del lote es la idempotencia: repetir, o dos personas a la vez, devuelve el resultado ya confirmado
 *    y no escribe de nuevo; lo que ya está cargado por otro camino cuenta como «ya cargado». La auditoría no lleva documentos ni nombres de clientes.
 * SUPUESTO (DEC-CVC-052): la Factura T (195) se rechaza SIEMPRE como «tipo o letra que no corresponde a la condición de la empresa» hasta que exista la propiedad de empresa que dice si emite régimen T (CVC-T);
 * habilitarla es sacar una condición, sin migración.
 */

export type EstadoDelPuntoImportado =
  "DE_LA_SUCURSAL" | "DE_OTRA_SUCURSAL" | "NO_REGISTRADO" | "INACTIVO";

export type GrupoDeLaVistaPrevia = Readonly<{
  puntoDeVenta: number;
  estado: EstadoDelPuntoImportado;
  /** Solo de los puntos de la sucursal: lo que se importaría, lo ya cargado y las filas con su motivo. */
  nuevas: number;
  yaCargadas: number;
  conProblemas: readonly Readonly<{ filaDeOrigen: number; motivo: MotivoDeFilaDeImportacion }>[];
  /** Cuántas filas del archivo trae este punto (también los de otra sucursal, sin más detalle). */
  filasDelArchivo: number;
  /** El lote ya confirmado de este punto en esta importación, si lo hay. */
  confirmado: Readonly<{ nuevas: number; yaCargadas: number }> | null;
}>;

export type EntradaDeLaVistaPrevia = Readonly<{
  sucursalElegida?: string | null | undefined;
  sha256: string;
  filas: readonly FilaDeComprobanteImportado[];
  /** Las filas que el lector no pudo interpretar (con su motivo): cuentan como «con problemas» del archivo. */
  filasConProblemas: readonly FilaConProblema[];
}>;

export type SalidaDeLaVistaPrevia = Readonly<{
  importacionId: string;
  yaExistia: boolean;
  sucursalId: string;
  grupos: readonly GrupoDeLaVistaPrevia[];
  conProblemasDelArchivo: readonly FilaConProblema[];
}>;

export type EntradaDeConfirmarUnLote = Readonly<{
  sucursalElegida?: string | null | undefined;
  importacionId: string;
  sha256: string;
  puntoDeVenta: number;
  filas: readonly FilaDeComprobanteImportado[];
}>;

export type SalidaDeConfirmarUnLote = Readonly<{
  importacionId: string;
  puntoDeVenta: number;
  nuevas: number;
  yaCargadas: number;
  /** `true`: el lote ya estaba confirmado (repetición) y no se escribió nada. */
  yaEstaba: boolean;
}>;

const FORMA_DEL_SHA256 = /^[0-9a-f]{64}$/;

export function armarImportarComprobantes(dependencias: DependenciasDeVentaSinEmision) {
  /** Lo común de los dos pasos: el guard, la sucursal de trabajo (en el alcance, nunca «todas») y los puntos de la empresa por número. */
  async function entrarAImportar(
    tx: TxDeVentaSinEmision,
    contexto: ContextoOperativo,
    sucursalElegida: string | null | undefined,
  ) {
    const previo = await prepararCaso(
      tx,
      contexto,
      dependencias.reglas,
      "ventas_cargadas.importar",
    );
    if (!previo.ok) return previo;
    const alcance = await tx.autorizacion.sucursalesDelActor(contexto);
    const todas = await tx.sucursales.listar(contexto.empresaId);
    const abiertas = todas
      .filter((s) => s.activa && (alcance === "TODAS" || alcance.includes(s.id)))
      .map((s) => ({ id: s.id, nombre: s.nombre, activa: s.activa }));
    const sucursal = laSucursalDeLaPersona(abiertas, sucursalElegida);
    if (!sucursal.ok) return sucursal;
    const puntos = new Map<number, PuntoDeVentaExterno>();
    for (const p of await tx.puntosExternos.listar(contexto.empresaId, true)) {
      puntos.set(p.numero, p);
    }
    return ok({ persona: previo.valor.persona, sucursal: sucursal.valor, puntos });
  }

  async function previsualizarImportacion(
    contexto: ContextoOperativo,
    entrada: EntradaDeLaVistaPrevia,
  ): Promise<R<SalidaDeLaVistaPrevia>> {
    if (!FORMA_DEL_SHA256.test(entrada.sha256)) return err("ARCHIVO_INVALIDO");
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeLaVistaPrevia>> => {
          const base = await entrarAImportar(tx, contexto, entrada.sucursalElegida);
          if (!base.ok) return base;
          const { persona, sucursal, puntos } = base.valor;
          const grupos: GrupoDeLaVistaPrevia[] = [];
          let nuevas = 0;
          let yaCargadas = 0;
          let conProblemas = entrada.filasConProblemas.length;
          const pendientes: { punto: PuntoDeVentaExterno; clasificadas: readonly Clasificada[] }[] =
            [];
          for (const [numeroDePunto, filas] of agruparPorPunto(entrada.filas)) {
            const punto = puntos.get(numeroDePunto);
            const comun = { puntoDeVenta: numeroDePunto, filasDelArchivo: filas.length };
            if (
              punto === undefined ||
              punto.sucursalId !== sucursal.id ||
              punto.estado !== "ACTIVO"
            ) {
              const estado: EstadoDelPuntoImportado =
                punto === undefined
                  ? "NO_REGISTRADO"
                  : punto.sucursalId !== sucursal.id
                    ? "DE_OTRA_SUCURSAL"
                    : "INACTIVO";
              grupos.push({
                ...comun,
                estado,
                nuevas: 0,
                yaCargadas: 0,
                conProblemas: [],
                confirmado: null,
              });
              conProblemas += filas.length;
              continue;
            }
            const clasificadas = await clasificarLasDelPunto(tx, contexto, punto, filas);
            pendientes.push({ punto, clasificadas });
            const problemas = clasificadas.flatMap((c) =>
              c.estado === "CON_PROBLEMAS"
                ? [{ filaDeOrigen: c.fila.filaDeOrigen, motivo: c.motivo }]
                : [],
            );
            const n = clasificadas.filter((c) => c.estado === "NUEVA").length;
            const y = clasificadas.filter((c) => c.estado === "YA_CARGADA").length;
            nuevas += n;
            yaCargadas += y;
            conProblemas += problemas.length;
            grupos.push({
              ...comun,
              estado: "DE_LA_SUCURSAL",
              nuevas: n,
              yaCargadas: y,
              conProblemas: problemas,
              confirmado: null,
            });
          }
          const importacion = await tx.importaciones.tomarOCrear(contexto.empresaId, {
            sha256: entrada.sha256,
            cantidadNuevas: nuevas,
            cantidadYaCargadas: yaCargadas,
            cantidadConProblemas: conProblemas,
            subidaPor: persona,
          });
          const lotes = await tx.importaciones.lotes(
            contexto.empresaId,
            importacion.importacion.id,
          );
          const conLotes = grupos.map((g) => {
            const punto = puntos.get(g.puntoDeVenta);
            const lote = lotes.find((l) => punto !== undefined && l.puntoId === punto.id);
            return lote === undefined
              ? g
              : {
                  ...g,
                  confirmado: { nuevas: lote.cantidadNuevas, yaCargadas: lote.cantidadYaCargadas },
                };
          });
          if (!importacion.yaExistia) {
            await dejarConstancia(tx, contexto, persona, {
              accion: "IMPORTACION_DE_COMPROBANTES_SUBIDA",
              entidad: "importacion_de_comprobantes",
              entidadId: importacion.importacion.id,
              despues: { nuevas, yaCargadas, conProblemas, sha256: entrada.sha256 },
            });
          }
          return ok({
            importacionId: importacion.importacion.id,
            yaExistia: importacion.yaExistia,
            sucursalId: sucursal.id,
            grupos: conLotes,
            conProblemasDelArchivo: entrada.filasConProblemas,
          });
        },
      ),
      ["ARCHIVO_INVALIDO"],
    );
  }

  async function confirmarUnLoteDeImportacion(
    contexto: ContextoOperativo,
    entrada: EntradaDeConfirmarUnLote,
  ): Promise<R<SalidaDeConfirmarUnLote>> {
    if (!ES_UUID.test(entrada.importacionId)) return err("IDENTIFICADOR_INVALIDO");
    if (!FORMA_DEL_SHA256.test(entrada.sha256)) return err("ARCHIVO_INVALIDO");
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeConfirmarUnLote>> => {
          const base = await entrarAImportar(tx, contexto, entrada.sucursalElegida);
          if (!base.ok) return base;
          const { persona, sucursal, puntos } = base.valor;
          const importacion = await tx.importaciones.porId(
            contexto.empresaId,
            entrada.importacionId,
          );
          if (importacion === null) return err("IMPORTACION_NO_ENCONTRADA");
          // El archivo que llega es el que se vio en la vista previa o no se escribe nada.
          if (importacion.sha256 !== entrada.sha256) return err("ARCHIVO_DISTINTO");
          const punto = puntos.get(entrada.puntoDeVenta);
          if (punto === undefined) return err("PUNTO_NO_ENCONTRADO");
          if (punto.sucursalId !== sucursal.id) return err("SUCURSAL_FUERA_DE_ALCANCE");
          if (punto.estado !== "ACTIVO") return err("PUNTO_INACTIVO");
          const delPunto = entrada.filas.filter((f) => f.puntoDeVenta === entrada.puntoDeVenta);
          if (delPunto.length !== entrada.filas.length) return err("ARCHIVO_INVALIDO");
          const ya = await tx.importaciones.loteDelPunto(
            contexto.empresaId,
            importacion.id,
            punto.id,
          );
          if (ya !== null) {
            return ok({
              importacionId: importacion.id,
              puntoDeVenta: punto.numero,
              nuevas: ya.cantidadNuevas,
              yaCargadas: ya.cantidadYaCargadas,
              yaEstaba: true,
            });
          }
          const clasificadas = await clasificarLasDelPunto(tx, contexto, punto, delPunto);
          let nuevas = 0;
          let yaCargadas = clasificadas.filter((c) => c.estado === "YA_CARGADA").length;
          for (const c of clasificadas) {
            if (c.estado !== "NUEVA") continue;
            const alta = aAlta(c.fila, punto, importacion.id, persona);
            const creado = await tx.importaciones.insertarImportado(contexto.empresaId, alta);
            // No escribió: otro camino cargó ese número entre la lectura y el alta (gana la única vigente): cuenta como ya cargado.
            if (creado === undefined) {
              yaCargadas += 1;
              continue;
            }
            nuevas += 1;
            await tx.importaciones.insertarImportes(
              contexto.empresaId,
              creado.id,
              c.fila.importesPorAlicuota.map((i) => ({
                alicuota: i.alicuota,
                neto: importe(i.netoEnCentavos),
                iva: importe(i.ivaDeArcaEnCentavos),
                ivaCalculado: importe(i.ivaCalculadoEnCentavos),
              })),
            );
            await dejarConstancia(tx, contexto, persona, {
              accion: "COMPROBANTE_DE_VENTA_IMPORTADO",
              entidad: "comprobante_de_venta_cargado",
              entidadId: creado.id,
              despues: {
                importacionId: importacion.id,
                tipo: c.fila.tipo,
                numero: c.fila.numero,
                puntoId: punto.id,
                total: alta.total,
                diferenciaConArca: alta.diferenciaConArca,
              },
            });
          }
          const lote = await tx.importaciones.insertarLote(contexto.empresaId, {
            importacionId: importacion.id,
            puntoId: punto.id,
            sucursalId: punto.sucursalId,
            cantidadNuevas: nuevas,
            cantidadYaCargadas: yaCargadas,
            confirmadoPor: persona,
          });
          if (lote === undefined) {
            // Otra confirmación del mismo lote ganó mientras esta corría: lo hecho es lo de ella.
            const ganado = await tx.importaciones.loteDelPunto(
              contexto.empresaId,
              importacion.id,
              punto.id,
            );
            if (ganado === null) return err("IMPORTACION_NO_ENCONTRADA");
            return ok({
              importacionId: importacion.id,
              puntoDeVenta: punto.numero,
              nuevas: ganado.cantidadNuevas,
              yaCargadas: ganado.cantidadYaCargadas,
              yaEstaba: true,
            });
          }
          await dejarConstancia(tx, contexto, persona, {
            accion: "IMPORTACION_DE_COMPROBANTES_CONFIRMADA",
            entidad: "importacion_de_comprobantes",
            entidadId: importacion.id,
            despues: { puntoDeVenta: punto.numero, nuevas, yaCargadas, sha256: importacion.sha256 },
          });
          return ok({
            importacionId: importacion.id,
            puntoDeVenta: punto.numero,
            nuevas,
            yaCargadas,
            yaEstaba: false,
          });
        },
      ),
      ["ARCHIVO_INVALIDO"],
    );
  }

  return { previsualizarImportacion, confirmarUnLoteDeImportacion };
}
