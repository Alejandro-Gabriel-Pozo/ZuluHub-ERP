import { aliasDeCuentaDesdeTexto, cbuDesdeTexto } from "../../../primitivas/banco/cbu";
import { emailDeContactoDesdeTexto } from "../../../primitivas/contacto/email";
import { telefonoDesdeTexto } from "../../../primitivas/contacto/telefono";
import { webDesdeTexto } from "../../../primitivas/contacto/web";
import { cuitDesdeTexto } from "../../../primitivas/identificacion-fiscal/cuit";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { nombreODenominacionDesdeTexto } from "../../../primitivas/texto/nombre-o-razon-social";
import {
  datoDePlantillaDesdeTexto,
  direccionDePlantillaDesdeTexto,
  tipoDeCuentaDesdeTexto,
} from "../../../primitivas/texto/textos-de-presupuesto";

/**
 * Lo que se escribe en la PLANTILLA del documento, llevado a su forma canónica. Obligatorios: razón social, CUIT, firmante y cargo (y la imagen de la firma, que va aparte); lo demás es
 * optativo y vacío es «no hay». Puro: sin base, reloj ni azar.
 */
export type EntradaDeDatosDePlantilla = Readonly<{
  razonSocial: string;
  cuit: string;
  banco: string;
  tipoDeCuenta: string;
  cbu: string;
  alias: string;
  telefono: string;
  correo: string;
  web: string;
  direccion: string;
  firmante: string;
  cargo: string;
}>;

export type DatosDePlantilla = Readonly<{
  razonSocial: string;
  cuit: string;
  banco: string | null;
  tipoDeCuenta: string | null;
  cbu: string | null;
  alias: string | null;
  telefono: string | null;
  correo: string | null;
  web: string | null;
  direccion: string | null;
  firmante: string;
  cargo: string;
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
    razonSocial: exigido(e.razonSocial, nombreODenominacionDesdeTexto),
    cuit: exigido(e.cuit.trim(), cuitDesdeTexto),
    banco: optativo(e.banco, datoDePlantillaDesdeTexto),
    tipoDeCuenta: optativo(e.tipoDeCuenta, tipoDeCuentaDesdeTexto),
    cbu: optativo(e.cbu, cbuDesdeTexto),
    alias: optativo(e.alias, aliasDeCuentaDesdeTexto),
    telefono: optativo(e.telefono, telefonoDesdeTexto),
    correo: optativo(e.correo, emailDeContactoDesdeTexto),
    web: optativo(e.web, webDesdeTexto),
    direccion: optativo(e.direccion, direccionDePlantillaDesdeTexto),
    firmante: exigido(e.firmante, datoDePlantillaDesdeTexto),
    cargo: exigido(e.cargo, datoDePlantillaDesdeTexto),
  };
  return malo ? err("TEXTO_INVALIDO") : ok(datos);
}
