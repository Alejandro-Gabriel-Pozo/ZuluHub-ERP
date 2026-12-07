-- 0150_revertir_invitacion_con_sucursal_activa: deshace 0150 (AUD-PERM-1, H8): borra la política de lectura `sucursal_invitado_leer` y restaura las dos políticas de la asignación del invitado tal como
-- quedaron en 0002 (sin exigir que la sucursal esté activa). No toca ningún dato. Se puede repetir sin que cambie nada.
-- Ojo: con la reversión, el código nuevo de `aceptar-invitacion.ts` ya no puede leer las sucursales de la invitación (devuelve «ninguna activa») y rechazaría las invitaciones con sucursales: se revierte el código a la vez.
-- No la aplica el ejecutor: se corre a mano, revisada, en una sola transacción y con el rol dueño de la base:
--
--     BEGIN;
--     \i migraciones/reversiones/0150_revertir_invitacion_con_sucursal_activa.sql
--     COMMIT;

DROP POLICY IF EXISTS sucursal_invitado_leer ON sucursal;

DROP POLICY IF EXISTS asignacion_sucursal_invitado_alta ON asignacion_sucursal;
CREATE POLICY asignacion_sucursal_invitado_alta ON asignacion_sucursal FOR INSERT TO pedernal_app
  WITH CHECK (
    invitacion_aceptada_en((SELECT app_token_invitacion()), empresa_id, persona_id, NULL)
    AND invitacion_opera_en((SELECT app_token_invitacion()), empresa_id)
    AND EXISTS (
      SELECT 1
      FROM invitacion_sucursal s
      JOIN invitacion_empresa ie ON ie.invitacion_id = s.invitacion_id AND ie.empresa_id = s.empresa_id
      WHERE ie.token_hash = (SELECT app_token_invitacion())
        AND s.empresa_id = asignacion_sucursal.empresa_id
        AND s.sucursal_id = asignacion_sucursal.sucursal_id
    )
  );

DROP POLICY IF EXISTS asignacion_sucursal_invitado_reactivar ON asignacion_sucursal;
CREATE POLICY asignacion_sucursal_invitado_reactivar ON asignacion_sucursal FOR UPDATE TO pedernal_app
  USING (NOT activa AND invitacion_aceptada_en((SELECT app_token_invitacion()), empresa_id, persona_id, NULL))
  WITH CHECK (
    activa
    AND invitacion_aceptada_en((SELECT app_token_invitacion()), empresa_id, persona_id, NULL)
    AND invitacion_opera_en((SELECT app_token_invitacion()), empresa_id)
    AND EXISTS (
      SELECT 1
      FROM invitacion_sucursal s
      JOIN invitacion_empresa ie ON ie.invitacion_id = s.invitacion_id AND ie.empresa_id = s.empresa_id
      WHERE ie.token_hash = (SELECT app_token_invitacion())
        AND s.empresa_id = asignacion_sucursal.empresa_id
        AND s.sucursal_id = asignacion_sucursal.sucursal_id
    )
  );

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0150_invitacion_con_sucursal_activa.sql';
  END IF;
END
$$;
