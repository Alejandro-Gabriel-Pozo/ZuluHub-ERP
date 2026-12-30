-- 0271_revertir: saca las versiones de rol propio que agregó la 0271.
-- FRENA (55000) si el permiso ya lo usó una persona: un rol propio con `consumos.anular` en una versión que no es de la migración (la creó alguien).
-- Se corre a mano, en UNA sola transacción y con el dueño de la base (evade RLS).
--
--     BEGIN;
--     \i migraciones/reversiones/0271_revertir_anular_consumo_de_habitacion.sql
--     COMMIT;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.migracion WHERE nombre = '0271_anular_consumo_de_habitacion.sql') THEN
    RAISE EXCEPTION '0271 no está aplicada' USING ERRCODE = '55000';
  END IF;
END
$$;

LOCK TABLE public.version_de_rol IN SHARE ROW EXCLUSIVE MODE;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.version_de_rol v
     WHERE 'consumos.anular' = ANY (v.acciones)
       AND v.creado_en IS DISTINCT FROM (SELECT m.aplicada_en FROM public.migracion m WHERE m.nombre = '0271_anular_consumo_de_habitacion.sql')
  ) THEN
    RAISE EXCEPTION 'hay roles propios con el permiso puesto por una persona: no se revierte sin decisión del dueño' USING ERRCODE = '55000';
  END IF;
END
$$;

-- El catálogo de versiones es de solo inserción: su disparador se apaga solo para este borrado (como en 0278). La de la migración se borra solo si sigue siendo la vigente y el rol vuelve
-- a la anterior; si después una persona le sacó el permiso, la historia queda.
ALTER TABLE public.version_de_rol DISABLE TRIGGER version_de_rol_solo_insercion;
DELETE FROM public.version_de_rol v
 WHERE v.creado_en = (SELECT m.aplicada_en FROM public.migracion m WHERE m.nombre = '0271_anular_consumo_de_habitacion.sql')
   AND 'consumos.anular' = ANY (v.acciones)
   AND NOT EXISTS (SELECT 1 FROM public.version_de_rol p
                    WHERE p.empresa_id = v.empresa_id AND p.rol_id = v.rol_id AND p.numero > v.numero);
ALTER TABLE public.version_de_rol ENABLE TRIGGER version_de_rol_solo_insercion;

DELETE FROM public.migracion WHERE nombre = '0271_anular_consumo_de_habitacion.sql';
