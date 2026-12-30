-- 0300_origen_estadia: la factura del alojamiento de una estadía (PR 1; dueño, 25/12/2026, vía Padre). Suma DOS tipos de origen de comprobante, `ESTADIA` y `REEMISION_DE_ESTADIA`: el origen es lo que identifica a la factura
-- (`comprobante_identidad_uk`: una sola viva por origen, emisor y clase) y por eso la estadía necesita el suyo; reusar uno de tickets mentiría de dónde nace.
--
-- Reglas de esta migración (las mismas de 0001 a 0252):
--  * Es ADITIVA y compatible hacia atrás: la lista admitida es un SUPERCONJUNTO de la de 0029; no toca filas, índices ni `comprobante_identidad_uk`.
--  * Su reversión es un script aparte que falla cerrado SIN borrar si ya hay facturas de estadía: `migraciones/reversiones/0300_revertir_origen_estadia.sql`. El ejecutor no la aplica.
--  * Se aplica una sola vez.
--  * `REEMISION_DE_ESTADIA` hace falta desde ya (como `REEMISION_DE_TICKET`, D-F-2): repetir un origen devuelve el comprobante que ya tiene EN CUALQUIER ESTADO, también uno que ARCA rechazó. Sin otro origen,
--    una estadía con la factura rechazada no se podría facturar nunca más.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'comprobante_origen_tipo_ck' AND conrelid = to_regclass('public.comprobante')
  ) THEN
    RAISE EXCEPTION '0300 necesita 0029 aplicada antes (comprobante_origen_tipo_ck)' USING ERRCODE = '55000';
  END IF;
  IF (SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'comprobante_origen_tipo_ck' AND conrelid = to_regclass('public.comprobante')) LIKE '%ESTADIA%' THEN
    RAISE EXCEPTION '0300 ya está aplicada o alguien cambió la lista a mano: revisar antes de migrar' USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE comprobante DROP CONSTRAINT comprobante_origen_tipo_ck;
ALTER TABLE comprobante ADD CONSTRAINT comprobante_origen_tipo_ck CHECK (origen_tipo IN
  ('MANUAL', 'EJEMPLAR_DE_TICKET', 'REEMISION_DE_TICKET', 'PROPINA_DE_TICKET', 'CORRECCION_DE_TICKET', 'SUSCRIPCION', 'ESTADIA', 'REEMISION_DE_ESTADIA'));
