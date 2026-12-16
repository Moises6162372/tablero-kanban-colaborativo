-- CreateTable
CREATE TABLE "Usuario" (
    "id" TEXT NOT NULL,
    "correo" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "hashContrasena" TEXT NOT NULL,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizadoEn" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Usuario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Tablero" (
    "id" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "propietarioId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizadoEn" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Tablero_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Miembro" (
    "id" TEXT NOT NULL,
    "tableroId" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Miembro_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Columna" (
    "id" TEXT NOT NULL,
    "tableroId" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "posicion" INTEGER NOT NULL,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizadoEn" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Columna_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Tarjeta" (
    "id" TEXT NOT NULL,
    "columnaId" TEXT NOT NULL,
    "titulo" TEXT NOT NULL,
    "descripcion" TEXT NOT NULL DEFAULT '',
    "posicion" INTEGER NOT NULL,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizadoEn" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Tarjeta_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Usuario_correo_key" ON "Usuario"("correo");

-- CreateIndex
CREATE INDEX "Tablero_propietarioId_idx" ON "Tablero"("propietarioId");

-- CreateIndex
CREATE INDEX "Miembro_usuarioId_idx" ON "Miembro"("usuarioId");

-- CreateIndex
CREATE UNIQUE INDEX "Miembro_tableroId_usuarioId_key" ON "Miembro"("tableroId", "usuarioId");

-- CreateIndex
CREATE INDEX "Columna_tableroId_idx" ON "Columna"("tableroId");

-- CreateIndex
CREATE UNIQUE INDEX "Columna_tableroId_posicion_key" ON "Columna"("tableroId", "posicion");

-- CreateIndex
CREATE INDEX "Tarjeta_columnaId_idx" ON "Tarjeta"("columnaId");

-- CreateIndex
CREATE UNIQUE INDEX "Tarjeta_columnaId_posicion_key" ON "Tarjeta"("columnaId", "posicion");

-- AddForeignKey
ALTER TABLE "Tablero" ADD CONSTRAINT "Tablero_propietarioId_fkey" FOREIGN KEY ("propietarioId") REFERENCES "Usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Miembro" ADD CONSTRAINT "Miembro_tableroId_fkey" FOREIGN KEY ("tableroId") REFERENCES "Tablero"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Miembro" ADD CONSTRAINT "Miembro_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Columna" ADD CONSTRAINT "Columna_tableroId_fkey" FOREIGN KEY ("tableroId") REFERENCES "Tablero"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Tarjeta" ADD CONSTRAINT "Tarjeta_columnaId_fkey" FOREIGN KEY ("columnaId") REFERENCES "Columna"("id") ON DELETE CASCADE ON UPDATE CASCADE;
