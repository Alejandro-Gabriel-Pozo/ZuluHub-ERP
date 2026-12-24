import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ClaveDeOcupacion, Cuando, TipoDeRegla } from "../dominio/cotizar";
import {
  adultosValidos,
  diaDeSemanaValido,
  esClaveDeOcupacion,
  esCuando,
  esTipoDeRegla,
  valorDeRegla,
} from "../dominio/tarifas";
import type { ReglaCargada, Tarifa } from "../persistencia/repositorio-de-tarifas";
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

export type EntradaDeCargarRegla = Readonly<{
  /** Lo genera la pantalla por intento: el id de la fila nueva y su clave de idempotencia. */
  id: string;
  tarifaId: string;
  versionEsperada: number;
  periodoId: string;
  cuando: string;
  /** 1 = lunes … 7 = domingo; `null` en un feriado. */
  diaDeSemana: number | null;
  productoId: string;
  /** `null` = todos los tipos de la tarifa. */
  categoriaId: string | null;
  /** `null` = todas las ocupaciones. */
  clave: string | null;
  /** `null` = cualquier cantidad (solo con la clave `ADULTOS`). */
  adultos: number | null;
  /** `null` o ausente = cualquier armado (solo con la clave `ARMADO`). */
  armadoId?: string | null | undefined;
  /** `null` (con `valor` `null`) = retirar la regla de esa combinación. */
  tipo: string | null;
  valor: string | null;
}>;

export type SalidaDeCargarRegla = Readonly<{
  tarifa: Tarifa;
  regla: ReglaCargada;
  /** Ya regía igual: no se escribió. */
  sinCambios: boolean;
  yaExistia: boolean;
}>;

type ReglaValidada = Omit<ReglaCargada, "tarifaId">;

function validar(e: EntradaDeCargarRegla): Resultado<ReglaValidada, ErrorDeTarifas> {
  if (
    ![e.id, e.periodoId, e.productoId].every(esId) ||
    (e.categoriaId !== null && !esId(e.categoriaId))
  ) {
    return err("IDENTIFICADOR_INVALIDO");
  }
  if (!esCuando(e.cuando)) return err("CUANDO_INVALIDO");
  const cuando: Cuando = e.cuando;
  if (cuando === "DIA_DE_SEMANA" ? !diaDeSemanaValido(e.diaDeSemana) : e.diaDeSemana !== null) {
    return err("CUANDO_INVALIDO");
  }
  if (e.clave !== null && !esClaveDeOcupacion(e.clave)) return err("OCUPACION_INVALIDA");
  const clave: ClaveDeOcupacion | null = e.clave;
  if (e.adultos !== null && (clave !== "ADULTOS" || !adultosValidos(e.adultos))) {
    return err("OCUPACION_INVALIDA");
  }
  const armadoId = e.armadoId ?? null;
  if (armadoId !== null && (clave !== "ARMADO" || !esId(armadoId))) {
    return err("OCUPACION_INVALIDA");
  }
  let tipo: TipoDeRegla | null = null;
  let valor: string | null = null;
  if (e.tipo !== null || e.valor !== null) {
    if (!esTipoDeRegla(e.tipo)) return err("TIPO_DE_REGLA_INVALIDO");
    tipo = e.tipo;
    const leido = valorDeRegla(tipo, e.valor);
    if (!leido.ok) return leido;
    valor = leido.valor;
    // Un reemplazo es un precio: exige tipo de habitación y ocupación (DEC-RES-052).
    if (
      tipo === "REEMPLAZO" &&
      (e.categoriaId === null ||
        clave === null ||
        (clave === "ADULTOS" && e.adultos === null) ||
        (clave === "ARMADO" && armadoId === null))
    ) {
      return err("TIPO_DE_REGLA_INVALIDO");
    }
  }
  return ok({
    id: e.id,
    periodoId: e.periodoId,
    cuando,
    diaDeSemana: e.diaDeSemana,
    productoId: e.productoId,
    categoriaId: e.categoriaId,
    clave,
    adultos: e.adultos,
    armadoId,
    tipo,
    valor,
  });
}

const mismaCombinacion = (a: ReglaValidada, b: ReglaCargada) =>
  a.periodoId === b.periodoId &&
  a.cuando === b.cuando &&
  a.diaDeSemana === b.diaDeSemana &&
  a.productoId === b.productoId &&
  a.categoriaId === b.categoriaId &&
  a.clave === b.clave &&
  a.adultos === b.adultos &&
  a.armadoId === b.armadoId;
const mismaRegla = (a: ReglaValidada, b: ReglaCargada) =>
  mismaCombinacion(a, b) && a.tipo === b.tipo && a.valor === b.valor;

/**
 * Cargar o retirar una regla de un período (guard `tarifas.editar`): por día de la semana o por feriado de la sucursal, de tipo porcentaje (−100 a +1000, redondeado al paso de la
 * tarifa), suma fija (con signo) o reemplazo (un precio; exige tipo de habitación y ocupación). Prioridad al cotizar: feriado > día > base; dentro del nivel, la más específica
 * (DEC-RES-052). Nada se edita: rige la fila más reciente de cada combinación; retirar es una fila sin tipo ni valor. Lo que ya rige igual no se escribe (`sinCambios`). Con la versión de
 * la tarifa (dos ediciones a la vez: la segunda, `VERSION_DESACTUALIZADA`). Repetición (`CLAVE_DE_IDEMPOTENCIA`): el mismo pedido devuelve la regla ya cargada sin escribir ni auditar; el
 * mismo id con otro contenido es `CLAVE_REUTILIZADA`.
 */
export function armarCargarRegla(dependencias: DependenciasDeTarifas) {
  return async function cargarRegla(
    contexto: ContextoOperativo,
    entrada: EntradaDeCargarRegla,
  ): Promise<R<SalidaDeCargarRegla>> {
    if (!esId(entrada.tarifaId)) return err("IDENTIFICADOR_INVALIDO");
    if (!esVersion(entrada.versionEsperada)) return err("VERSION_DESACTUALIZADA");
    const validada = validar(entrada);
    if (!validada.ok) return validada;
    const pedida = validada.valor;
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeCargarRegla>> => {
          const previo = await prepararCaso(tx, contexto, dependencias.reglas, "tarifas.editar");
          if (!previo.ok) return previo;
          const grupo = await grupoBloqueado(tx, contexto, entrada.tarifaId);
          if (!grupo.ok) return grupo;
          const { tarifa } = grupo.valor;
          const { empresaId } = contexto;
          const persona = previo.valor.persona;
          const existente = await tx.tarifas.reglaPorId(empresaId, pedida.id);
          if (existente !== null) {
            return existente.tarifaId === tarifa.id && mismaRegla(pedida, existente)
              ? ok({ tarifa, regla: existente, sinCambios: false, yaExistia: true })
              : err("CLAVE_REUTILIZADA");
          }
          const espejos = await espejosDelGrupo(tx, contexto, grupo.valor, [pedida]);
          if (!espejos.ok) return espejos;
          /** Lo que rige hoy de esa combinación en una tarifa, y si lo pedido lo cambia. */
          const enLaTarifa = async (tarifaId: string, combinacionPedida: ReglaValidada) => {
            const vigente = (await tx.tarifas.reglasVigentes(empresaId, tarifaId)).find((r) =>
              mismaCombinacion(combinacionPedida, r),
            );
            const cambia =
              vigente === undefined
                ? pedida.tipo !== null
                : vigente.tipo !== pedida.tipo || vigente.valor !== pedida.valor;
            return { vigente, cambia };
          };
          const propia = await enLaTarifa(tarifa.id, pedida);
          const ajenas = [];
          for (const espejo of espejos.valor.slice(1)) {
            const categoriaId = espejo.categoria(pedida.categoriaId);
            if (categoriaId === undefined) continue;
            // El `id` de la pedida no viaja: la copia lo recibe de la base.
            const suya = { ...pedida, categoriaId, periodoId: espejo.periodo(pedida.periodoId) };
            const alli = await enLaTarifa(espejo.tarifa.id, suya);
            if (alli.cambia) ajenas.push({ tarifa: espejo.tarifa, suya, antes: alli.vigente });
          }
          const sinCambios = !propia.cambia;
          const rige = propia.vigente ?? { ...pedida, tarifaId: tarifa.id };
          if (sinCambios && ajenas.length === 0) {
            return ok({ tarifa, regla: rige, sinCambios: true, yaExistia: false });
          }
          const cerrada = await cerrarCargaDelGrupo(
            tx,
            contexto,
            grupo.valor,
            entrada.versionEsperada,
          );
          if (!cerrada.ok) return cerrada;
          const constancia = (
            id: string,
            tarifaId: string,
            r: Omit<ReglaValidada, "id">,
            antes: ReglaCargada | undefined,
          ) =>
            dejarConstancia(tx, contexto, persona, {
              accion: r.tipo === null ? "REGLA_DE_TARIFA_RETIRADA" : "REGLA_DE_TARIFA_CARGADA",
              entidad: "regla_de_tarifa",
              entidadId: id,
              antes: { tipo: antes?.tipo ?? null, valor: antes?.valor ?? null },
              despues: {
                tarifaId,
                periodoId: r.periodoId,
                cuando: r.cuando,
                diaDeSemana: r.diaDeSemana,
                productoId: r.productoId,
                categoriaId: r.categoriaId,
                ocupacion: r.clave,
                adultos: r.adultos,
                armadoId: r.armadoId,
                tipo: r.tipo,
                valor: r.valor,
              },
            });
          let regla: ReglaCargada = rige;
          if (!sinCambios) {
            const hecha = await tx.tarifas.insertarRegla(empresaId, {
              ...pedida,
              tarifaId: tarifa.id,
              sucursalId: tarifa.sucursalId,
              cargadaPor: persona,
            });
            // Con la tarifa tomada nadie insertó ese id entre medio en esta empresa; si no escribió, el id es de otra empresa.
            if (hecha === undefined) return err("CLAVE_REUTILIZADA");
            regla = hecha;
            await constancia(hecha.id, tarifa.id, hecha, propia.vigente);
          }
          for (const { tarifa: otra, suya, antes } of ajenas) {
            const [id] = await tx.tarifas.copiarReglas(empresaId, [
              { ...suya, tarifaId: otra.id, sucursalId: otra.sucursalId, cargadaPor: persona },
            ]);
            await constancia(id!, otra.id, suya, antes);
          }
          return ok({ tarifa: cerrada.valor, regla, sinCambios, yaExistia: false });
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
      ],
    );
  };
}
