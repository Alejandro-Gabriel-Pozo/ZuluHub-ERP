-- 0223_revertir_plantilla_de_presupuesto: quita la plantilla, sus imágenes registradas, sus disparadores y el piso; la base vuelve a como estaba antes.
-- FRENA (55000) si alguna de las dos tablas tiene filas: son los datos con los que se emiten presupuestos; no se descartan sin decisión del dueño. Los objetos del almacén no se tocan.
-- Se corre en UNA sola transacción, con el dueño de la base (evade RLS). Si 0224 está aplicada, revertirla primero. Repetirla ya revertida avisa (55000) y no cambia nada.
--
--     BEGIN;
--     \i migraciones/reversiones/0223_revertir_plantilla_de_presupuesto.sql
--     COMMIT;
--
-- No usa CASCADE. Borra solo la fila de esta migración del registro `migracion`.
DO $$
DECLARE
  v_plantillas bigint := 0;
  v_archivos bigint := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'la reversión necesita que el rol que la corre evada RLS (superusuario o BYPASSRLS)' USING ERRCODE = '55000';
  END IF;
  IF to_regclass('public.plantilla_de_presupuesto') IS NULL THEN
    RAISE EXCEPTION '0223 no está aplicada' USING ERRCODE = '55000';
  END IF;
  LOCK TABLE public.plantilla_de_presupuesto, public.archivo_de_presupuesto IN ACCESS EXCLUSIVE MODE;
  SELECT count(*) INTO v_plantillas FROM public.plantilla_de_presupuesto;
  SELECT count(*) INTO v_archivos FROM public.archivo_de_presupuesto;
  IF v_plantillas > 0 OR v_archivos > 0 THEN
    RAISE EXCEPTION 'hay datos (% plantillas, % imágenes): no se revierte sin decisión del dueño', v_plantillas, v_archivos USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM public.piso_de_plataforma WHERE accion = 'presupuestos.configurar_documento' AND autor = 'migracion:0223' AND (version > 1 OR tipo <> 'SOLO_GERENTE')) THEN
    RAISE EXCEPTION 'la plataforma cambió el piso que sembró 0223: avisar al dueño antes de perder lo que decidió' USING ERRCODE = '55000';
  END IF;
END
$$;

DROP TABLE public.plantilla_de_presupuesto;
DROP TABLE public.archivo_de_presupuesto;
DROP FUNCTION public.presupuesto_plantilla_validar_alta();
-- Los pisos no se borran (disparador `sin_borrado`): se apaga SOLO para sacar la fila que sembró esta migración, y se vuelve a encender.
ALTER TABLE public.piso_de_plataforma DISABLE TRIGGER piso_de_plataforma_sin_borrado;
DELETE FROM public.piso_de_plataforma WHERE accion = 'presupuestos.configurar_documento' AND autor = 'migracion:0223';
ALTER TABLE public.piso_de_plataforma ENABLE TRIGGER piso_de_plataforma_sin_borrado;

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0223_plantilla_de_presupuesto.sql';
  END IF;
END
$$;
