import { Router } from "express";
import multer from "multer";
import { authMiddleware } from "../services/middleware";
import {
    gerarPlanilhaCardapioEmpresa,
    importarPlanilhaCardapioEmpresa,
} from "../services/cardapioPlanilhaService";

export const cardapioPlanilhaRoutes = Router();

const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024 }, // Máx. 5MB
});

cardapioPlanilhaRoutes.use(authMiddleware);

// GET /cardapio/planilha/exportar -> Baixa o .xlsx atual da empresa
cardapioPlanilhaRoutes.get("/exportar", async (req, res) => {
    try {
        const empresaId = Number((req as any).empresaId);
        const buffer = await gerarPlanilhaCardapioEmpresa(empresaId);

        res.setHeader(
            "Content-Type",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        );
        res.setHeader(
            "Content-Disposition",
            'attachment; filename="cardapio-pizzaria.xlsx"'
        );

        return res.status(200).send(buffer);
    } catch (error) {
        console.error("Erro ao exportar planilha do cardápio:", error);
        return res
            .status(500)
            .json({ erro: "Erro interno ao gerar planilha do cardápio." });
    }
});

// POST /cardapio/planilha/importar -> Recebe o .xlsx, valida e sincroniza
cardapioPlanilhaRoutes.post("/importar", upload.single("arquivo"), async (req, res) => {
    try {
        const empresaId = Number((req as any).empresaId);

        if (!req.file) {
            return res
                .status(400)
                .json({ erro: "Nenhum arquivo .xlsx foi enviado no campo 'arquivo'." });
        }

        const relatorio = await importarPlanilhaCardapioEmpresa(
            empresaId,
            req.file.buffer
        );

        return res.status(200).json({
            mensagem: "Importação concluída.",
            relatorio,
        });
    } catch (error) {
        console.error("Erro ao importar planilha do cardápio:", error);
        return res
            .status(500)
            .json({ erro: "Erro interno ao processar a planilha." });
    }
});