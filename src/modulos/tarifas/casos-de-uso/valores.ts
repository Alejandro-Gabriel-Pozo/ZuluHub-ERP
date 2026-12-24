import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ClaveDeOcupacion } from "../dominio/cotizar";
import { adultosValidos, esClaveDeOcupacion, importeDeTarifa } from "../dominio/tarifas";
import type { Tarifa, ValorCargado } from "../persistencia/repositorio-de-tarifas";
import {
  cerrarCargaDelGrupo,
  dejarConstancia,
  esId,
  esVersion,
  prepararCaso,
  grupoBloqueado,
  type R,
} from "./comun";
import type { DependenciasDeTarifas } from "./contrato";
import type { ErrorDeTarifas } from "./errores";
import { espejosDelGrupo } from "./propagacion";
import { traducirErrores } from "./traducir";

/** Cuántos valores entran en una carga (una grilla de tipos × ocupaciones × productos de un período). */
export const MAXIMO_DE_VALORES_POR_CARGA = 500;

export type ValorPedido = Readonly<{
  /** Lo genera la pantalla por intento: el id de la fila nueva y su clave de idempotencia. */
  id: string;
  periodoId: string;
  /** El tipo de habitación (de la misma sucursal que la tarifa: lo exige la base). */
  categoriaId: string;
  /** El concepto: un producto vendible del catálogo (D-41). */
  productoId: string;
  clave: string;
  /** La cantidad de adultos en `ADULTOS`; `null` en `MENOR`. */
  adultos: number | null;
  /** El armado, solo en la clave `ARMADO`. */
  armadoId?: string | null | undefined;
  /** El precio de la noche (texto decimal, sin signo); `null` = retirar el valor de esa combinación. */
  importe: string | null;
}>;

export type EntradaDeCargarValores = Readonly<{
  tarifaId: string;
  versionEsperada: number;
  valores: readonly ValorPedido[];
}>;

export type SalidaDeCargarValores = Readonly<{
  tarifa: Tarifa;
  /** Las filas nuevas (las que cambian algo). */
  cargados: readonly ValorCargado[];
  /** Cuántas filas pedidas ya regían igual y no se escribieron. */
  sinCambios: number;
  yaExistia: boolean;
}>;

type ValorValidado = Omit<ValorCargado, "tarifaId">;

const combinacion = (
  v: Readonly<{
    periodoId: string;
    categoriaId: string;
    productoId: string;
    clave: string;
    adultos: number | null;
    armadoId: string | null;
  }>,
) =>
  `${v.periodoId}|${v.categoriaId}|${v.productoId}|${v.clave}|${v.adultos ?? ""}|${v.armadoId ?? ""}`;

/** Que lo pedido sea una lista (llega del navegador): sin estrechar el tipo a `any[]`, como haría `Array.isArray`. */
const esLista = (valor: unknown): boolean => Array.isArray(valor);

function validar(
  valores: readonly ValorPedido[],
): Resultado<readonly ValorValidado[], ErrorDeTarifas> {
  if (!esLista(valores) || valores.length === 0 || valores.length > MAXIMO_DE_VALORES_POR_CARGA) {
    return err("VALORES_INVALIDOS");
  }
  const ids = new Set<string>();
  const combinaciones = new Set<string>();
  const validados: ValorValidado[] = [];
  for (const v of valores) {
    if (![v.id, v.periodoId, v.categoriaId, v.productoId].every(esId)) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    if (!esClaveDeOcupacion(v.clave)) return err("OCUPACION_INVALIDA");
    const clave: ClaveDeOcupacion = v.clave;
    if (clave === "ADULTOS" ? !adultosValidos(v.adultos) : v.adultos !== null) {
      return err("OCUPACION_INVALIDA");
    }
    const armadoId = v.armadoId ?? null;
    if (clave === "ARMADO" ? !esId(armadoId) : armadoId !== null) {
      return err("OCUPACION_INVALIDA");
    }
    let importe: string | null = null;
    if (v.importe !== null) {
      const leido = importeDeTarifa(v.importe);
      if (!leido.ok) return leido;
      importe = leido.valor;
    }
    const validado = { ...v, clave, armadoId, importe };
    // Un mismo id o una misma combinación dos veces en la carga es un pedido mal armado, no una repetición.
    if (ids.has(v.id) || combinaciones.has(combinacion(validado))) return err("VALORES_INVALIDOS");
    ids.add(v.id);
    combinaciones.add(combinacion(validado));
    validados.push(validado);
  }
  return ok(validados);
}

const mismoValor = (a: ValorValidado, b: ValorCargado) =>
  a.periodoId === b.periodoId &&
  a.categoriaId === b.categoriaId &&
  a.productoId === b.productoId &&
  a.clave === b.clave &&
  a.adultos === b.adultos &&
  a.armadoId === b.armadoId &&
  a.importe === b.importe;

/**
 * Cargar o retirar valores de una tarifa (guard `tarifas.editar`), todos o ninguno: el precio de la noche por período, tipo de habitación, producto y ocupación (D-11, DEC-RES-051). Nada se
 * edita: cada cambio es una fila nueva y rige la más reciente de cada combinación (`vigente_desde` lo pone la base). Lo que ya rige igual no se escribe (`sinCambios`); si nada cambia, no
 * se toca la tarifa ni se audita. Con la versión de la tarifa: dos ediciones a la vez, la segunda recibe `VERSION_DESACTUALIZADA` y no deja nada. Repetición (`CLAVE_DE_IDEMPOTENCIA`, los
 * ids de las filas): la misma carga devuelve lo ya cargado (`yaExistia`) sin escribir ni auditar, aunque la versión haya cambiado por esa misma carga; ids ya usados con otro contenido
 * son `CLAVE_REUTILIZADA`. La base exige el período vigente y de esta tarifa, el tipo de su sucursal y un producto vendible.
 */
export function armarCargarValores(dependencias: DependenciasDeTarifas) {
  return async function cargarValores(
    contexto: ContextoOperativo,
    entrada: EntradaDeCargarValores,
  ): Promise<R<SalidaDeCargarValores>> {
    if (!esId(entrada.tarifaId)) return err("IDENTIFICADOR_INVALIDO");
    if (!esVersion(entrada.versionEsperada)) return err("VERSION_DESACTUALIZADA");
    const validados = validar(entrada.valores);
    if (!validados.ok) return validados;
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeCargarValores>> => {
          const previo = await prepararCaso(tx, contexto, dependencias.reglas, "tarifas.editar");
          if (!previo.ok) return previo;
          const grupo = await grupoBloqueado(tx, contexto, entrada.tarifaId);
          if (!grupo.ok) return grupo;
          const { tarifa } = grupo.valor;
          const { empresaId } = contexto;
          const persona = previo.valor.persona;
          const vigentesDe = async (tarifaId: string) =>
            new Map(
              (await tx.tarifas.valoresVigentes(empresaId, tarifaId)).map((v) => [
                combinacion(v),
                v,
              ]),
            );
          const vigentes = await vigentesDe(tarifa.id);
          const igualAlVigente = (v: ValorValidado) =>
            (vigentes.get(combinacion(v))?.importe ?? null) === v.importe;
          const existentes = new Map(
            (
              await tx.tarifas.valoresPorId(
                empresaId,
                validados.valor.map((v) => v.id),
              )
            ).map((v) => [v.id, v]),
          );
          if (existentes.size > 0) {
            // Una repetición: cada fila ya escrita es igual a la pedida y las demás no cambiaban nada.
            const repetida = validados.valor.every((v) => {
              const e = existentes.get(v.id);
              return e === undefined
                ? igualAlVigente(v)
                : e.tarifaId === tarifa.id && mismoValor(v, e);
            });
            if (!repetida) return err("CLAVE_REUTILIZADA");
            return ok({
              tarifa,
              cargados: [...existentes.values()],
              sinCambios: validados.valor.length - existentes.size,
              yaExistia: true,
            });
          }
          const espejos = await espejosDelGrupo(tx, contexto, grupo.valor, validados.valor);
          if (!espejos.ok) return espejos;
          const nuevos = validados.valor.filter((v) => !igualAlVigente(v));
          const sinCambios = validados.valor.length - nuevos.length;
          // En las otras vinculadas se escribe lo que allí rige distinto (también lo que la editada ya tenía y a ellas les faltaba).
          const ajenos = [];
          for (const espejo of espejos.valor.slice(1)) {
            const suyos = await vigentesDe(espejo.tarifa.id);
            const filas = validados.valor.flatMap((v) => {
              const categoriaId = espejo.categoria(v.categoriaId);
              if (categoriaId === undefined || categoriaId === null) return [];
              const fila = { ...v, categoriaId, periodoId: espejo.periodo(v.periodoId) };
              const antes = suyos.get(combinacion(fila))?.importe ?? null;
              return antes === fila.importe ? [] : [{ fila, antes }];
            });
            if (filas.length > 0) ajenos.push({ tarifa: espejo.tarifa, filas });
          }
          if (nuevos.length === 0 && ajenos.length === 0)
            return ok({ tarifa, cargados: [], sinCambios, yaExistia: false });
          const cerrada = await cerrarCargaDelGrupo(
            tx,
            contexto,
            grupo.valor,
            entrada.versionEsperada,
          );
          if (!cerrada.ok) return cerrada;
          await tx.tarifas.insertarValores(
            empresaId,
            nuevos.map((v) => ({
              ...v,
              tarifaId: tarifa.id,
              sucursalId: tarifa.sucursalId,
              cargadoPor: persona,
            })),
          );
          const constancia = (
            id: string,
            tarifaId: string,
            v: Omit<ValorValidado, "id">,
            antes: string | null,
          ) =>
            dejarConstancia(tx, contexto, persona, {
              accion: v.importe === null ? "VALOR_DE_TARIFA_RETIRADO" : "VALOR_DE_TARIFA_CARGADO",
              entidad: "valor_de_tarifa",
              entidadId: id,
              antes: { importe: antes },
              despues: {
                tarifaId,
                periodoId: v.periodoId,
                categoriaId: v.categoriaId,
                productoId: v.productoId,
                ocupacion: v.clave,
                adultos: v.adultos,
                armadoId: v.armadoId,
                importe: v.importe,
                moneda: "ARS",
              },
            });
          for (const v of nuevos) {
            await constancia(v.id, tarifa.id, v, vigentes.get(combinacion(v))?.importe ?? null);
          }
          for (const { tarifa: otra, filas } of ajenos) {
            const ids = await tx.tarifas.copiarValores(
              empresaId,
              filas.map(({ fila }) => ({
                ...fila,
                tarifaId: otra.id,
                sucursalId: otra.sucursalId,
                cargadoPor: persona,
              })),
            );
            for (const [i, { fila, antes }] of filas.entries()) {
              await constancia(ids[i]!, otra.id, fila, antes);
            }
          }
          return ok({
            tarifa: cerrada.valor,
            cargados: nuevos.map((v) => ({ ...v, tarifaId: tarifa.id })),
            sinCambios,
            yaExistia: false,
          });
        },
      ),
      [
        "PERIODO_NO_ENCONTRADO",
        "PERIODO_DADO_DE_BAJA",
        "TIPO_NO_ENCONTRADO",
        "TIPOS_SIN_ASIGNAR",
        "PRODUCTO_NO_VENDIBLE",
        "CONCEPTO_NO_ESTA_EN_LA_TARIFA",
        "ARMADO_NO_ENCONTRADO",
        "IMPORTE_INVALIDO",
      ],
    );
  };
}
