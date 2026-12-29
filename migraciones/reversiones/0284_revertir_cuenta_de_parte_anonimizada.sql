-- Reversión de 0284: borra los tres disparadores y la función. No toca datos. Se puede repetir.
DROP TRIGGER IF EXISTS _0_parte_anonimizada_cuenta ON cuenta_bancaria_del_proveedor;
DROP TRIGGER IF EXISTS _0_parte_anonimizada_confirmacion ON confirmacion_de_cuenta;
DROP TRIGGER IF EXISTS _0_parte_anonimizada_problema ON problema_de_cuenta;
DROP FUNCTION IF EXISTS cuenta_de_parte_anonimizada_rechaza_alta();
DELETE FROM migracion WHERE nombre = '0284_cuenta_de_parte_anonimizada.sql';
