import { aliasDeCuentaDesdeTexto, cbuDesdeTexto } from "../../../primitivas/banco/cbu";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { nombreODenominacionDesdeTexto } from "../../../primitivas/texto/nombre-o-razon-social";
import {
  datoDePlantillaDesdeTexto,
  tipoDeCuentaDesdeTexto,
} from "../../../primitivas/texto/textos-de-presupuesto";

/**
 * Lo que se escribe en la PLANTILLA del documento, llevado a su forma canónica: solo lo que no existe en otro lugar (DEC-VEN-126). Obligatorios: firmante y cargo (y la imagen de la firma, que va
 * aparte); la cuenta bancaria y su titular son optativos y vacío es «no hay». Puro: sin base, reloj ni azar.
 */
export type EntradaDeDatosDePlantilla = Readonly<{
  banco: string;
  tipoDeCuenta: string;
  cbu: string;
  alias: string;
  firmante: string;
  cargo: string;
  titular: string;
}>;

export type DatosDePlantilla = Readonly<{
  banco: string | null;
  tipoDeCuenta: string | null;
  cbu: string | null;
  alias: string | null;
  firmante: string;
  cargo: string;
  titular: string | null;
}>;

export type ErrorDePlantilla = "TEXTO_INVALIDO";

type Lector = (texto: string) => Resultado<string, unknown>;

export function datosDePlantillaDesdeEntrada(
  e: EntradaDeDatosDePlantilla,
): Resultado<DatosDePlantilla, ErrorDePlantilla> {
  let malo = false;
  const exigido = (texto: string, leer: Lector): string => {
    const leido = leer(texto);
    if (leido.ok) return leido.valor;
    malo = true;
    return "";
  };
  const optativo = (texto: string, leer: Lector): string | null =>
    texto.trim() === "" ? null : exigido(texto, leer);
  const datos: DatosDePlantilla = {
    banco: optativo(e.banco, datoDePlantillaDesdeTexto),
    tipoDeCuenta: optativo(e.tipoDeCuenta, tipoDeCuentaDesdeTexto),
    cbu: optativo(e.cbu, cbuDesdeTexto),
    alias: optativo(e.alias, aliasDeCuentaDesdeTexto),
    firmante: exigido(e.firmante, datoDePlantillaDesdeTexto),
    cargo: exigido(e.cargo, datoDePlantillaDesdeTexto),
    titular: optativo(e.titular, nombreODenominacionDesdeTexto),
  };
  return malo ? err("TEXTO_INVALIDO") : ok(datos);
}
