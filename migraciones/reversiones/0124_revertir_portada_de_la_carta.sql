-- 0124_revertir_portada_de_la_carta: quita la imagen de portada de la carta. FRENA (no cambia nada) si alguna carta tiene portada cargada: quitarla borraría imágenes elegidas. Sin portadas, quita el disparador y su función, la restricción y las cinco
-- columnas (y con ellas sus permisos). Revertir el código y la base juntos. Se corre a mano, revisada, en una sola transacción. No usa CASCADE. Se puede repetir. Borra la fila de 0124 del registro `migracion`.
--
--     BEGIN;
--     \i migraciones/reversiones/0124_revertir_portada_de_la_carta.sql
--     COMMIT;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'carta_publica' AND column_name = 'portada_id_publico'
  ) THEN
    IF EXISTS (SELECT 1 FROM public.carta_publica WHERE portada_id_publico IS NOT NULL) THEN
      RAISE EXCEPTION 'hay cartas con portada cargada: revertir borraría esas imágenes; quitá antes las portadas' USING ERRCODE = '55000';
    END IF;
  END IF;
END
$$;

DROP TRIGGER IF EXISTS carta_publica_portada_declarada ON carta_publica;
DROP FUNCTION IF EXISTS carta_publica_portada_declarada();
ALTER TABLE carta_publica DROP CONSTRAINT IF EXISTS carta_publica_portada_ck;
ALTER TABLE carta_publica
  DROP COLUMN IF EXISTS portada_proveedor,
  DROP COLUMN IF EXISTS portada_cuenta,
  DROP COLUMN IF EXISTS portada_id_publico,
  DROP COLUMN IF EXISTS portada_version,
  DROP COLUMN IF EXISTS portada_extension;

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0124_portada_de_la_carta.sql';
  END IF;
END
$$;
