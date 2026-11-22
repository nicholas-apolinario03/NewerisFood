-- CreateTable
CREATE TABLE "sessao_whatsapp" (
    "id" SERIAL NOT NULL,
    "empresaId" INTEGER NOT NULL,
    "telefone" TEXT NOT NULL,
    "etapa" TEXT NOT NULL DEFAULT 'MENU_CATEGORIAS',
    "estadoJson" JSONB,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sessao_whatsapp_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "sessao_whatsapp_empresaId_telefone_key" ON "sessao_whatsapp"("empresaId", "telefone");

-- AddForeignKey
ALTER TABLE "sessao_whatsapp" ADD CONSTRAINT "sessao_whatsapp_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;
