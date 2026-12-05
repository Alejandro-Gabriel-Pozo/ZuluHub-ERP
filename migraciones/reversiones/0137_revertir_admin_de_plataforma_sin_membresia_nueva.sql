-- 0137_revertir_admin_de_plataforma_sin_membresia_nueva: deshace 0137_admin_de_plataforma_sin_membresia_nueva (quita los tres disparadores, las tres funciones y la tabla derivada de huellas).
--
-- No pierde datos de negocio: la tabla de huellas es derivada de `admin_plataforma` (se vuelve a llenar al reaplicar). Al revertir, la base vuelve a no impedir que un administrador de plataforma reciba una invitación o una membresía nueva (solo lo vigila el código del alta del gerente y de
-- los casos de uso que la sesión de H1 sumó): hay que AVISAR AL DUEÑO antes. Se puede repetir sin que cambie nada.
--
-- Este script NO lo aplica el ejecutor de migraciones (solo toma los `NNNN_nombre.sql` de `migraciones/`): se corre a mano, revisado, en una sola transacción y con el rol dueño de la base:
--
--     BEGIN;
--     \i migraciones/reversiones/0137_revertir_admin_de_plataforma_sin_membresia_nueva.sql
--     COMMIT;
--
-- Solo borra su propia fila del registro `migracion`, para poder volver a aplicarla.

DROP TRIGGER IF EXISTS admin_plataforma_huella ON public.admin_plataforma;
DROP TRIGGER IF EXISTS membresia_sin_admin_de_plataforma ON public.membresia;
DROP TRIGGER IF EXISTS invitacion_sin_email_de_admin ON public.invitacion;
DROP FUNCTION IF EXISTS public.membresia_sin_admin_de_plataforma();
DROP FUNCTION IF EXISTS public.invitacion_sin_email_de_admin();
DROP FUNCTION IF EXISTS public.huella_de_email_de_admin_sincronizar();
DROP TABLE IF EXISTS public.huella_de_email_de_admin;

DELETE FROM public.migracion WHERE nombre = '0137_admin_de_plataforma_sin_membresia_nueva.sql';
