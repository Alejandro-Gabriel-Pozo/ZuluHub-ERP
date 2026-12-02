-- 0125_revertir_redes_de_la_carta: quita las redes de la carta. FRENA (no cambia nada) si alguna carta tiene una red cargada: quitarla borraría enlaces elegidos. Sin redes, quita las cuatro restricciones, las
-- cuatro columnas (y con ellas sus permisos) y la función. Revertir el código y la base juntos. Se corre a mano, revisada, en una sola transacción. No usa CASCADE. Se puede repetir. Borra la fila de 0125 del registro `migracion`.
--
--     BEGIN;
--     \i migraciones/reversiones/0125_revertir_redes_de_la_carta.sql
--     COMMIT;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'carta_publica' AND column_name = 'red_instagram'
  ) THEN
    IF EXISTS (
      SELECT 1 FROM public.carta_publica
       WHERE red_instagram IS NOT NULL OR red_whatsapp IS NOT NULL OR red_ubicacion IS NOT NULL OR red_facebook IS NOT NULL
    ) THEN
      RAISE EXCEPTION 'hay cartas con redes cargadas: revertir borraría esos enlaces; quitá antes las redes' USING ERRCODE = '55000';
    END IF;
  END IF;
END
$$;

ALTER TABLE carta_publica DROP CONSTRAINT IF EXISTS carta_publica_red_instagram_ck;
ALTER TABLE carta_publica DROP CONSTRAINT IF EXISTS carta_publica_red_whatsapp_ck;
ALTER TABLE carta_publica DROP CONSTRAINT IF EXISTS carta_publica_red_ubicacion_ck;
ALTER TABLE carta_publica DROP CONSTRAINT IF EXISTS carta_publica_red_facebook_ck;
ALTER TABLE carta_publica
  DROP COLUMN IF EXISTS red_instagram,
  DROP COLUMN IF EXISTS red_whatsapp,
  DROP COLUMN IF EXISTS red_ubicacion,
  DROP COLUMN IF EXISTS red_facebook;
DROP FUNCTION IF EXISTS red_de_carta_valida(text, text);

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0125_redes_de_la_carta.sql';
  END IF;
END
$$;
