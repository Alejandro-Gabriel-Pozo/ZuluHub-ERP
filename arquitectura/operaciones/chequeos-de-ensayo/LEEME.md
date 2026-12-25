# Chequeos posteriores del ensayo de migraciones

Un archivo `.sql` por chequeo. Cada uno es **una sola** consulta de lectura que devuelve **un número** (una cantidad), nunca contenido ni nombres de personas. Se corren después de las migraciones, en una
transacción de solo lectura, contra la base descartable. El número va en el informe cifrado; el registro público solo dice si corrió bien. Empieza vacío: se agregan cuando el dueño los aprueba.
