-- 0161_efectivo_desde_el_alta: el medio «Efectivo» existe desde que existe la empresa (dueño, 10/12/2026: «sí, efectivo desde el arranque»).
-- QUÉ HACE, en dos pasos y solo AGREGANDO (no toca, fusiona ni borra ninguna fila existente):
--   1) le da al rol de plataforma (el del alta) permiso para INSERTAR —solo insertar, sin leer— el medio Efectivo de una empresa: `GRANT INSERT (id, empresa_id, tipo, nombre)` y una política (más la restrictiva de actor ADMIN) que solo deja pasar
--      `tipo = 'EFECTIVO' AND nombre IS NULL` (como la plataforma ya siembra la sucursal inicial). Un segundo Efectivo de la empresa lo rechaza `medio_de_pago_efectivo_uk` (23505): el alta falla cerrada. No hay función
--      SECURITY DEFINER (la única es `contexto_firmado`).
--   2) agrega el Efectivo a las empresas que ya existen y no lo tienen, con su constancia en `auditoria_empresa` (sin actor: lo hizo esta migración) en la misma transacción.
-- REGLA DE RECONOCIMIENTO (SUPUESTO, DEC-CAJ-121): una empresa «ya tiene» Efectivo si tiene un medio de tipo EFECTIVO, o un medio, activo o no, de cualquier otro tipo cuyo nombre sea «efectivo» sin distinguir mayúsculas ni espacios
-- de los bordes (alguien lo creó a mano como «Otro»). A esas empresas NO se les agrega nada y quedan listadas en el aviso de esta migración. Revertir la regla: correr de nuevo el paso 2 con otra condición (una migración nueva).
-- NO toca: la restricción única del efectivo (ya existe desde 0027), los medios existentes, los movimientos ni los arqueos. Empresas CANCELLED: no se les agrega.
-- Reversión: `migraciones/reversiones/0161_revertir_efectivo_desde_el_alta.sql` (quita la política y el permiso; los medios agregados quedan: son datos válidos y pueden estar usados).
-- DEPENDE de 0027 (medio_de_pago y su índice único del efectivo); se comprueba al empezar. Necesita el rol dueño de la base (que evada RLS: `medio_de_pago` tiene RLS forzada).

DO $$
BEGIN
  IF to_regclass('public.medio_de_pago') IS NULL
     OR to_regclass('public.medio_de_pago_efectivo_uk') IS NULL THEN
    RAISE EXCEPTION 'el efectivo desde el alta requiere 0027 aplicada antes' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'medio_de_pago' AND policyname = 'medio_de_pago_plataforma_sembrar') THEN
    RAISE EXCEPTION '0161 ya está aplicada (existe medio_de_pago_plataforma_sembrar)' USING ERRCODE = '55000';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION '0161 necesita un rol que evada RLS para agregar el efectivo a las empresas existentes' USING ERRCODE = '55000';
  END IF;
END
$$;

GRANT INSERT (id, empresa_id, tipo, nombre) ON medio_de_pago TO pedernal_plataforma;
CREATE POLICY medio_de_pago_plataforma_sembrar ON medio_de_pago FOR INSERT TO pedernal_plataforma
  WITH CHECK (tipo = 'EFECTIVO' AND nombre IS NULL);
-- Como todo alta de plataforma, solo con un administrador ADMIN de actor (no soporte ni sistema).
CREATE POLICY medio_de_pago_plataforma_admin_alta ON medio_de_pago AS RESTRICTIVE FOR INSERT TO pedernal_plataforma
  WITH CHECK ((SELECT admin_plataforma_con_rol(ARRAY['ADMIN'])));

-- Las empresas que ya existen: el Efectivo y su constancia, o nada.
DO $$
DECLARE
  v_agregadas bigint;
  v_con_nombre_a_mano text;
BEGIN
  SELECT string_agg(e.id::text, ', ' ORDER BY e.id) INTO v_con_nombre_a_mano
    FROM public.empresa e
   WHERE e.estado <> 'CANCELLED'
     AND NOT EXISTS (SELECT 1 FROM public.medio_de_pago m WHERE m.empresa_id = e.id AND m.tipo = 'EFECTIVO')
     AND EXISTS (SELECT 1 FROM public.medio_de_pago m WHERE m.empresa_id = e.id AND lower(btrim(m.nombre)) = 'efectivo');

  WITH faltan AS (
    SELECT e.id
      FROM public.empresa e
     WHERE e.estado <> 'CANCELLED'
       AND NOT EXISTS (SELECT 1 FROM public.medio_de_pago m WHERE m.empresa_id = e.id AND m.tipo = 'EFECTIVO')
       AND NOT EXISTS (SELECT 1 FROM public.medio_de_pago m WHERE m.empresa_id = e.id AND lower(btrim(m.nombre)) = 'efectivo')
  ), nuevos AS (
    INSERT INTO public.medio_de_pago (empresa_id, tipo, nombre)
    SELECT f.id, 'EFECTIVO', NULL FROM faltan f
    ON CONFLICT DO NOTHING
    RETURNING id, empresa_id
  ), constancias AS (
    INSERT INTO public.auditoria_empresa (empresa_id, actor_persona_id, accion, entidad, entidad_id, despues)
    SELECT n.empresa_id, NULL, 'MEDIO_DE_PAGO_CREADO', 'medio_de_pago', n.id::text,
           jsonb_build_object('tipo', 'EFECTIVO', 'nombre', NULL, 'activo', true, 'origen', 'migracion 0161')
      FROM nuevos n
    RETURNING 1
  )
  SELECT count(*) INTO v_agregadas FROM constancias;

  RAISE NOTICE '0161: Efectivo agregado a % empresa(s). Sin tocar (ya tienen un medio llamado «efectivo» que no es de tipo Efectivo): %',
    v_agregadas, coalesce(v_con_nombre_a_mano, 'ninguna');
END
$$;
