import type { ContextoOperativo } from "../../../contexto/contexto";
import { sucursalId, type PersonaId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import {
  celdasDeFigura,
  rectanguloDeFigura,
  seCruzan,
  tipoDeFigura,
  type RectanguloDeFigura,
  type TipoDeFigura,
} from "../dominio/figuras";
import type { FiguraDeSalon } from "../persistencia/repositorio-de-figuras";
import { celdasDeMesa, type CasillaDeMesa } from "../dominio/celdas";
import {
  SILLAS_DE_UNA_MESA_NUEVA_DEL_PLANO,
  validarMesasDelPlano,
  type CambioDeMesaDelPlano,
} from "./mesas-en-el-plano";
import { exigirAlcance, exigirUuid, prepararComando, traducir } from "./comun";
import type { DependenciasDeSalon, TxDeSalon } from "./contrato";
import type { ErrorDeSalon } from "./errores";

type R<S> = Resultado<S, ErrorDeSalon>;

/** Lo más que se guarda de una vez (lista de permitidos del tamaño del pedido): el plano tiene 14 × 9 casillas, no hay más figuras que eso. */
export const MAXIMO_DE_CAMBIOS_DEL_PLANO = 100;

type Medidas = Readonly<{ columna: number; fila: number; ancho: number; alto: number }>;

/** Un cambio del plano, tal como lo manda la pantalla. El `figuraId` de una figura nueva lo elige la pantalla: es la idempotencia del alta. */
export type CambioDelPlano =
  | (Medidas & Readonly<{ accion: "CREAR"; figuraId: string; tipo: string }>)
  | (Medidas & Readonly<{ accion: "CAMBIAR"; figuraId: string; versionEsperada: number }>)
  | Readonly<{ accion: "QUITAR"; figuraId: string; versionEsperada: number }>;

export type EntradaDeGuardarElPlano = Readonly<{
  sucursalId: string;
  cambios: readonly (CambioDelPlano | CambioDeMesaDelPlano)[];
}>;

export type SalidaDeGuardarElPlano = Readonly<{
  figuras: readonly Readonly<{ figuraId: string; version: number; yaExistia: boolean }>[];
  mesas: readonly Readonly<{ mesaId: string; version: number; yaExistia: boolean }>[];
}>;

type Previsto =
  | Readonly<{
      tipo: "CREAR";
      id: string;
      figura: TipoDeFigura;
      rect: RectanguloDeFigura;
      existente: FiguraDeSalon | null;
    }>
  | Readonly<{
      tipo: "CAMBIAR";
      id: string;
      rect: RectanguloDeFigura;
      actual: FiguraDeSalon;
      version: number;
    }>
  | Readonly<{ tipo: "QUITAR"; id: string; actual: FiguraDeSalon; version: number }>;

const mismoRectangulo = (a: RectanguloDeFigura, b: RectanguloDeFigura): boolean =>
  a.columna === b.columna && a.fila === b.fila && a.ancho === b.ancho && a.alto === b.alto;

const rectDe = (f: FiguraDeSalon): RectanguloDeFigura => ({
  columna: f.columna,
  fila: f.fila,
  ancho: f.ancho,
  alto: f.alto,
});

const paraAuditar = (tipo: string, r: RectanguloDeFigura) => ({
  tipo,
  columna: r.columna,
  fila: r.fila,
  ancho: r.ancho,
  alto: r.alto,
});

const esEntero = (n: unknown): n is number => Number.isSafeInteger(n);

/**
 * `guardarElPlano` (etapa 2 del plano vivo; PR 1: las figuras): crea, cambia de lugar o de tamaño y quita figuras del plano de la sucursal, TODO O NADA en una transacción: si un cambio no entra, no se guarda ninguno
 * y el error dice cuál. Guard `mesas.editar` (el mismo permiso de armar mesas, decisión del dueño 11/12/2026). Las figuras NUNCA se borran: «quitar» las desactiva y libera sus casillas.
 * Se repite sin duplicar: el `figuraId` de una figura nueva lo manda la pantalla (la misma figura con los mismos datos devuelve `yaExistia`; con otros, `FIGURA_ID_EN_USO`), cambiar a lo que ya está o quitar lo ya quitado
 * no escribe ni audita, y `versionEsperada` es el control de versión (`VERSION_DESACTUALIZADA` si otro la cambió antes). Se valida TODO antes de escribir: tipo y medidas con lista de permitidos, la figura es de la sucursal,
 * no se pisan entre sí ni con una mesa (`FIGURA_SUPERPUESTA`, `FIGURA_PISA_UNA_MESA`). Dos guardados a la vez que se pisan: la única de la base y el cruce con las mesas dejan pasar a uno (`…_AL_GUARDAR`).
 * Audita `FIGURA_CREADA`, `FIGURA_EDITADA` y `FIGURA_QUITADA` en la misma transacción, con antes y después.
 */
async function guardar(
  tx: TxDeSalon,
  contexto: ContextoOperativo,
  persona: PersonaId,
  entrada: EntradaDeGuardarElPlano,
): Promise<R<SalidaDeGuardarElPlano>> {
  const { empresaId } = contexto;
  // Viene de la pantalla: si no es una lista, es un pedido vacío.
  const todos = (Array.isArray(entrada.cambios) ? entrada.cambios : []) as readonly (
    CambioDelPlano | CambioDeMesaDelPlano
  )[];
  if (todos.length < 1 || todos.length > MAXIMO_DE_CAMBIOS_DEL_PLANO) {
    return err("PLANO_PEDIDO_INVALIDO");
  }
  const cambiosDeMesas = todos.filter(
    (c): c is CambioDeMesaDelPlano =>
      c.accion === "CREAR_MESA" || c.accion === "CAMBIAR_MESA" || c.accion === "QUITAR_MESA",
  );
  const cambios = todos.filter((c): c is CambioDelPlano => !cambiosDeMesas.includes(c as never));
  const idsDelPedido = [...cambios.map((c) => c.figuraId), ...cambiosDeMesas.map((c) => c.mesaId)];
  const ids = exigirUuid(entrada.sucursalId, ...idsDelPedido);
  if (!ids.ok) return ids;
  if (new Set(idsDelPedido).size !== todos.length) return err("PLANO_PEDIDO_INVALIDO");
  const sucursal = sucursalId(entrada.sucursalId);
  const alcance = await exigirAlcance(tx, contexto, sucursal);
  if (!alcance.ok) return alcance;
  const fila = await tx.sucursales.obtener(empresaId, sucursal);
  if (fila === null) return err("SUCURSAL_NO_ENCONTRADA");
  if (!fila.activa) return err("SUCURSAL_INACTIVA");

  // El mismo bloqueo que toman los disparadores de la base: un guardado completo se serializa entero y dos guardados no se traban por el orden en que piden las casillas.
  await tx.figuras.bloquearElPlano(empresaId, sucursal);

  const existentes = new Map(
    (
      await tx.figuras.obtenerVarias(
        empresaId,
        cambios.map((c) => c.figuraId),
      )
    ).map((f) => [f.id, f] as const),
  );

  const deMesas = await validarMesasDelPlano(tx, contexto, sucursal, cambiosDeMesas);
  if (!deMesas.ok) return deMesas;

  // 1. Se valida TODO antes de escribir.
  const previstos: Previsto[] = [];
  for (const cambio of cambios) {
    const actual = existentes.get(cambio.figuraId) ?? null;
    if (actual !== null && actual.sucursalId !== sucursal) return err("FIGURA_NO_ENCONTRADA");
    switch (cambio.accion) {
      case "CREAR": {
        const tipo = tipoDeFigura(cambio.tipo);
        if (!tipo.ok) return tipo;
        const rect = rectanguloDeFigura(tipo.valor, cambio);
        if (!rect.ok) return rect;
        previstos.push({
          tipo: "CREAR",
          id: cambio.figuraId,
          figura: tipo.valor,
          rect: rect.valor,
          existente: actual,
        });
        break;
      }
      case "CAMBIAR": {
        if (actual === null) return err("FIGURA_NO_ENCONTRADA");
        if (!esEntero(cambio.versionEsperada)) return err("PLANO_PEDIDO_INVALIDO");
        const rect = rectanguloDeFigura(actual.tipo, cambio);
        if (!rect.ok) return rect;
        previstos.push({
          tipo: "CAMBIAR",
          id: cambio.figuraId,
          rect: rect.valor,
          actual,
          version: cambio.versionEsperada,
        });
        break;
      }
      case "QUITAR": {
        if (actual === null) return err("FIGURA_NO_ENCONTRADA");
        if (!esEntero(cambio.versionEsperada)) return err("PLANO_PEDIDO_INVALIDO");
        previstos.push({
          tipo: "QUITAR",
          id: cambio.figuraId,
          actual,
          version: cambio.versionEsperada,
        });
        break;
      }
      default:
        return err("PLANO_PEDIDO_INVALIDO");
    }
  }

  // 2. Qué hay que escribir de verdad (lo que ya está igual no se escribe ni se audita).
  type Trabajo =
    | Readonly<{ tipo: "CREAR"; id: string; figura: TipoDeFigura; rect: RectanguloDeFigura }>
    | Readonly<{
        tipo: "CAMBIAR";
        id: string;
        rect: RectanguloDeFigura;
        actual: FiguraDeSalon;
        version: number;
      }>
    | Readonly<{ tipo: "QUITAR"; id: string; actual: FiguraDeSalon; version: number }>;
  const trabajos: Trabajo[] = [];
  const salida = new Map<string, { version: number; yaExistia: boolean }>();
  for (const p of previstos) {
    if (p.tipo === "CREAR") {
      if (p.existente !== null) {
        const igual =
          p.existente.activa &&
          p.existente.tipo === p.figura &&
          mismoRectangulo(rectDe(p.existente), p.rect);
        if (!igual) return err("FIGURA_ID_EN_USO");
        salida.set(p.id, { version: p.existente.version, yaExistia: true });
        continue;
      }
      trabajos.push({ tipo: "CREAR", id: p.id, figura: p.figura, rect: p.rect });
    } else if (p.tipo === "CAMBIAR") {
      if (p.actual.activa && mismoRectangulo(rectDe(p.actual), p.rect)) {
        salida.set(p.id, { version: p.actual.version, yaExistia: true });
        continue;
      }
      if (!p.actual.activa) return err("FIGURA_INACTIVA");
      if (p.actual.version !== p.version) return err("VERSION_DESACTUALIZADA");
      trabajos.push({
        tipo: "CAMBIAR",
        id: p.id,
        rect: p.rect,
        actual: p.actual,
        version: p.version,
      });
    } else {
      if (!p.actual.activa) {
        salida.set(p.id, { version: p.actual.version, yaExistia: true });
        continue;
      }
      if (p.actual.version !== p.version) return err("VERSION_DESACTUALIZADA");
      trabajos.push({ tipo: "QUITAR", id: p.id, actual: p.actual, version: p.version });
    }
  }
  const salidaDeMesas = (trabajosEscritos: boolean) => [
    ...deMesas.valor.trabajos.map((t) => {
      if (t.tipo === "CREAR") return { mesaId: t.id, version: 1, yaExistia: false };
      return {
        mesaId: t.mesa.id,
        version: trabajosEscritos ? t.mesa.version + 1 : t.mesa.version,
        yaExistia: false,
      };
    }),
    ...[...deMesas.valor.yaEstaban.values()].map((m) => ({
      mesaId: m.id,
      version: m.version,
      yaExistia: true,
    })),
  ];
  if (trabajos.length === 0 && deMesas.valor.trabajos.length === 0) {
    return ok({
      figuras: previstos.map((p) => ({
        figuraId: p.id,
        version: salida.get(p.id)?.version ?? 0,
        yaExistia: true,
      })),
      mesas: salidaDeMesas(false),
    });
  }

  // 3. El plano que quedaría: ninguna figura se pisa con otra ni con una mesa.
  const quedan = new Map<string, RectanguloDeFigura>(
    (await tx.figuras.listarActivas(empresaId, sucursal)).map((f) => [f.id, rectDe(f)] as const),
  );
  for (const t of trabajos) {
    if (t.tipo === "QUITAR") quedan.delete(t.id);
    else quedan.set(t.id, t.rect);
  }
  const final = [...quedan.entries()];
  // Las mesas que quedarían: las de hoy, con las movidas en su lugar nuevo y sin las quitadas.
  const casillasDeMesas = new Map<string, { numero: number; casillas: readonly CasillaDeMesa[] }>();
  for (const mesa of await tx.mesas.listar(empresaId, sucursal, false)) {
    const casillas = celdasDeMesa(mesa);
    if (casillas.ok)
      casillasDeMesas.set(mesa.id, { numero: mesa.numero, casillas: casillas.valor });
  }
  for (const t of deMesas.valor.trabajos) {
    if (t.tipo === "QUITAR") casillasDeMesas.delete(t.mesa.id);
    else if (t.tipo === "CREAR") {
      casillasDeMesas.set(t.id, { numero: t.numero, casillas: t.casillas });
    } else casillasDeMesas.set(t.mesa.id, { numero: t.numero, casillas: t.casillas });
  }
  const clave = (c: CasillaDeMesa) => `${String(c.columna)},${String(c.fila)}`;
  for (const t of trabajos) {
    if (t.tipo === "QUITAR") continue;
    for (const [id, r] of final) {
      if (id !== t.id && seCruzan(t.rect, r)) return err("FIGURA_SUPERPUESTA");
    }
    const propias = new Set(celdasDeFigura(t.rect).map(clave));
    const pisan = [...casillasDeMesas.values()]
      .filter((m) => m.casillas.some((c) => propias.has(clave(c))))
      .map((m) => m.numero)
      .sort((a, b) => a - b);
    if (pisan.length > 0) return err({ error: "FIGURA_PISA_UNA_MESA", numeros: pisan });
  }
  for (const t of deMesas.valor.trabajos) {
    if (t.tipo === "QUITAR") continue;
    const idDeLaMesa = t.tipo === "CREAR" ? t.id : t.mesa.id;
    const propias = new Set(t.casillas.map(clave));
    const otras = [...casillasDeMesas.entries()]
      .filter(([id, m]) => id !== idDeLaMesa && m.casillas.some((c) => propias.has(clave(c))))
      .map(([, m]) => m.numero)
      .sort((a, b) => a - b);
    if (otras.length > 0) return err({ error: "MESA_SUPERPUESTA", numeros: otras });
    for (const [, r] of final) {
      if (celdasDeFigura(r).some((c) => propias.has(clave(c)))) return err("MESA_PISA_UNA_FIGURA");
    }
  }

  // 4. Se escribe: primero se libera lo que se quita o se mueve, después se ocupa lo nuevo.
  for (const t of deMesas.valor.trabajos) {
    if (t.tipo === "CREAR") continue;
    const hecho =
      t.tipo === "QUITAR"
        ? await tx.mesas.fijarActiva(empresaId, t.mesa.id, false, t.mesa.version)
        : await tx.mesas.cambiar(
            empresaId,
            t.mesa.id,
            {
              numero: t.numero,
              forma: t.mesa.forma,
              tamano: t.mesa.tamano,
              columna: t.columna,
              fila: t.fila,
              sillas: t.mesa.sillas,
            },
            t.mesa.version,
          );
    if (!hecho) return err("VERSION_DESACTUALIZADA");
    await tx.mesas.liberarCasillas(empresaId, sucursal, t.mesa.id);
  }
  for (const t of trabajos) {
    if (t.tipo === "CREAR") continue;
    if (t.tipo === "QUITAR") {
      if (!(await tx.figuras.desactivar(empresaId, t.id, t.version))) {
        return err("VERSION_DESACTUALIZADA");
      }
    } else if (!(await tx.figuras.cambiar(empresaId, t.id, t.rect, t.version))) {
      return err("VERSION_DESACTUALIZADA");
    }
    await tx.figuras.liberarCasillas(empresaId, sucursal, t.id);
  }
  for (const t of trabajos) {
    if (t.tipo === "CREAR") {
      const insertada = await tx.figuras.insertar(empresaId, {
        id: t.id,
        sucursalId: sucursal,
        tipo: t.figura,
        ...t.rect,
        creadaPor: persona,
        creadaEn: contexto.ahora,
      });
      // Sin insertar y sin existir en esta empresa: el id es de otra (la clave es global). No se toca nada y no se revela que existe: el mismo error de un pedido inválido.
      if (!insertada) return err("PLANO_PEDIDO_INVALIDO");
      await tx.figuras.ocuparCasillas(empresaId, sucursal, t.id, celdasDeFigura(t.rect));
      salida.set(t.id, { version: 1, yaExistia: false });
      await tx.auditoria.registrar({
        empresaId,
        actorPersonaId: persona,
        accion: "FIGURA_CREADA",
        entidad: "figura_de_salon",
        entidadId: t.id,
        despues: { sucursalId: sucursal, ...paraAuditar(t.figura, t.rect) },
      });
    } else if (t.tipo === "CAMBIAR") {
      await tx.figuras.ocuparCasillas(empresaId, sucursal, t.id, celdasDeFigura(t.rect));
      salida.set(t.id, { version: t.actual.version + 1, yaExistia: false });
      await tx.auditoria.registrar({
        empresaId,
        actorPersonaId: persona,
        accion: "FIGURA_EDITADA",
        entidad: "figura_de_salon",
        entidadId: t.id,
        antes: paraAuditar(t.actual.tipo, rectDe(t.actual)),
        despues: paraAuditar(t.actual.tipo, t.rect),
      });
    } else {
      salida.set(t.id, { version: t.actual.version + 1, yaExistia: false });
      await tx.auditoria.registrar({
        empresaId,
        actorPersonaId: persona,
        accion: "FIGURA_QUITADA",
        entidad: "figura_de_salon",
        entidadId: t.id,
        antes: { activa: true, ...paraAuditar(t.actual.tipo, rectDe(t.actual)) },
        despues: { activa: false },
      });
    }
  }
  for (const t of deMesas.valor.trabajos) {
    if (t.tipo === "QUITAR") {
      await tx.auditoria.registrar({
        empresaId,
        actorPersonaId: persona,
        accion: "MESA_DESACTIVADA",
        entidad: "mesa",
        entidadId: t.mesa.id,
        antes: { activa: true },
        despues: { activa: false },
      });
    } else if (t.tipo === "CREAR") {
      const insertada = await tx.mesas.insertar(empresaId, {
        id: t.id,
        sucursalId: sucursal,
        numero: t.numero,
        forma: t.forma,
        tamano: t.tamano,
        columna: t.columna,
        fila: t.fila,
        creadaPor: persona,
        creadaEn: contexto.ahora,
        sillas: SILLAS_DE_UNA_MESA_NUEVA_DEL_PLANO,
      });
      // Sin insertar y sin existir en esta empresa: el id es de otra. No se toca nada y no se revela que existe.
      if (!insertada) return err("PLANO_PEDIDO_INVALIDO");
      await tx.mesas.ocuparCasillas(empresaId, sucursal, t.id, t.casillas);
      await tx.auditoria.registrar({
        empresaId,
        actorPersonaId: persona,
        accion: "MESA_CREADA",
        entidad: "mesa",
        entidadId: t.id,
        despues: {
          sucursalId: sucursal,
          numero: t.numero,
          forma: t.forma,
          tamano: t.tamano,
          columna: t.columna,
          fila: t.fila,
          sillas: SILLAS_DE_UNA_MESA_NUEVA_DEL_PLANO,
        },
      });
    } else {
      await tx.mesas.ocuparCasillas(empresaId, sucursal, t.mesa.id, t.casillas);
      await tx.auditoria.registrar({
        empresaId,
        actorPersonaId: persona,
        accion: "MESA_EDITADA",
        entidad: "mesa",
        entidadId: t.mesa.id,
        antes: { numero: t.mesa.numero, columna: t.mesa.columna, fila: t.mesa.fila },
        despues: { numero: t.numero, columna: t.columna, fila: t.fila },
      });
    }
  }
  return ok({
    figuras: previstos.map((p) => ({
      figuraId: p.id,
      version: salida.get(p.id)?.version ?? 0,
      yaExistia: salida.get(p.id)?.yaExistia ?? false,
    })),
    mesas: salidaDeMesas(true),
  });
}

export function armarFiguras(dependencias: DependenciasDeSalon) {
  return {
    guardarElPlano: async function guardarElPlano(
      contexto: ContextoOperativo,
      entrada: EntradaDeGuardarElPlano,
    ): Promise<R<SalidaDeGuardarElPlano>> {
      const resultado = await dependencias.transacciones.ejecutar({ contexto }, async (tx) => {
        const persona = await prepararComando(tx, contexto, dependencias.reglas, ["mesas.editar"]);
        if (!persona.ok) return persona;
        return guardar(tx, contexto, persona.valor, entrada);
      });
      return traducir(resultado);
    },
  };
}
