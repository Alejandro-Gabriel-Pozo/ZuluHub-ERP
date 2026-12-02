import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { descripcionDeOpcionDesdeTexto } from "../../../primitivas/texto/descripcion-de-opcion";
import { claveDeNombre } from "../../../primitivas/texto/nombre-de-producto";
import { nombreDeEleccionDesdeTexto } from "../../../primitivas/texto/nombre-de-eleccion";

/**
 * La ficha de una opción por empresa (0126): el texto breve que el cliente lee de una opción («Rosa: tomate y crema»). Funciones PURAS, sin base ni reloj: la validación del alta
 * y la regla de cuándo una ficha corresponde a una opción (UNA sola vez: el caso de uso la usa para vincular y la base la repite con el disparador `opcion_ficha_coincide`).
 * La ficha se identifica por el GRUPO («Salsa») y el NOMBRE de la opción («Rosa»), comparados por clave; eso no cambia nunca: solo se reescribe la descripción o se desactiva.
 */
export type ErrorDeFichaDeOpcion =
  "NOMBRE_DE_GRUPO_INVALIDO" | "NOMBRE_DE_OPCION_INVALIDO" | "DESCRIPCION_DE_OPCION_INVALIDA";

export type FichaValida = Readonly<{
  grupoClave: string;
  nombre: string;
  nombreClave: string;
  descripcion: string;
}>;

/** Valida el pedido de una ficha nueva: el grupo y el nombre con la regla de los nombres de elección, la descripción con la suya. */
export function validarFichaDeOpcion(
  entrada: Readonly<{ grupo: string; nombre: string; descripcion: string }>,
): Resultado<FichaValida, ErrorDeFichaDeOpcion> {
  const grupo = nombreDeEleccionDesdeTexto(entrada.grupo);
  if (!grupo.ok) return err("NOMBRE_DE_GRUPO_INVALIDO");
  const nombre = nombreDeEleccionDesdeTexto(entrada.nombre);
  if (!nombre.ok) return err("NOMBRE_DE_OPCION_INVALIDO");
  const descripcion = descripcionDeOpcionDesdeTexto(entrada.descripcion);
  if (!descripcion.ok) return err("DESCRIPCION_DE_OPCION_INVALIDA");
  return ok({
    grupoClave: claveDeNombre(grupo.valor),
    nombre: nombre.valor,
    nombreClave: claveDeNombre(nombre.valor),
    descripcion: descripcion.valor,
  });
}

/** Valida solo la descripción (editar una ficha ya creada). */
export function validarDescripcionDeOpcion(
  texto: string,
): Resultado<string, "DESCRIPCION_DE_OPCION_INVALIDA"> {
  const descripcion = descripcionDeOpcionDesdeTexto(texto);
  return descripcion.ok ? ok(descripcion.valor) : err("DESCRIPCION_DE_OPCION_INVALIDA");
}

/** ¿La ficha corresponde a esta opción? Mismo grupo y mismo nombre, comparados por clave. Es la regla que la base repite. */
export function laFichaCorrespondeALaOpcion(
  ficha: Readonly<{ grupoClave: string; nombreClave: string }>,
  opcion: Readonly<{ grupoClave: string; nombreClave: string }>,
): boolean {
  return ficha.grupoClave === opcion.grupoClave && ficha.nombreClave === opcion.nombreClave;
}
