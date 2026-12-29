-- 0278_revertir: saca «aplicar saldo a favor» de la plantilla OPERADOR con una versión nueva (las versiones son de solo inserción: no se borra ninguna).
-- FRENA (55000) si ya se usó: un rol propio con la acción nueva «deshacer», o una aplicación de saldo a favor hecha por una persona con rol OPERADOR.
-- Se corre a mano, en UNA sola transacción y con el dueño de la base (evade RLS).
--
--     BEGIN;
--     \i migraciones/reversiones/0278_revertir_recepcion_aplica_saldo_a_favor.sql
--     COMMIT;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM public.version_de_rol r WHERE 'cuenta_corriente.deshacer_saldo_a_favor' = ANY (r.acciones)) THEN
    RAISE EXCEPTION 'hay roles propios con «deshacer saldo a favor»: no se revierte sin decisión del dueño' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM public.auditoria_empresa a JOIN public.membresia m ON m.empresa_id = a.empresa_id AND m.persona_id = a.actor_persona_id
              WHERE a.accion = 'SALDO_A_FAVOR_APLICADO' AND m.rol = 'OPERADOR') THEN
    RAISE EXCEPTION 'recepción ya aplicó saldo a favor: no se revierte sin decisión del dueño' USING ERRCODE = '55000';
  END IF;
END
$$;

LOCK TABLE public.version_de_plantilla IN SHARE ROW EXCLUSIVE MODE;

INSERT INTO public.version_de_plantilla (clave, numero, acciones, autor)
SELECT v.clave, v.numero + 1, array_remove(v.acciones, 'cuenta_corriente.aplicar_saldo_a_favor'), 'reversion:0278'
  FROM (SELECT clave, numero, acciones FROM public.version_de_plantilla WHERE clave = 'OPERADOR' ORDER BY numero DESC LIMIT 1) AS v
 WHERE 'cuenta_corriente.aplicar_saldo_a_favor' = ANY (v.acciones);

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0278_recepcion_aplica_saldo_a_favor.sql';
  END IF;
END
$$;
