import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok } from "../../../primitivas/resultado/resultado";
import type { Concepto, Tarifa } from "../persistencia/repositorio-de-tarifas";
import { COBRO_DE_LA_CLAVE, type CobroDeConcepto } from "../dominio/cotizar";
import { esCobroDeConcepto, esRolDeConcepto } from "../dominio/tarifas";
import {
  cerrarCargaDelGrupo,
  dejarConstancia,
  esId,
  esVersion,
  prepararCaso,
  grupoBloqueado,
  type R,
} from "./comun";
import type { DependenciasDeTarifas, TxDeTarifas } from "./contrato";
import { traducirErrores } from "./traducir";

export type EntradaDeAgregarConcepto = Readonly<{
  /** Lo genera la pantalla por intento: el id del concepto y su clave de idempotencia. */
  id: string;
  tarifaId: string;
  versionEsperada: number;
  productoId: string;
  rol: string;
  cobro: string;
  incluido: boolean;
}>;

export type SalidaDeConcepto = Readonly<{ tarifa: Tarifa; concepto: Concepto }>;

/**
 * Agregar un concepto a una tarifa (guard `tarifas.editar`): un producto vendible, BASE o ADICIONAL, con su forma de cobro; incluido solo un ADICIONAL. Arranca SIN precios: quitar y volver a
 * agregar no recupera los anteriores (DEC-RES-067). Repetición (`CLAVE_DE_IDEMPOTENCIA`): el mismo pedido no escribe; el mismo id con otro contenido es `CLAVE_REUTILIZADA`. Concurrencia: la
 * tarifa tomada y su versión; el mismo producto dos veces del mismo lado lo frena el índice único (`CONCEPTO_YA_ESTA`).
 */
export function armarAgregarConcepto(dependencias: DependenciasDeTarifas) {
  return async function agregarConcepto(
    contexto: ContextoOperativo,
    entrada: EntradaDeAgregarConcepto,
  ): Promise<R<SalidaDeConcepto & Readonly<{ yaExistia: boolean }>>> {
    if (![entrada.id, entrada.tarifaId, entrada.productoId].every(esId)) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    if (!esVersion(entrada.versionEsperada)) return err("VERSION_DESACTUALIZADA");
    const { rol, cobro, incluido } = entrada;
    if (!esRolDeConcepto(rol) || !esCobroDeConcepto(cobro) || typeof incluido !== "boolean") {
      return err("CONCEPTO_INVALIDO");
    }
    if (incluido && rol === "BASE") return err("CONCEPTO_INVALIDO");
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeConcepto & Readonly<{ yaExistia: boolean }>>> => {
          const previo = await prepararCaso(tx, contexto, dependencias.reglas, "tarifas.editar");
          if (!previo.ok) return previo;
          const grupo = await grupoBloqueado(tx, contexto, entrada.tarifaId);
          if (!grupo.ok) return grupo;
          const { tarifa, miembros } = grupo.valor;
          const existente = await tx.tarifas.conceptoPorId(contexto.empresaId, entrada.id);
          if (existente !== null) {
            const mismo =
              existente.tarifaId === tarifa.id &&
              existente.productoId === entrada.productoId &&
              existente.rol === rol &&
              existente.cobro === cobro &&
              existente.incluido === incluido;
            return mismo
              ? ok({ tarifa, concepto: existente, yaExistia: true })
              : err("CLAVE_REUTILIZADA");
          }
          const cerrada = await cerrarCargaDelGrupo(
            tx,
            contexto,
            grupo.valor,
            entrada.versionEsperada,
          );
          if (!cerrada.ok) return cerrada;
          const concepto = await tx.tarifas.insertarConcepto(contexto.empresaId, {
            id: entrada.id,
            sucursalId: tarifa.sucursalId,
            tarifaId: tarifa.id,
            productoId: entrada.productoId,
            rol,
            cobro,
            incluido,
            cargadoEn: contexto.ahora,
            cargadoPor: previo.valor.persona,
          });
          if (concepto === undefined) return err("CLAVE_REUTILIZADA");
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "CONCEPTO_DE_TARIFA_AGREGADO",
            entidad: "concepto_de_tarifa",
            entidadId: concepto.id,
            despues: {
              tarifaId: tarifa.id,
              productoId: concepto.productoId,
              rol,
              cobro,
              incluido,
            },
          });
          for (const otra of miembros) {
            if (otra.id === tarifa.id) continue;
            const [suyo] = await tx.tarifas.copiarConceptos(contexto.empresaId, [
              {
                sucursalId: otra.sucursalId,
                tarifaId: otra.id,
                productoId: entrada.productoId,
                rol,
                cobro,
                incluido,
                cargadoEn: contexto.ahora,
                cargadoPor: previo.valor.persona,
              },
            ]);
            await dejarConstancia(tx, contexto, previo.valor.persona, {
              accion: "CONCEPTO_DE_TARIFA_AGREGADO",
              entidad: "concepto_de_tarifa",
              entidadId: suyo!,
              despues: {
                tarifaId: otra.id,
                productoId: entrada.productoId,
                rol,
                cobro,
                incluido,
              },
            });
          }
          return ok({ tarifa: cerrada.valor, concepto, yaExistia: false });
        },
      ),
      ["CONCEPTO_YA_ESTA", "PRODUCTO_NO_VENDIBLE"],
    );
  };
}

export type EntradaDeQuitarConcepto = Readonly<{
  tarifaId: string;
  conceptoId: string;
  versionEsperada: number;
}>;

const esDeMenor = (cobro: CobroDeConcepto) => cobro === "POR_MENOR";

/**
 * Lo que rige del concepto que se quita se retira con él (filas sin importe: la historia queda): los precios del producto en su lado (habitación o menores) y sus reglas. Una regla sin ocupación
 * vale para los dos lados: se retira solo si el producto no queda de ninguno.
 */
async function retirarLoCargado(
  tx: TxDeTarifas,
  contexto: ContextoOperativo,
  tarifa: Tarifa,
  quitado: Concepto,
  persona: string,
): Promise<Readonly<{ valores: number; reglas: number }>> {
  const { empresaId } = contexto;
  const lado = esDeMenor(quitado.cobro);
  const quedaElOtroLado = (await tx.tarifas.conceptosVigentes(empresaId, tarifa.id)).some(
    (c) => c.id !== quitado.id && c.productoId === quitado.productoId,
  );
  const valores = (await tx.tarifas.valoresVigentes(empresaId, tarifa.id)).filter(
    (v) =>
      v.productoId === quitado.productoId &&
      v.importe !== null &&
      esDeMenor(COBRO_DE_LA_CLAVE[v.clave]) === lado,
  );
  const reglas = (await tx.tarifas.reglasVigentes(empresaId, tarifa.id)).filter(
    (r) =>
      r.productoId === quitado.productoId &&
      r.tipo !== null &&
      (r.clave === null ? !quedaElOtroLado : esDeMenor(COBRO_DE_LA_CLAVE[r.clave]) === lado),
  );
  await tx.tarifas.retirarValores(
    empresaId,
    valores.map((v) => ({
      tarifaId: v.tarifaId,
      periodoId: v.periodoId,
      categoriaId: v.categoriaId,
      productoId: v.productoId,
      clave: v.clave,
      adultos: v.adultos,
      armadoId: v.armadoId,
      sucursalId: tarifa.sucursalId,
      cargadoPor: persona,
    })),
  );
  await tx.tarifas.retirarReglas(
    empresaId,
    reglas.map((r) => ({
      tarifaId: r.tarifaId,
      periodoId: r.periodoId,
      cuando: r.cuando,
      diaDeSemana: r.diaDeSemana,
      productoId: r.productoId,
      categoriaId: r.categoriaId,
      clave: r.clave,
      adultos: r.adultos,
      armadoId: r.armadoId,
      sucursalId: tarifa.sucursalId,
      cargadaPor: persona,
    })),
  );
  return { valores: valores.length, reglas: reglas.length };
}

/**
 * Quitar un concepto (guard `tarifas.editar`), con sus precios y reglas, todo o nada. El último BASE de la habitación no se puede quitar (`ULTIMO_CONCEPTO_BASE`; la base lo vuelve a exigir al
 * confirmar). Repetición (`YA_ESTABA`): quitar lo ya quitado no escribe ni audita. Concurrencia: la tarifa tomada y su versión.
 */
export function armarQuitarConcepto(dependencias: DependenciasDeTarifas) {
  return async function quitarConcepto(
    contexto: ContextoOperativo,
    entrada: EntradaDeQuitarConcepto,
  ): Promise<R<SalidaDeConcepto & Readonly<{ yaEstaba: boolean }>>> {
    if (!esId(entrada.tarifaId) || !esId(entrada.conceptoId)) return err("IDENTIFICADOR_INVALIDO");
    if (!esVersion(entrada.versionEsperada)) return err("VERSION_DESACTUALIZADA");
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeConcepto & Readonly<{ yaEstaba: boolean }>>> => {
          const previo = await prepararCaso(tx, contexto, dependencias.reglas, "tarifas.editar");
          if (!previo.ok) return previo;
          const grupo = await grupoBloqueado(tx, contexto, entrada.tarifaId);
          if (!grupo.ok) return grupo;
          const { tarifa, miembros } = grupo.valor;
          const concepto = await tx.tarifas.conceptoPorId(contexto.empresaId, entrada.conceptoId);
          if (concepto === null || concepto.tarifaId !== tarifa.id) {
            return err("CONCEPTO_NO_ENCONTRADO");
          }
          if (!concepto.vigente) return ok({ tarifa, concepto, yaEstaba: true });
          const quedan = (await tx.tarifas.conceptosVigentes(contexto.empresaId, tarifa.id)).filter(
            (c) => c.id !== concepto.id,
          );
          if (!quedan.some((c) => c.rol === "BASE" && !esDeMenor(c.cobro))) {
            return err("ULTIMO_CONCEPTO_BASE");
          }
          const cerrada = await cerrarCargaDelGrupo(
            tx,
            contexto,
            grupo.valor,
            entrada.versionEsperada,
          );
          if (!cerrada.ok) return cerrada;
          const persona = previo.valor.persona;
          // Primero se retira lo cargado en TODAS y recién después se dan de baja los conceptos: cada baja dispara al confirmar un control que toma su tarifa `FOR UPDATE`, lo que frena a quien
          // pacta con ella. Encolados al final, ese bloqueo dura un instante y no lo que tarde la base en verificar miles de precios.
          const retiradas: {
            miembro: Tarifa;
            suyo: Concepto;
            retirado: Awaited<ReturnType<typeof retirarLoCargado>>;
          }[] = [];
          for (const miembro of miembros) {
            // En las otras vinculadas es el concepto del mismo producto y lado (0240 garantiza que está).
            const suyo =
              miembro.id === tarifa.id
                ? concepto
                : (await tx.tarifas.conceptosVigentes(contexto.empresaId, miembro.id)).find(
                    (c) =>
                      c.productoId === concepto.productoId &&
                      esDeMenor(c.cobro) === esDeMenor(concepto.cobro),
                  );
            if (suyo === undefined) throw new Error("una vinculada no tiene el mismo concepto");
            const retirado = await retirarLoCargado(tx, contexto, miembro, suyo, persona);
            retiradas.push({ miembro, suyo, retirado });
          }
          let quitadoPropio: Concepto | null = null;
          for (const { miembro, suyo, retirado } of retiradas) {
            const quitado = await tx.tarifas.darDeBajaConcepto(contexto.empresaId, suyo.id, {
              por: persona,
              en: contexto.ahora,
            });
            if (quitado === null)
              throw new Error("el concepto no se pudo quitar estando la tarifa tomada");
            if (miembro.id === tarifa.id) quitadoPropio = quitado;
            await dejarConstancia(tx, contexto, persona, {
              accion: "CONCEPTO_DE_TARIFA_QUITADO",
              entidad: "concepto_de_tarifa",
              entidadId: suyo.id,
              antes: { vigente: true },
              despues: {
                vigente: false,
                preciosRetirados: retirado.valores,
                reglasRetiradas: retirado.reglas,
              },
            });
          }
          if (quitadoPropio === null) throw new Error("la tarifa editada no está en su grupo");
          return ok({ tarifa: cerrada.valor, concepto: quitadoPropio, yaEstaba: false });
        },
      ),
      ["ULTIMO_CONCEPTO_BASE"],
    );
  };
}
