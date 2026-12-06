-- 0150_invitacion_con_sucursal_activa: aceptar una invitación no asigna una sucursal que dejó de estar activa (AUD-PERM-1, H8; DEC-AUD-002 y DEC-AUD-006).
--
-- QUÉ HACE:
--   1. Política de lectura `sucursal_invitado_leer`: quien acepta una invitación (contexto INVITACION) puede LEER la fila de las sucursales que SU invitación lista, y solo mientras la
--      invitación opera (`invitacion_opera_en`), está pendiente y no venció, o se la está aceptando en esa misma transacción (aceptada antes, vencida o revocada: no lee nada). Hoy no puede leer `sucursal` (su única política de lectura filtra por `app_empresa_id()`, vacío en una invitación), así que ni el servidor ni la base
--      podían saber si la sucursal sigue activa. ENSANCHA UNA LECTURA, acotada: ninguna otra sucursal, ninguna otra empresa, y solo con el token de la invitación. Decisión de permisos del dueño pendiente.
--   2. Reemplaza `asignacion_sucursal_invitado_alta` y `asignacion_sucursal_invitado_reactivar` (0002): además de lo que ya exigían, la sucursal tiene que estar ACTIVA (lo que las políticas de la
--      empresa de 0005 ya exigían). ESTRECHA: lo que antes pasaba con una sucursal inactiva ahora se rechaza.
-- NO TOCA ningún dato ni ninguna columna. Compatible hacia atrás: con sucursales activas todo sigue igual; el servidor (aceptar-invitacion.ts) filtra antes, así que la base es la red de seguridad.
-- No agrega funciones SECURITY DEFINER (la única del esquema sigue siendo `contexto_firmado()`).
-- Reversión: `migraciones/reversiones/0150_revertir_invitacion_con_sucursal_activa.sql` (borra la política de lectura y restaura las dos políticas de 0002 tal como estaban).
-- DEPENDE de 0002 (`invitacion_sucursal`, `asignacion_sucursal`, `invitacion_opera_en`) y de 0001 (`sucursal`); se comprueba al empezar. Probada por `test/integracion/invitacion-sucursal-activa-migracion.test.ts`.

DO $$
BEGIN
  IF to_regclass('public.sucursal') IS NULL OR to_regclass('public.invitacion_sucursal') IS NULL OR to_regclass('public.asignacion_sucursal') IS NULL
     OR to_regprocedure('public.invitacion_opera_en(text, uuid)') IS NULL OR to_regprocedure('public.app_token_invitacion()') IS NULL THEN
    RAISE EXCEPTION 'la sucursal activa al aceptar una invitación requiere 0001 y 0002 aplicadas antes' USING ERRCODE = '55000';
  END IF;
END
$$;

-- 1. Lectura acotada de las sucursales de la propia invitación.
CREATE POLICY sucursal_invitado_leer ON sucursal FOR SELECT TO pedernal_app
  USING (
    -- Guarda barata primero: las políticas del mismo rol se suman por OR, así que esta se evalúa también en los contextos que no son de invitación; sin token no hay nada que mirar.
    (SELECT app_token_invitacion()) IS NOT NULL
    AND invitacion_opera_en((SELECT app_token_invitacion()), empresa_id)
    AND EXISTS (
      SELECT 1
      FROM invitacion_sucursal s
      JOIN invitacion_empresa ie ON ie.invitacion_id = s.invitacion_id AND ie.empresa_id = s.empresa_id
      WHERE ie.token_hash = (SELECT app_token_invitacion())
        AND s.empresa_id = sucursal.empresa_id
        AND s.sucursal_id = sucursal.id
    )
    -- Solo mientras la invitación está PENDIENTE y no venció, o en la MISMA transacción en que se la acepta (el alta de la asignación, que exige sucursal activa, corre después de marcarla aceptada;
    -- `xmin` = la transacción en curso, como el traspaso de gerencia de 0005; la aceptación de la app no usa savepoints: una aceptada dentro de un savepoint tendría el `xmin` de la subtransacción y no se reconocería, cierra). Aceptada en otra transacción, vencida o revocada: no lee nada. «Vencida» se calcula con `vence_en` y el reloj de la base.
    AND EXISTS (
      SELECT 1
      FROM invitacion i
      WHERE i.token_hash = (SELECT app_token_invitacion())
        AND (
          (i.estado = 'PENDIENTE' AND i.vence_en > now())
          OR (i.estado = 'ACEPTADA' AND i.xmin = pg_current_xact_id()::xid)
        )
    )
  );

-- 2. Alta y reactivación de la asignación del invitado: la sucursal tiene que estar activa.
DROP POLICY asignacion_sucursal_invitado_alta ON asignacion_sucursal;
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
    AND EXISTS (
      SELECT 1 FROM sucursal su
       WHERE su.id = asignacion_sucursal.sucursal_id
         AND su.empresa_id = asignacion_sucursal.empresa_id AND su.activa
    )
  );

DROP POLICY asignacion_sucursal_invitado_reactivar ON asignacion_sucursal;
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
    AND EXISTS (
      SELECT 1 FROM sucursal su
       WHERE su.id = asignacion_sucursal.sucursal_id
         AND su.empresa_id = asignacion_sucursal.empresa_id AND su.activa
    )
  );
