import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma";

type PrismaExecutor = Prisma.TransactionClient | typeof prisma;

export async function criarCardapioInicialEmpresa(
    empresaId: number,
    db: PrismaExecutor = prisma
) {
    // 1. Produtos base (Tamanhos de Pizza + Bebida de exemplo)
    const produtosIniciais = [
        {
            empresaId,
            nome: "Pizza Broto (4 fatias)",
            descricao: "Massa tradicional assada no forno, 4 fatias.",
            categoria: "Pizzas",
            precoBase: 0,
            maxFracoes: 1,
            permiteFracionamento: true,
            disponivel: true,
        },
        {
            empresaId,
            nome: "Pizza Média (6 fatias)",
            descricao: "Massa tradicional assada no forno, 6 fatias (até 2 sabores).",
            categoria: "Pizzas",
            precoBase: 5,
            maxFracoes: 2,
            permiteFracionamento: true,
            disponivel: true,
        },
        {
            empresaId,
            nome: "Pizza Grande (8 fatias)",
            descricao: "Massa tradicional assada no forno, 8 fatias (até 2 sabores).",
            categoria: "Pizzas",
            precoBase: 10,
            maxFracoes: 2,
            permiteFracionamento: true,
            disponivel: true,
        },
        {
            empresaId,
            nome: "Pizza Família (12 fatias)",
            descricao: "Massa tradicional assada no forno, 12 fatias (até 4 sabores).",
            categoria: "Pizzas",
            precoBase: 20,
            maxFracoes: 4,
            permiteFracionamento: true,
            disponivel: true,
        },
        {
            empresaId,
            nome: "Refrigerante 2L",
            descricao: "Garrafa 2 litros gelada.",
            categoria: "Bebidas",
            precoBase: 14,
            maxFracoes: 1,
            permiteFracionamento: false,
            disponivel: true,
        },
    ];

    // 2. Sabores clássicos de pizzaria
    const saboresIniciais = [
        { empresaId, nome: "Mussarela", preco: 35, disponivel: true },
        { empresaId, nome: "Calabresa", preco: 38, disponivel: true },
        { empresaId, nome: "Margherita", preco: 38, disponivel: true },
        { empresaId, nome: "Portuguesa", preco: 42, disponivel: true },
        { empresaId, nome: "Frango com Catupiry", preco: 42, disponivel: true },
        { empresaId, nome: "Quatro Queijos", preco: 45, disponivel: true },
        { empresaId, nome: "Bacon", preco: 42, disponivel: true },
        { empresaId, nome: "Napolitana", preco: 38, disponivel: true },
    ];

    await db.produto.createMany({
        data: produtosIniciais,
    });

    await db.sabor.createMany({
        data: saboresIniciais,
    });
}