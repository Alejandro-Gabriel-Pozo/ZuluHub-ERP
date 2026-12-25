-- 0241_revertir_datos_de_cobro_solo_gerente: quita el control de los datos de cobro y de firma y vuelve a dejar la plantilla solo para el gerente, con el piso de 0223 tal como estaba.
-- FRENA (55000) si la lista vigente de alguna plantilla de rol o de algún rol propio ya tiene delegada la plantilla: reponer el piso la contradiría; primero se le saca el permiso.
-- Se corre en UNA sola transacción, con el dueño de la base (evade RLS). Repetirla ya revertida avisa (55000) y no cambia nada.
--
--     BEGIN;
--     \i migraciones/reversiones/0241_revertir_datos_de_cobro_solo_gerente.sql
--     COMMIT;
--
-- No usa CASCADE. Borra solo la fila de esta migración del registro `migracion`.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF to_regprocedure('public.presupuesto_datos_de_cobro_solo_gerente()') IS NULL THEN
    RAISE EXCEPTION '0241 no está aplicada' USING ERRCODE = '55000';
  END IF;
  -- 0252 reemplazó la función: revertir 0241 con ella puesta dejaría los datos de cobro sin control.
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'plantilla_de_presupuesto' AND column_name = 'titular') THEN
    RAISE EXCEPTION '0252 sigue aplicada: revertirla primero' USING ERRCODE = '55000';
  END IF;
  LOCK TABLE public.version_de_plantilla, public.version_de_rol IN SHARE ROW EXCLUSIVE MODE;
  IF EXISTS (
       SELECT 1 FROM public.version_de_plantilla v
        WHERE v.numero = (SELECT max(x.numero) FROM public.version_de_plantilla x WHERE x.clave = v.clave)
          AND 'presupuestos.configurar_documento' = ANY (v.acciones))
     OR EXISTS (
       SELECT 1 FROM public.version_de_rol v
        WHERE v.numero = (SELECT max(x.numero) FROM public.version_de_rol x WHERE x.empresa_id = v.empresa_id AND x.rol_id = v.rol_id)
          AND 'presupuestos.configurar_documento' = ANY (v.acciones)) THEN
    RAISE EXCEPTION 'hay roles con la plantilla delegada: sacarles el permiso antes de revertir' USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TRIGGER plantilla_de_presupuesto_cobro ON public.plantilla_de_presupuesto;
DROP FUNCTION public.presupuesto_datos_de_cobro_solo_gerente();

ALTER TABLE public.piso_de_plataforma DISABLE TRIGGER piso_de_plataforma_sin_borrado;
DELETE FROM public.piso_de_plataforma WHERE accion = 'presupuestos.cambiar_datos_de_cobro' AND autor = 'migracion:0241';
ALTER TABLE public.piso_de_plataforma ENABLE TRIGGER piso_de_plataforma_sin_borrado;
INSERT INTO public.piso_de_plataforma (accion, tipo, autor) VALUES
  ('presupuestos.configurar_documento', 'SOLO_GERENTE', 'migracion:0223')
ON CONFLICT (accion) DO NOTHING;

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0241_datos_de_cobro_solo_gerente.sql';
  END IF;
END
$$;
