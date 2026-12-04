-- 0131_tope_de_textos_4000: el vocabulario de una marca admite hasta 4000 textos (antes 2000, migración 0041; DEC-COM-034).
--
-- Por qué: el catálogo de textos del código ya llegó al margen del tope de 0041 (1800 de 2000) y varias etapas siguen sumando textos; el tope no puede
-- esperar a la migración de una etapa. La regla de cada clave y de cada texto NO cambia: sigue siendo `vocabulario_valido` (0007), validada por tramos de 500.
-- Solo cambia el máximo de claves por vocabulario. La restricción `version_de_marca_vocabulario_ck` ya llama a esta función, así que no se toca.
-- No cambia ninguna fila: un vocabulario válido hoy lo sigue siendo. Reversión: migraciones/reversiones/.
CREATE OR REPLACE FUNCTION vocabulario_valido_ampliado(v jsonb) RETURNS boolean LANGUAGE sql IMMUTABLE
  SET search_path = pg_catalog, public, pg_temp AS
$$
  SELECT CASE
    WHEN v IS NULL OR jsonb_typeof(v) <> 'object' THEN false
    ELSE (SELECT count(*) FROM jsonb_object_keys(v)) <= 4000
         AND coalesce((
           SELECT bool_and(public.vocabulario_valido(tramos.tramo))
             FROM (
               SELECT jsonb_object_agg(numeradas.clave, numeradas.texto) AS tramo
                 FROM (
                   SELECT e.key AS clave, e.value AS texto, row_number() OVER (ORDER BY e.key) / 500 AS grupo
                     FROM jsonb_each(v) AS e
                 ) AS numeradas
                GROUP BY numeradas.grupo
             ) AS tramos
         ), true)
  END
$$;
