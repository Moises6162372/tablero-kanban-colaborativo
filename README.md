# Tablero Kanban Colaborativo

Aplicación web full-stack de tablero Kanban colaborativo en tiempo real, construida con **React**, **TypeScript**, **Vite**, **Express**, **PostgreSQL**, **Prisma ORM** y **Socket.IO**.

- **URL pública verificada:** https://tablero-kanban-colaborativo.onrender.com

---

## Características principales

- **Autenticación segura:** registro con normalización de correo y hash **Argon2id** (`argon2`), inicio y cierre de sesión con **JWT** en cookie `HttpOnly`, `SameSite=Lax` y `Secure` en producción.
- **Permisos por tablero:** separación estricta entre **propietario**, **miembro invitado** y **terceros** tanto en HTTP (`401` sin sesión, `403` sin permiso) como en salas WebSocket.
- **Arrastre y orden persistente:** reordenamiento dentro de la misma columna, entre columnas y hacia columnas vacías con `@dnd-kit/core` y `@dnd-kit/sortable`, adaptado a pantalla móvil (`360 px`, `TouchSensor` con pulsación sostenida).
- **Tiempo real y reconexión:** sincronización por salas de tablero (`tablero:<id>`) sobre **WebSocket/WSS** usando la `revision` almacenada en PostgreSQL. Ante cortes de red, pausa las escrituras conservando borradores locales y recupera automáticamente el estado confirmado al reconectar.
- **Control de conflictos:** todas las escrituras bloquean la fila del tablero con `SELECT ... FOR UPDATE` dentro de transacciones de Prisma. Los movimientos envían `revisionEsperada`; si el tablero cambió mientras se arrastraba, el servidor devuelve `409 Conflict` sin escribir y el cliente converge al orden actual.

---

## Estructura del proyecto

```text
.
├── cliente/                 # Frontend React + TypeScript + Vite
│   ├── src/
│   │   ├── componentes/     # Tarjeta, Columna, Tablero, formularios
│   │   ├── paginas/         # PaginaTableros (/tableros), PaginaTablero (/tableros/:id)
│   │   ├── servicios/       # Cliente fetch compartido (api.ts) y Socket.IO (socket.ts)
│   │   └── datos/           # Tipos de columnas/tarjetas
│   └── vite.config.ts       # Proxy /api y WebSocket /socket.io en desarrollo
├── servidor/                # Backend Express + Prisma + Socket.IO
│   ├── prisma/
│   │   ├── schema.prisma    # Modelos Usuario, Tablero, Miembro, Columna, Tarjeta
│   │   ├── migrations/      # Migración inicial reproducible
│   │   └── seed.ts          # Datos de prueba solo para desarrollo local
│   ├── src/
│   │   ├── autorizacion/    # Verificación compartida de permisos por tablero
│   │   ├── db/              # Cliente Prisma y bloqueo FOR UPDATE
│   │   ├── middlewares/     # Autenticación JWT y verificación de origen
│   │   ├── rutas/           # usuarios, sesion, tableros, columnas, tarjetas
│   │   ├── tiempoReal/      # Configuración y eventos Socket.IO
│   │   └── pruebas/         # Suite Vitest + Supertest + socket.io-client
│   ├── .env.example
│   └── .env.test.example
└── render.yaml              # Blueprint de despliegue en Render (1 instancia + PostgreSQL)
```

---

## Requisitos

- **Node.js** 20+ (LTS) y **npm**
- **PostgreSQL** 16 o 17 ejecutándose localmente

---

## Instalación local

1. **Instalar dependencias del servidor:**
   ```bash
   cd servidor
   npm install
   ```

2. **Instalar dependencias del cliente:**
   ```bash
   cd ../cliente
   npm install
   ```

---

## Variables de entorno (sin secretos)

Copia `servidor/.env.example` a `servidor/.env` y completa tus valores locales:

```env
PORT=3001
ORIGEN_CLIENTE="http://localhost:5173"
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/kanban_colaborativo?schema=public"
JWT_SECRET="cambia-esta-clave-secreta-local-por-una-muy-larga"
```

Para las pruebas automatizadas, copia `servidor/.env.test.example` a `servidor/.env.test` (usa una base de datos exclusiva cuyo nombre incluya `test`):

```env
NODE_ENV=test
PORT=3002
ORIGEN_CLIENTE="http://localhost:5173"
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/kanban_colaborativo_test?schema=public"
JWT_SECRET="clave-secreta-exclusiva-para-pruebas-automatizadas-2026"
```

---

## Creación, migración y arranque en desarrollo

Desde `servidor/`:

```bash
# Generar cliente de Prisma y aplicar migraciones (crea la base si no existe)
npm run prisma:generate
npm run prisma:migrate

# (Opcional, solo desarrollo local) Cargar datos de ejemplo
npm run prisma:seed

# Iniciar servidor API + Socket.IO en http://localhost:3001
npm run dev
```

En una segunda terminal, desde `cliente/`:

```bash
# Iniciar cliente Vite en http://localhost:5173 (con proxy hacia /api y /socket.io)
npm run dev
```

---

## Pruebas automatizadas (base separada)

La limpieza previa a cada prueba (`servidor/src/pruebas/entornoPruebas.ts`) exige `NODE_ENV=test` y que el nombre de la base en `DATABASE_URL` contenga `test`, impidiendo borrar por accidente bases de desarrollo o producción.

Desde `servidor/`:

```bash
# Aplicar migraciones en la base exclusiva de pruebas (primera vez o tras nuevas migraciones)
npm run test:migrate

# Ejecutar toda la suite (sesión, rutas principales, concurrencia y permisos HTTP/WS)
npm test
```

---

## Permisos, conflictos y reconexión

### Permisos
- **Sin sesión:** todas las rutas privadas (`/api/usuarios/me`, `/api/tableros`, `/api/columnas`, `/api/tarjetas`) y la conexión WebSocket devuelven `401` / rechazo de conexión.
- **Propietario:** único autorizado para renombrar o eliminar el tablero e invitar miembros por correo (`POST /api/tableros/:id/miembros`).
- **Miembro invitado:** ve el tablero en **Compartidos conmigo**, puede crear/renombrar/eliminar columnas vacías y crear/editar/mover/eliminar tarjetas, y recibe eventos en tiempo real de ese tablero. No ve ni puede ejecutar acciones exclusivas del propietario (`403`).
- **Tercero autenticado:** no ve el tablero en su listado, recibe `403` ante cualquier lectura o escritura directa aunque conozca los identificadores, es rechazado al intentar unirse a la sala WebSocket y no recibe eventos privados.

### Conflictos de concurrencia
- Cada escritura adquiere un bloqueo de fila `SELECT ... FOR UPDATE` sobre `Tablero` dentro de una transacción de Prisma e incrementa `revision`.
- `PATCH /api/tarjetas/:id/mover` recibe `revisionEsperada` (la revisión al iniciar el arrastre). Si otra escritura ya incrementó la revisión, el servidor devuelve `409 Conflict` sin escribir nada; el cliente avisa al usuario y recarga el orden confirmado del servidor.

### Reconexión y recuperación
- Al perder conexión WebSocket, el cliente muestra **Desconectado**, desactiva las escrituras **conservando abiertos los formularios/borradores locales** y evita éxitos falsos.
- Al reconectar, vuelve a validar acceso entrando a la sala (`tablero:unirse`), solicita `GET /api/tableros/:id` y, si llega una revisión más reciente durante la consulta, encadena una nueva lectura hasta converger al último estado confirmado.

---

## Despliegue en producción (Render)

El archivo `render.yaml` configura un servicio web Node.js de **una sola instancia** (`numInstances: 1`, necesario para compartir las salas de Socket.IO en memoria) junto con una base **PostgreSQL administrada**:

- **Build:** compila `cliente/` (`vite build`), genera Prisma y compila `servidor/` (`tsc`).
- **Start:** ejecuta `npx prisma migrate deploy` (sin cargar datos de prueba) y arranca `node dist/index.js`.
- **Express en producción:** configura `trust proxy` para cookies `Secure` detrás de HTTPS, sirve `cliente/dist`, conserva `/api` y `/socket.io`, y redirige las rutas de React a `index.html` para permitir recargas.
- **Comprobación de salud:** `GET /api/salud` (`{"estado":"ok"}`).
- **Variables en Render:** `NODE_ENV=production`, `DATABASE_URL` (desde PostgreSQL administrado), `JWT_SECRET` (generado automáticamente) y `ORIGEN_CLIENTE` (URL pública HTTPS del servicio, sin barra final).

---

## Comprobación manual (dos navegadores + tercera cuenta)

1. **Cuentas y privacidad:**
   - En **Chrome normal**, registra la cuenta **A**, inicia sesión, crea un tablero con dos columnas y tres tarjetas (**A**, **B**, **C**).
   - En **Chrome incógnito**, registra la cuenta **C** (sin invitación): comprueba que no ve el tablero de A en `/tableros` y que al pegar la URL `/tableros/<id>` recibe un error de permiso (`403`).
2. **Invitación y roles:**
   - Registra la cuenta **B** en incógnito. Desde **A**, invita a **B** por correo.
   - **B** ahora ve el tablero en **Compartidos conmigo**, puede editar y mover tarjetas, y **no ve** los botones de renombrar/eliminar tablero ni invitar.
3. **Tiempo real (< 1 s):**
   - Con **A** y **B** en el mismo tablero lado a lado, arrastra una tarjeta en **A**: se refleja en **B** en menos de un segundo sin recargar, junto con altas, ediciones y borrados.
4. **Reconexión:**
   - En **B** abre **F12 → Network → Offline**, haz varios cambios en **A**, y vuelve **B** a **No throttling**: **B** recupera todos los cambios y el mismo orden sin recargar.
5. **Conflicto simultáneo:**
   - Agarra una tarjeta en **B** sin soltar, muévela en **A** (sube la revisión) y luego suéltala en **B**: **B** recibe `409`, muestra aviso y ambos navegadores convergen al mismo orden.
6. **Persistencia:**
   - Recarga (`F5`) en `/tableros/<id>` (y reinicia el servicio): columnas, tarjetas y orden se conservan intactos.
