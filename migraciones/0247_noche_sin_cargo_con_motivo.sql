-- 0247_noche_sin_cargo_con_motivo: ninguna noche queda en $ 0 sin que alguien haya dado la cortesía. `renglon_gratis_con_motivo_ck` (0227) mira renglón por renglón y deja pasar el concepto INCLUIDO en
-- cero; quitando lo cobrado, la noche entera quedaba gratis sin motivo (hallazgo de Auditoría). La regla es de la NOCHE, así que va en un disparador DIFERIDO AL COMMIT: dentro de la transacción se puede
-- anular y volver a cargar en cualquier orden.
--
-- La noche está bien si no tiene renglones vigentes («sin precio»), si alguno cobra, o si alguno lleva motivo de cortesía. El disparador toma la estadía antes de mirar: dos escrituras a la vez sobre la
-- misma estadía se turnan y la segunda ve lo de la primera (la aplicación ya la tiene tomada). Sin SECURITY DEFINER: lee con la RLS de quien escribe.
--
-- FRENA (55000) si ya hay noches así: no se corrigen solas. No cambia datos. Reversión: `migraciones/reversiones/0247_revertir_noche_sin_cargo_con_motivo.sql`. DEPENDE de 0213.

DO $$
BEGIN
  IF to_regclass('public.renglon_pactado') IS NULL THEN
    RAISE EXCEPTION '0247 necesita los renglones pactados (0213) aplicados antes' USING ERRCODE = '55000';
  END IF;
  IF to_regprocedure('public.renglon_noche_sin_cargo_verificar()') IS NOT NULL THEN
    RAISE EXCEPTION '0247 ya está aplicada' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.renglon_pactado r
     WHERE r.estado = 'VIGENTE'
     GROUP BY r.empresa_id, r.estadia_id, r.noche
    HAVING bool_and(r.importe = 0 AND r.motivo_de_cortesia IS NULL)
  ) THEN
    RAISE EXCEPTION '0247 no se aplica: ya hay noches en cero sin motivo de cortesía; decide el dueño cómo se corrigen' USING ERRCODE = '55000';
  END IF;
END
$$;

CREATE FUNCTION renglon_noche_sin_cargo_verificar() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp AS
$$
BEGIN
  PERFORM 1 FROM public.estadia e WHERE e.id = NEW.estadia_id AND e.empresa_id = NEW.empresa_id FOR NO KEY UPDATE;
  IF EXISTS (
    SELECT 1 FROM public.renglon_pactado r
     WHERE r.empresa_id = NEW.empresa_id AND r.estadia_id = NEW.estadia_id AND r.noche = NEW.noche AND r.estado = 'VIGENTE'
    HAVING bool_and(r.importe = 0 AND r.motivo_de_cortesia IS NULL)
  ) THEN
    RAISE EXCEPTION 'una noche en cero necesita el motivo de la cortesía' USING ERRCODE = '23514', CONSTRAINT = TG_NAME;
  END IF;
  RETURN NULL;
END
$$;

CREATE CONSTRAINT TRIGGER renglon_noche_sin_cargo AFTER INSERT OR UPDATE ON renglon_pactado
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION renglon_noche_sin_cargo_verificar();
