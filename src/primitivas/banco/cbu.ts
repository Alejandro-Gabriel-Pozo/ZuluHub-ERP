import { err, ok, type Resultado } from "../resultado/resultado";

/**
 * FICHA DEL DATO: CBU y ALIAS de una cuenta bancaria (la que se imprime para que un cliente transfiera). CBU: 22 dígitos en dos bloques (8: banco, sucursal y verificador; 14: cuenta y
 * verificador), cada verificador con los pesos 3, 9, 7, 1 (norma del BCRA). Alias: 6 a 20 letras, dígitos, punto o guion. Forma canónica: CBU solo dígitos; alias como se escribió, sin blancos en
 * los extremos. La base repite la forma (no los verificadores).
 * Previene: un CBU mal tipeado impreso en un documento, que manda el pago a otra parte o lo hace rebotar.
 */
export const LARGO_DE_CBU = 22;
const PRIMER_BLOQUE = 8;
const FORMA_DE_CBU = new RegExp(`^[0-9]{${LARGO_DE_CBU}}$`);
const FORMA_DE_ALIAS = /^[A-Za-z0-9.-]{6,20}$/;
/** De derecha a izquierda: el último dígito pesa 3, y así 1, 7, 9 y vuelve. */
const PESOS_DESDE_EL_FINAL = [3, 1, 7, 9] as const;

/** El verificador de un bloque, calculado sobre sus dígitos sin el último. */
export function digitoVerificadorDeBloque(digitos: string): number {
  let suma = 0;
  for (let i = 0; i < digitos.length; i++) {
    suma += (PESOS_DESDE_EL_FINAL[(digitos.length - 1 - i) % 4] ?? 0) * Number(digitos[i]);
  }
  return (10 - (suma % 10)) % 10;
}

const bloqueValido = (bloque: string): boolean =>
  digitoVerificadorDeBloque(bloque.slice(0, -1)) === Number(bloque.slice(-1));

export function cbuDesdeTexto(texto: string): Resultado<string, "CBU_INVALIDO"> {
  const limpio = texto.trim();
  if (!FORMA_DE_CBU.test(limpio)) return err("CBU_INVALIDO");
  if (!bloqueValido(limpio.slice(0, PRIMER_BLOQUE)) || !bloqueValido(limpio.slice(PRIMER_BLOQUE))) {
    return err("CBU_INVALIDO");
  }
  return ok(limpio);
}

export function aliasDeCuentaDesdeTexto(texto: string): Resultado<string, "ALIAS_INVALIDO"> {
  const limpio = texto.trim();
  return FORMA_DE_ALIAS.test(limpio) ? ok(limpio) : err("ALIAS_INVALIDO");
}
