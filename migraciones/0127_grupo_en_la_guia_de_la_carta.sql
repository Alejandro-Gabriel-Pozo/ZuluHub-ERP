-- 0127_grupo_en_la_guia_de_la_carta: marca por GRUPO de elecciones «aparece en la guía de la carta» (`grupo_de_elecciones.aparece_en_la_guia`).
-- Aditiva y compatible hacia atrás: UNA columna `boolean NOT NULL DEFAULT false` y un CHECK que ninguna fila existente puede violar (todas nacen en false); no toca datos ni
-- cambia lo que ya se ve. El código anterior a esta migración no lee ni escribe la columna y sigue andando.
-- Decisión del dueño: 02/12/2026 («tiene que ser A»: la guía se arma solo con los grupos que el comerciante marca; antes se armaba por «la opción tiene descripción»).
--
-- Reglas (las de 0025 y 0126):
--  * Todo nace cerrado: un grupo nace SIN la marca (default false); solo se marca a propósito, con permiso y rastro (el caso de uso audita).
--  * Un grupo de TAMAÑO (clase VARIANTE) nunca aparece en la guía: lo impide un CHECK (`grupo_de_elecciones_guia_ck`), no solo el código. La clase no cambia después de crear el
--    grupo (disparador de 0025), así que el CHECK no se puede esquivar cambiando la clase.
--  * Privilegios por columna: la app puede ponerla al crear el grupo (la copia de opciones lleva la marca de la que copia) y cambiarla; el rol público la lee junto a las demás
--    columnas del grupo (la política por código de carta de 0044 no cambia). La versión y la fecha del grupo suben solas con cada cambio (disparador de 0025): es el control de
--    versión del caso de uso.
--  * Reversión aparte y revisada: `migraciones/reversiones/0127_revertir_grupo_en_la_guia_de_la_carta.sql` (frena si hay grupos marcados sin confirmación).
--  * DEPENDE de 0025 y 0044; se comprueba al empezar.

DO $$
BEGIN
  IF to_regclass('public.grupo_de_elecciones') IS NULL OR to_regclass('public.carta_publica') IS NULL THEN
    RAISE EXCEPTION 'la marca de la guía requiere 0025 y 0044 aplicadas antes (faltan el grupo de elecciones o la carta pública)'
      USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'grupo_de_elecciones' AND column_name = 'aparece_en_la_guia') THEN
    RAISE EXCEPTION 'la marca de la guía nace en 0127: grupo_de_elecciones.aparece_en_la_guia ya existe (alguien la creó a mano); hay que revisarla antes de migrar'
      USING ERRCODE = '55000';
  END IF;
END
$$;

ALTER TABLE grupo_de_elecciones ADD COLUMN aparece_en_la_guia boolean NOT NULL DEFAULT false;
ALTER TABLE grupo_de_elecciones ADD CONSTRAINT grupo_de_elecciones_guia_ck CHECK (NOT aparece_en_la_guia OR clase <> 'VARIANTE');

GRANT INSERT (aparece_en_la_guia) ON grupo_de_elecciones TO pedernal_app;
GRANT UPDATE (aparece_en_la_guia) ON grupo_de_elecciones TO pedernal_app;
GRANT SELECT (aparece_en_la_guia) ON grupo_de_elecciones TO pedernal_publico;
