import type { ImporteJson } from "../../../primitivas/dinero/importe";
import type { Linea } from "../../ventas/publico";
import type { EstadoDeMesa } from "../dominio/estado-de-mesa";

/** Lo que devuelve la consulta de la ficha de una mesa (SAL-B; SAL-E2 suma el paso de cada línea y las hijas ya cobradas). Los tipos viven acá para que `consultas.ts` no pase del tope de líneas. */
export type LineaDeLaFicha = Readonly<{
  lineaId: string;
  posicion: number;
  descripcion: string;
  varianteNombre: string | null;
  cantidad: string;
  precioUnitario: string;
  /** El paso de la cantidad congelado en la línea (para repartir por unidades al dividir). */
  pasoDeCantidad: string;
  importe: string;
  /** La nota libre para la cocina del plato («sin cebolla»); `null` si no tiene. */
  nota: string | null;
  /** El importe de una línea compartida entre cuentas («Compartido»). */
  compartida: boolean;
  /** Plato compartido con otra parte en pie: anular esta no toca el plato y no se pregunta qué pasó con él. */
  quedaOtraParte: boolean;
  /** Estado de comanda: lo que falta enviar, lo que espera y lo enviado con su número de envío. */
  comanda: "PARA_ENVIAR" | "ESPERA" | "ENVIADA";
  numeroDeEnvio: number | null;
  /** El envío en que salió el ítem (para reimprimir su papel); `null` si todavía no se envió. */
  envioId: string | null;
  /** «De la mesa N»: el número de la mesa de la que vino el ítem por una unión. */
  deLaMesa: number | null;
}>;

/** Una línea vigente como la muestra la ficha: lo de la cuenta más lo de su comanda (`comanda` sin fila: todavía no salió). */
export function armarLineaDeLaFicha(
  l: Linea,
  datos: Readonly<{
    comanda:
      | Readonly<{
          envioId: string | null;
          salida: string | null;
          nota: string | null;
          numeroDeEnvio: number | null;
        }>
      | undefined;
    importe: string;
    quedaOtraParte: boolean;
    deLaMesa: number | null;
  }>,
): LineaDeLaFicha {
  const f = datos.comanda;
  const enviada = f?.envioId !== undefined && f.envioId !== null;
  return {
    lineaId: l.id,
    posicion: l.posicion,
    descripcion: l.descripcion,
    varianteNombre: l.varianteNombre,
    cantidad: l.cantidad,
    precioUnitario: l.precioUnitario,
    pasoDeCantidad: l.pasoDeCantidad,
    importe: datos.importe,
    nota: f?.nota ?? null,
    compartida: l.importeFijo !== null,
    quedaOtraParte: datos.quedaOtraParte,
    comanda: enviada ? "ENVIADA" : (f?.salida ?? "AHORA") === "DESPUES" ? "ESPERA" : "PARA_ENVIAR",
    numeroDeEnvio: f?.numeroDeEnvio ?? null,
    envioId: f?.envioId ?? null,
    deLaMesa: datos.deLaMesa,
  };
}

export type CuentaDeLaFicha = Readonly<{
  cuentaId: string;
  /** Número de la parte («Cuenta 2») si es una cuenta hija de una división. */
  parte: number | null;
  /** Una cuenta hija ya cobrada (cerrada): se muestra «Cobrada» y no se vuelve a cobrar; una cuenta de mesa o una hija abierta es `false`. */
  cobrada: boolean;
  total: ImporteJson;
  lineas: readonly LineaDeLaFicha[];
}>;

export type FichaDeMesa = Readonly<{
  mesaId: string;
  numero: number;
  estado: EstadoDeMesa;
  unidaAMesa: number | null;
  cuentas: readonly CuentaDeLaFicha[];
  /** La cuenta de la mesa dividida (la de «Toda la mesa»); `null` si no está dividida. */
  cuentaDeLaDivision: string | null;
  /** Las sillas de la mesa (1 a 40); `null` = sin cargar. */
  sillas: number | null;
  /** Los comensales de la cuenta de la mesa y las sillas con que se abrió; `null` si no hay cuenta o es anterior a la 0128 (se carga al corregir). */
  ocupacion: Readonly<{
    comensales: number;
    sillas: number | null;
    excedeLasSillas: boolean;
    version: number;
  }> | null;
}>;
