-- 0210_revertir_nota_de_credito_sobre_factura_cargada: deja la base como estaba con 0209. FRENA (55000) si hay filas de `nota_de_credito_aplicada_a_cuenta` que citan una factura: son registros de lo que una nota
-- asentó en la cuenta de un cliente, y no se descartan sin decisión del dueño (avisarle antes de correrla). Con datos, revertir es DESTRUCTIVO y no se hace.
-- Se corre a mano, revisado, en UNA sola transacción y con el dueño de la base (evade RLS: sin eso el conteo no vería las filas de las empresas). El ejecutor de migraciones no la aplica.
-- Repetirla con la migración ya revertida avisa (55000) y no cambia nada.
--
--     BEGIN;
--     \i migraciones/reversiones/0210_revertir_nota_de_credito_sobre_factura_cargada.sql
--     COMMIT;
--
-- No usa CASCADE. Borra solo la fila de 0210 del registro `migracion` para poder volver a aplicarla.
DO $$
DECLARE
  v_filas bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'nota_de_credito_aplicada_a_cuenta' AND column_name = 'factura_id') THEN
    RAISE EXCEPTION '0210 no está aplicada (nota_de_credito_aplicada_a_cuenta.factura_id no existe)' USING ERRCODE = '55000';
  END IF;
  SELECT count(*) INTO v_filas FROM public.nota_de_credito_aplicada_a_cuenta WHERE factura_id IS NOT NULL;
  IF v_filas > 0 THEN
    RAISE EXCEPTION 'hay notas de crédito aplicadas sobre facturas cargadas (% filas): no se revierte sin decisión del dueño', v_filas USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TRIGGER IF EXISTS nota_aplicada_factura_validar ON public.nota_de_credito_aplicada_a_cuenta;
DROP FUNCTION IF EXISTS public.nota_aplicada_factura_validar();
DROP INDEX IF EXISTS public.nota_aplicada_factura_idx;
ALTER TABLE public.nota_de_credito_aplicada_a_cuenta DROP CONSTRAINT IF EXISTS nota_aplicada_forma_ck;
ALTER TABLE public.nota_de_credito_aplicada_a_cuenta ADD CONSTRAINT nota_aplicada_forma_ck CHECK (
  (resultado = 'APLICADA' AND asignado > 0 AND ticket_id IS NOT NULL AND motivo_sin_efecto IS NULL
     AND (imputado > 0) = (asiento_id IS NOT NULL) AND (excedente > 0) = (excedente_asiento_id IS NOT NULL))
  OR
  (resultado = 'SIN_EFECTO' AND asignado = 0 AND asiento_id IS NULL AND excedente_asiento_id IS NULL AND motivo_sin_efecto IS NOT NULL)
);
ALTER TABLE public.nota_de_credito_aplicada_a_cuenta DROP CONSTRAINT IF EXISTS nota_aplicada_factura_fkey;
REVOKE INSERT (factura_id) ON public.nota_de_credito_aplicada_a_cuenta FROM pedernal_app;
ALTER TABLE public.nota_de_credito_aplicada_a_cuenta DROP COLUMN factura_id;
DELETE FROM public.migracion WHERE nombre = '0210_nota_de_credito_sobre_factura_cargada.sql';
