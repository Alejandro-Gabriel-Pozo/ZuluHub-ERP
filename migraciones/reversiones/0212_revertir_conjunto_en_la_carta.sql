-- 0212_revertir_conjunto_en_la_carta: quita la tabla del interruptor «Sale en la carta» de las promociones, las políticas y los privilegios que 0212 dio al rol público sobre el contenido de los combos.
-- FRENA (55000) si hay alguna fila: son decisiones del dueño sobre su carta y no se descartan sin su decisión (avisarle antes de correrla). Se corre en UNA sola transacción, con el dueño de la base
-- ORDEN: se revierte ANTES que 0181, 0043 y 0044 (sus políticas del rol público miran `carta_publica` y las tablas de los combos).
-- (evade RLS: sin eso el conteo no vería las filas de las empresas y la reversión pasaría con datos). Repetirla con la migración ya revertida avisa (55000) y no cambia nada.
--
--     BEGIN;
--     \i migraciones/reversiones/0212_revertir_conjunto_en_la_carta.sql
--     COMMIT;
--
-- No usa CASCADE. Borra solo la fila de 0212 del registro `migracion` para poder volver a aplicarla.
DO $$
DECLARE
  v_filas bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.conjunto_en_la_carta') IS NULL THEN
    RAISE EXCEPTION '0212 no está aplicada (la tabla conjunto_en_la_carta no existe)' USING ERRCODE = '55000';
  END IF;
  SELECT count(*) INTO v_filas FROM public.conjunto_en_la_carta;
  IF v_filas > 0 THEN
    RAISE EXCEPTION 'hay % promociones con su decisión de carta: no se revierte sin decisión del dueño', v_filas USING ERRCODE = '55000';
  END IF;
END
$$;

DROP POLICY candidato_de_componente_publico_de_carta ON public.candidato_de_componente;
DROP POLICY componente_de_conjunto_publico_de_carta ON public.componente_de_conjunto;
DROP POLICY version_de_conjunto_publico_de_carta ON public.version_de_conjunto;
DROP POLICY conjunto_publico_de_carta ON public.producto;
REVOKE SELECT (empresa_id, version_id, posicion, producto_id) ON public.candidato_de_componente FROM pedernal_publico;
REVOKE SELECT (empresa_id, version_id, posicion, tipo, producto_id, seccion_de_carta_id, candidatos) ON public.componente_de_conjunto FROM pedernal_publico;
REVOKE SELECT (id, empresa_id, producto_id, numero) ON public.version_de_conjunto FROM pedernal_publico;
DROP TABLE public.conjunto_en_la_carta;
DROP FUNCTION public.conjunto_en_la_carta_validar();

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0212_conjunto_en_la_carta.sql';
  END IF;
END
$$;
