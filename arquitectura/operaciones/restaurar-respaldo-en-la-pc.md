# Bajar el respaldo del hotel y abrirlo en tu PC (Windows)

Para el dueño. Sirve para tener una copia **legible** de los datos del hotel en tu PC. **No** restaura la base del hotel en Neon ni cambia nada de la aplicación.
Si solo querés saber si una copia sirve, no hace falta nada de esto: corré «Probar la restauración de un cliente» en Actions.

**Qué está verificado y qué no** (26/12/2026). Los pasos de base de datos (roles, crear, restaurar, contar) y el descifrado se probaron en Linux, con Postgres 18 y datos de ejemplo.
Todo lo de Windows, Cloudflare y los instaladores está **NO VERIFICADO**: lleva la marca **(NV)**. Si algo no coincide con lo que ves, frená y avisá.

## Antes de empezar

- El archivo abierto tiene **todos los datos del hotel** (personas, CUIT, ventas, claves cifradas). Usá solo tu PC, con el disco cifrado (BitLocker), y no lo mandes por mail ni chat.
- Trabajá en `C:\respaldo-hotel`. No uses Escritorio ni Documentos: suelen copiarse solos a OneDrive. **(NV)**
- Necesitás la **frase del respaldo**. No la escribas en comandos, notas ni capturas: el programa te la pide en una ventana.

## 1. Instalar los programas (una sola vez)

1. **Gpg4win**, desde su sitio oficial (gpg4win.org). **(NV)**
2. **PostgreSQL 18** para Windows, desde postgresql.org (instalador de EDB). Elegí la última versión 18, dejá marcadas las herramientas de línea de comandos y anotá la contraseña que le ponés al usuario `postgres`. **(NV)**
3. Abrí **PowerShell** y pegá esto (hay que repetirlo cada vez que abras una ventana nueva): **(NV)**

   ```powershell
   $env:Path += ";C:\Program Files\PostgreSQL\18\bin"
   mkdir C:\respaldo-hotel -Force
   cd C:\respaldo-hotel
   psql --version
   gpg --version
   ```

   Las dos últimas tienen que mostrar un número de versión (Postgres: 18).

## 2. Bajar la copia desde Cloudflare R2

1. En Cloudflare: **R2** → el bucket de los respaldos → `respaldos/hdn/` → año → mes. **(NV)**
2. Elegí la copia (el nombre trae fecha y hora de Argentina) y bajá **los dos** archivos que comparten nombre: el `.tar.gpg` y el `.manifiesto.json`. **(NV)**
3. Guardalos en `C:\respaldo-hotel` con estos nombres: `copia.tar.gpg` y `manifiesto-r2.json`.
4. Comprobá que bajó entero. Tiene que responder `True`: **(NV)**

   ```powershell
   (Get-FileHash .\copia.tar.gpg -Algorithm SHA256).Hash -eq (Get-Content .\manifiesto-r2.json -Raw | ConvertFrom-Json).sha256_del_archivo_cifrado
   ```

## 3. Descifrar y abrir

1. Pegá esto. Se abre una ventana que pide la frase: **(NV la ventana; el descifrado está verificado)**

   ```powershell
   gpg --output copia.tar --decrypt copia.tar.gpg
   ```

2. Desarmalo: **(NV)**

   ```powershell
   tar -xf copia.tar
   dir
   ```

   Tienen que aparecer `base.dump`, `roles.sql` y `manifiesto.json`.

## 4. Restaurar en una base vacía

En cada comando, Postgres te pide la contraseña que elegiste al instalar.

1. Prepará el archivo de roles (la copia viene de Neon: hay que sacar lo del usuario `postgres`, que tu PC ya tiene, y el «quién dio cada permiso»): **(NV)**

   ```powershell
   Get-Content roles.sql | Where-Object { $_ -notmatch '^(CREATE|ALTER) ROLE postgres( |;)' } | ForEach-Object { if ($_ -like 'GRANT *') { $_ -replace ' GRANTED BY ("[^"]*"|[^ ;]+);$', ';' } else { $_ } } | Set-Content roles-sin-postgres.sql
   ```

2. Creá los usuarios de la base:

   ```powershell
   psql -h 127.0.0.1 -U postgres -v ON_ERROR_STOP=1 -f roles-sin-postgres.sql
   ```

3. Creá la base vacía:

   ```powershell
   createdb -h 127.0.0.1 -U postgres -E UTF8 -T template0 hdn_control
   ```

4. Restaurá. Si no muestra nada, salió bien:

   ```powershell
   pg_restore -h 127.0.0.1 -U postgres -d hdn_control --no-owner --exit-on-error base.dump
   ```

Si el paso 2 dice que un usuario «ya existe», es porque ya lo habías corrido antes en esta PC: frená y avisá.

## 5. Verificar

1. Contá las tablas restauradas:

   ```powershell
   psql -h 127.0.0.1 -U postgres -d hdn_control -c "SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname IN ('public','autenticacion') AND c.relkind IN ('r','p') AND NOT c.relispartition;"
   ```

2. Contá las que dice la copia. **Los dos números tienen que ser iguales**: **(NV)**

   ```powershell
   @((Get-Content manifiesto.json -Raw | ConvertFrom-Json).tablas.PSObject.Properties).Count
   ```

3. Mirá la última migración y comparala con `ultima_migracion` → `nombre` en `manifiesto.json`:

   ```powershell
   psql -h 127.0.0.1 -U postgres -d hdn_control -c "SELECT nombre FROM migracion ORDER BY nombre DESC LIMIT 1;"
   ```

Esto confirma que la copia abre y está armada. La comparación fila por fila la hace «Probar la restauración de un cliente».

## 6. Borrar todo al terminar

1. La base:

   ```powershell
   dropdb -h 127.0.0.1 -U postgres hdn_control
   ```

2. Los archivos, y que GPG olvide la frase: **(NV)**

   ```powershell
   cd C:\
   Remove-Item C:\respaldo-hotel -Recurse -Force
   gpgconf --kill gpg-agent
   ```

3. Revisá que no haya quedado otra copia en **Descargas** ni en la Papelera.
4. Si instalaste PostgreSQL solo para esto, desinstalalo y borrá `C:\Program Files\PostgreSQL\18\data` (los usuarios de la base quedan ahí). **(NV)**
