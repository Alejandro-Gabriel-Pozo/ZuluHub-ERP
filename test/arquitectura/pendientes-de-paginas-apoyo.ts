/**
 * Pieza común de las reglas de pantallas con deuda por página (ficha obligatoria y recorrido por pantalla): un registro
 * `{ motivo, pendientes: [{ ruta, vence }] }` con vencimiento de 90 días como máximo y cuenta máxima que solo baja. Una regla, un lugar
 * (CLAUDE.md): las dos reglas la usan en vez de repetir la validación del registro, de las fechas y del tope.
 *
 * Es pura.
 */

const DIAS_MAXIMOS = 90;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;

const esObjeto = (valor: unknown): valor is Record<string, unknown> =>
  typeof valor === "object" && valor !== null && !Array.isArray(valor);
const esTexto = (valor: unknown): valor is string =>
  typeof valor === "string" && valor.trim() !== "";
const esFechaReal = (valor: unknown): valor is string =>
  typeof valor === "string" &&
  FECHA.test(valor) &&
  new Date(`${valor}T00:00:00Z`).toISOString().slice(0, 10) === valor;

function sumarDias(fecha: string, dias: number): string {
  const f = new Date(`${fecha}T00:00:00Z`);
  f.setUTCDate(f.getUTCDate() + dias);
  return f.toISOString().slice(0, 10);
}

export type EntradaDePendientes = Readonly<{
  /** Nombre del archivo del registro, para los mensajes (`paginas-sin-ficha.json`). */
  archivo: string;
  /** Contenido del registro, sin validar. */
  registro: unknown;
  /** Ids de las páginas que existen. */
  existentes: ReadonlySet<string>;
  /** Ids de las páginas que ya cumplen la regla (no necesitan estar pendientes). */
  cumplen: ReadonlySet<string>;
  /** Lo que dice una pendiente que ya cumple (`ya tiene ficha`). */
  yaCumple: string;
  /** El mensaje de una página que no cumple y no está declarada. */
  sinDeclarar: (id: string) => string;
  topeMaximo: number;
  /** Hoy en formato `AAAA-MM-DD`, hora de Argentina (UTC-3). */
  hoy: string;
}>;

/** Todos los problemas de un registro de pendientes; vacío = cumple. */
export function evaluarPendientes(entrada: EntradaDePendientes): string[] {
  const { archivo, registro } = entrada;
  if (
    !esObjeto(registro) ||
    !esTexto(registro["motivo"]) ||
    !Array.isArray(registro["pendientes"])
  ) {
    return [`${archivo}: tiene que ser { motivo, pendientes: [{ ruta, vence }] }`];
  }
  const problemas: string[] = [];
  for (const clave of Object.keys(registro)) {
    if (clave !== "motivo" && clave !== "pendientes") {
      problemas.push(`${archivo}: clave desconocida «${clave}»`);
    }
  }
  const declaradas = new Set<string>();
  const limite = sumarDias(entrada.hoy, DIAS_MAXIMOS);

  for (const [indice, fila] of registro["pendientes"].entries()) {
    const donde = `pendiente #${indice + 1}`;
    if (!esObjeto(fila)) {
      problemas.push(`${donde}: tiene que ser un objeto { ruta, vence }`);
      continue;
    }
    const ruta = esTexto(fila["ruta"]) ? fila["ruta"] : undefined;
    const nombre = ruta ?? donde;
    for (const clave of Object.keys(fila)) {
      if (clave !== "ruta" && clave !== "vence")
        problemas.push(`${nombre}: clave desconocida «${clave}»`);
    }
    if (ruta === undefined) problemas.push(`${donde}: falta ruta`);
    if (!esFechaReal(fila["vence"])) problemas.push(`${nombre}: falta vence (AAAA-MM-DD)`);
    else if (fila["vence"] < entrada.hoy) {
      problemas.push(`${nombre}: la deuda venció el ${fila["vence"]} (hoy es ${entrada.hoy})`);
    } else if (fila["vence"] > limite) {
      problemas.push(
        `${nombre}: vence el ${fila["vence"]}, más de ${DIAS_MAXIMOS} días después de hoy (${entrada.hoy})`,
      );
    }
    if (ruta === undefined) continue;
    if (declaradas.has(ruta)) problemas.push(`${ruta}: está repetida en el registro`);
    declaradas.add(ruta);
    if (!entrada.existentes.has(ruta)) {
      problemas.push(`${ruta}: figura como pendiente pero esa página no existe; sacala`);
    } else if (entrada.cumplen.has(ruta)) {
      problemas.push(`${ruta}: ${entrada.yaCumple}`);
    }
  }

  for (const id of [...entrada.existentes].sort()) {
    if (entrada.cumplen.has(id) || declaradas.has(id)) continue;
    problemas.push(entrada.sinDeclarar(id));
  }

  const cuenta = registro["pendientes"].length;
  if (cuenta > entrada.topeMaximo) {
    problemas.push(
      `hay ${cuenta} pendientes y el máximo aceptado es ${entrada.topeMaximo}; el total solo baja`,
    );
  }
  return problemas;
}
