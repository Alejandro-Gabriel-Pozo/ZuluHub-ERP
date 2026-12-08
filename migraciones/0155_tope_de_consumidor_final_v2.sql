-- 0155: tope de consumidor final, versión 2 (PR-VFCP-TOPE-V2, DEC-FIS-002). La RG 5866/2026, art. 1 inc. f (BO 29/06/2026), reemplaza el texto de la RG 5700/2025 desde el 01/07/2026 y deja el MISMO monto: $ 10.000.000.
--
--   1. Relaja `tope_de_consumidor_final_origen_ck`: la fila sin persona (sembrada por migración) pasa de «solo el número 1» a «solo los números 1 y 2». Mismo nombre y mismo criterio, cerrado a esos dos números: toda otra fila sigue
--      exigiendo quién (el actor de la sesión, que la política de plataforma verifica) y por qué.
--   2. Siembra la versión 2: $ 10.000.000 (1.000.000.000 centavos), ARS, desde el 01/07/2026, norma «RG 5866/2026 art. 1 inc. f» (sin coma: la lista de permitidos de la norma no la admite). No se carga por consola porque la carga de una persona
--      no puede ser retroactiva y esta rige desde una fecha pasada; la fila sembrada (sin persona) está exenta de ese control, como la versión 1.
--
-- La versión 1 NO se toca (la tabla es de solo inserción): «vigente a F» es el mayor número con `vigente_desde <= F`, así que una fecha hasta el 30/06/2026 resuelve a la v1 y desde el 01/07/2026 a la v2. Ningún comprobante ya emitido cambia (mismo monto).
-- Idempotente: solo siembra si existe la versión 1 y todavía no existe la 2; sin versión 1 no hace nada y el emisor sigue FALLANDO CERRADO por falta de tope.
-- Reversible: ver `reversiones/0155_revertir_tope_de_consumidor_final_v2.sql` (en una base con clientes, la v2 se anula desde la consola con la fila espejo).

ALTER TABLE tope_de_consumidor_final DROP CONSTRAINT tope_de_consumidor_final_origen_ck;
ALTER TABLE tope_de_consumidor_final ADD CONSTRAINT tope_de_consumidor_final_origen_ck CHECK (
  (numero IN (1, 2) AND cargado_por IS NULL AND motivo IS NULL)
  OR (cargado_por IS NOT NULL AND cargado_por <> '' AND motivo IS NOT NULL)
);

INSERT INTO tope_de_consumidor_final (numero, importe_en_centavos, moneda, vigente_desde, norma)
  SELECT 2, 1000000000, 'ARS', DATE '2026-07-01', 'RG 5866/2026 art. 1 inc. f'
  WHERE EXISTS (SELECT 1 FROM tope_de_consumidor_final WHERE numero = 1)
    AND NOT EXISTS (SELECT 1 FROM tope_de_consumidor_final WHERE numero = 2);
