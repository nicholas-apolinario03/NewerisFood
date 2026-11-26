import * as XLSX from "xlsx";
import { prisma } from "../lib/prisma";

export interface ErroLinhaPlanilha {
    aba: "Produtos" | "Sabores";
    linha: number;
    motivo: string;
}

export interface ResultadoImportacaoCardapio {
    produtos: {
        criados: number;
        atualizados: number;
        semAlteracao: number;
    };
    sabores: {
        criados: number;
        atualizados: number;
        semAlteracao: number;
    };
    erros: ErroLinhaPlanilha[];
}

function parseNumero(valor: unknown): number | null {
    if (valor === null || valor === undefined || valor === "") return null;
    if (typeof valor === "number") {
        return Number.isFinite(valor) ? valor : null;
    }
    const limpo = String(valor)
        .replace(/R\$/gi, "")
        .trim()
        .replace(/\./g, "")
        .replace(",", ".");
    if (!limpo) return null;
    const num = Number(limpo);
    return Number.isFinite(num) ? num : null;
}

function parseBooleano(valor: unknown, padrao = true): boolean {
    if (valor === null || valor === undefined || valor === "") return padrao;
    if (typeof valor === "boolean") return valor;
    const texto = String(valor).trim().toLowerCase();
    if (["sim", "s", "true", "1", "ativo", "yes"].includes(texto)) return true;
    if (["nao", "não", "n", "false", "0", "inativo", "no"].includes(texto)) return false;
    return padrao;
}

export async function gerarPlanilhaCardapioEmpresa(empresaId: number): Promise<Buffer> {
    const [produtos, sabores] = await Promise.all([
        prisma.produto.findMany({
            where: { empresaId },
            orderBy: [{ categoria: "asc" }, { nome: "asc" }],
        }),
        prisma.sabor.findMany({
            where: { empresaId },
            orderBy: { nome: "asc" },
        }),
    ]);

    const dadosProdutos = produtos.map((p) => ({
        nome: p.nome,
        categoria: p.categoria,
        precoBase: p.precoBase,
        descricao: p.descricao || "",
        maxFracoes: p.maxFracoes,
        permiteFracionamento: p.permiteFracionamento ? "Sim" : "Não",
        disponivel: p.disponivel ? "Sim" : "Não",
    }));

    const dadosSabores = sabores.map((s) => ({
        nome: s.nome,
        preco: s.preco,
        disponivel: s.disponivel ? "Sim" : "Não",
    }));

    const workbook = XLSX.utils.book_new();

    const sheetProdutos = XLSX.utils.json_to_sheet(
        dadosProdutos.length > 0
            ? dadosProdutos
            : [
                  {
                      nome: "Pizza Grande (8 fatias)",
                      categoria: "Pizzas",
                      precoBase: 10,
                      descricao: "Massa tradicional, 8 fatias",
                      maxFracoes: 2,
                      permiteFracionamento: "Sim",
                      disponivel: "Sim",
                  },
              ]
    );

    const sheetSabores = XLSX.utils.json_to_sheet(
        dadosSabores.length > 0
            ? dadosSabores
            : [
                  {
                      nome: "Calabresa",
                      preco: 38,
                      disponivel: "Sim",
                  },
              ]
    );

    XLSX.utils.book_append_sheet(workbook, sheetProdutos, "Produtos");
    XLSX.utils.book_append_sheet(workbook, sheetSabores, "Sabores");

    return XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

export async function importarPlanilhaCardapioEmpresa(
    empresaId: number,
    buffer: Buffer
): Promise<ResultadoImportacaoCardapio> {
    const workbook = XLSX.read(buffer, { type: "buffer" });

    const resultado: ResultadoImportacaoCardapio = {
        produtos: { criados: 0, atualizados: 0, semAlteracao: 0 },
        sabores: { criados: 0, atualizados: 0, semAlteracao: 0 },
        erros: [],
    };

    const MAX_LINHAS = 500;

    // 1. Processa aba "Produtos" (se existir)
    const nomeAbaProdutos = workbook.SheetNames.find(
        (n) => n.trim().toLowerCase() === "produtos"
    );

    if (nomeAbaProdutos) {
        const sheet = workbook.Sheets[nomeAbaProdutos];
        const linhas = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
            defval: "",
        });

        const produtosExistentes = await prisma.produto.findMany({
            where: { empresaId },
        });
        const mapaProdutos = new Map(
            produtosExistentes.map((p) => [p.nome.trim().toLowerCase(), p])
        );

        for (let i = 0; i < Math.min(linhas.length, MAX_LINHAS); i++) {
            const row = linhas[i];
            const numeroLinha = i + 2; // Linha 1 é o cabeçalho no Excel

            const nome = String(row.nome ?? row.Nome ?? "").trim();
            const categoria = String(row.categoria ?? row.Categoria ?? "").trim();
            const descricao = String(row.descricao ?? row.Descricao ?? "").trim();
            const precoBase = parseNumero(row.precoBase ?? row.PrecoBase ?? row.preco ?? row.Preco);
            const maxFracoesRaw = parseNumero(row.maxFracoes ?? row.MaxFracoes);
            const permiteFracionamento = parseBooleano(
                row.permiteFracionamento ?? row.PermiteFracionamento,
                true
            );
            const disponivel = parseBooleano(row.disponivel ?? row.Disponivel, true);

            // Pula linhas completamente vazias
            if (!nome && !categoria && precoBase === null && !descricao) {
                continue;
            }

            if (!nome) {
                resultado.erros.push({
                    aba: "Produtos",
                    linha: numeroLinha,
                    motivo: "O campo 'nome' é obrigatório.",
                });
                continue;
            }

            if (!categoria) {
                resultado.erros.push({
                    aba: "Produtos",
                    linha: numeroLinha,
                    motivo: `O campo 'categoria' é obrigatório para "${nome}".`,
                });
                continue;
            }

            if (precoBase === null || precoBase < 0) {
                resultado.erros.push({
                    aba: "Produtos",
                    linha: numeroLinha,
                    motivo: `O campo 'precoBase' é obrigatório e deve ser numérico válido para "${nome}".`,
                });
                continue;
            }

            const maxFracoes =
                maxFracoesRaw !== null && maxFracoesRaw >= 1
                    ? Math.min(Math.floor(maxFracoesRaw), 8)
                    : 1;

            const chave = nome.toLowerCase();
            const existente = mapaProdutos.get(chave);

            if (!existente) {
                const novo = await prisma.produto.create({
                    data: {
                        empresaId,
                        nome,
                        categoria,
                        descricao,
                        precoBase,
                        maxFracoes,
                        permiteFracionamento,
                        disponivel,
                    },
                });
                mapaProdutos.set(chave, novo);
                resultado.produtos.criados++;
                continue;
            }

            const houveMudanca =
                existente.categoria !== categoria ||
                existente.descricao !== descricao ||
                Number(existente.precoBase) !== precoBase ||
                existente.maxFracoes !== maxFracoes ||
                existente.permiteFracionamento !== permiteFracionamento ||
                existente.disponivel !== disponivel;

            if (!houveMudanca) {
                resultado.produtos.semAlteracao++;
                continue;
            }

            const atualizado = await prisma.produto.update({
                where: { id: existente.id },
                data: {
                    categoria,
                    descricao,
                    precoBase,
                    maxFracoes,
                    permiteFracionamento,
                    disponivel,
                },
            });
            mapaProdutos.set(chave, atualizado);
            resultado.produtos.atualizados++;
        }
    }

    // 2. Processa aba "Sabores" (se existir)
    const nomeAbaSabores = workbook.SheetNames.find(
        (n) => n.trim().toLowerCase() === "sabores"
    );

    if (nomeAbaSabores) {
        const sheet = workbook.Sheets[nomeAbaSabores];
        const linhas = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
            defval: "",
        });

        const saboresExistentes = await prisma.sabor.findMany({
            where: { empresaId },
        });
        const mapaSabores = new Map(
            saboresExistentes.map((s) => [s.nome.trim().toLowerCase(), s])
        );

        for (let i = 0; i < Math.min(linhas.length, MAX_LINHAS); i++) {
            const row = linhas[i];
            const numeroLinha = i + 2;

            const nome = String(row.nome ?? row.Nome ?? "").trim();
            const preco = parseNumero(row.preco ?? row.Preco);
            const disponivel = parseBooleano(row.disponivel ?? row.Disponivel, true);

            if (!nome && preco === null) {
                continue;
            }

            if (!nome) {
                resultado.erros.push({
                    aba: "Sabores",
                    linha: numeroLinha,
                    motivo: "O campo 'nome' é obrigatório.",
                });
                continue;
            }

            if (preco === null || preco < 0) {
                resultado.erros.push({
                    aba: "Sabores",
                    linha: numeroLinha,
                    motivo: `O campo 'preco' é obrigatório e deve ser numérico válido para "${nome}".`,
                });
                continue;
            }

            const chave = nome.toLowerCase();
            const existente = mapaSabores.get(chave);

            if (!existente) {
                const novo = await prisma.sabor.create({
                    data: {
                        empresaId,
                        nome,
                        preco,
                        disponivel,
                    },
                });
                mapaSabores.set(chave, novo);
                resultado.sabores.criados++;
                continue;
            }

            const houveMudanca =
                Number(existente.preco) !== preco ||
                existente.disponivel !== disponivel;

            if (!houveMudanca) {
                resultado.sabores.semAlteracao++;
                continue;
            }

            const atualizado = await prisma.sabor.update({
                where: { id: existente.id },
                data: {
                    preco,
                    disponivel,
                },
            });
            mapaSabores.set(chave, atualizado);
            resultado.sabores.atualizados++;
        }
    }

    if (!nomeAbaProdutos && !nomeAbaSabores) {
        resultado.erros.push({
            aba: "Produtos",
            linha: 1,
            motivo: 'Nenhuma aba "Produtos" ou "Sabores" encontrada na planilha.',
        });
    }

    return resultado;
}