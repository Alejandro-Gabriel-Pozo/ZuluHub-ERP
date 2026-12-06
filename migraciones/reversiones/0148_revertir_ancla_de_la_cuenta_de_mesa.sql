-- 0148_revertir_ancla_de_la_cuenta_de_mesa: deshace 0148_ancla_de_la_cuenta_de_mesa (quita los dos disparadores y las dos funciones). No pierde ningún dato: solo vuelve a depender del servidor lo que la base cuidaba.
--
-- Consulta de SOLO LECTURA para ver, antes o después de migrar, las cuentas ABIERTAS cuya ancla de mesa es inexistente, de otra sucursal o de una mesa inactiva (la migración no las toca; se corren con el rol dueño de la base, que evade RLS):
--
--     SELECT c.empresa_id, c.id AS cuenta_id, c.sucursal_id AS sucursal_de_la_cuenta, c.ancla_id AS mesa_id,
--            CASE WHEN m.id IS NULL THEN 'MESA_INEXISTENTE' WHEN m.sucursal_id <> c.sucursal_id THEN 'MESA_DE_OTRA_SUCURSAL' ELSE 'MESA_INACTIVA' END AS problema
--       FROM cuenta_consumo c LEFT JOIN mesa m ON m.id = c.ancla_id AND m.empresa_id = c.empresa_id
--      WHERE c.estado = 'ABIERTA' AND c.ancla_tipo = 'salon.mesa' AND (m.id IS NULL OR m.sucursal_id <> c.sucursal_id OR NOT m.activa);
--
-- Este script NO lo aplica el ejecutor de migraciones (solo toma los `NNNN_nombre.sql` de `migraciones/`): se corre a mano, revisado, en una sola transacción y con el rol dueño de la base:
--
--     BEGIN;
--     \i migraciones/reversiones/0148_revertir_ancla_de_la_cuenta_de_mesa.sql
--     COMMIT;
--
-- Solo borra su propia fila del registro `migracion`, para poder volver a aplicarla. Se puede repetir sin que cambie nada.

DROP TRIGGER IF EXISTS mesa_sin_cuenta_abierta ON mesa;
DROP TRIGGER IF EXISTS cuenta_consumo_ancla_de_mesa ON cuenta_consumo;
DROP FUNCTION IF EXISTS mesa_sin_cuenta_abierta();
DROP FUNCTION IF EXISTS cuenta_consumo_ancla_de_mesa();

DO $$
BEGIN
  IF to_regclass('public.migracion') IS NOT NULL THEN
    DELETE FROM public.migracion WHERE nombre = '0148_ancla_de_la_cuenta_de_mesa.sql';
  END IF;
END
$$;
