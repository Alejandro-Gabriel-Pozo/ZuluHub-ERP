import type { DatosDeLaEstadia, Estadia } from "../persistencia/repositorio-de-estadias";

/** Los datos de una estadía ya cargada, con la forma de los que se leen de la pantalla. */
export function datosDe(estadia: Estadia): DatosDeLaEstadia {
  return {
    titular: estadia.titular,
    telefono: estadia.telefono,
    email: estadia.email,
    documentoTipo: estadia.documentoTipo,
    documentoNumero: estadia.documentoNumero,
    adultos: estadia.adultos,
    menores: estadia.menores,
    importePactado: estadia.importePactado,
    nota: estadia.nota,
  };
}

/** Dos datos iguales (el importe ya viene en su forma canónica de dos decimales, tanto de la pantalla como de la base). */
export function mismosDatos(a: DatosDeLaEstadia, b: DatosDeLaEstadia): boolean {
  return (
    a.titular === b.titular &&
    a.telefono === b.telefono &&
    a.email === b.email &&
    a.documentoTipo === b.documentoTipo &&
    a.documentoNumero === b.documentoNumero &&
    a.adultos === b.adultos &&
    a.menores === b.menores &&
    a.importePactado === b.importePactado &&
    a.nota === b.nota
  );
}
