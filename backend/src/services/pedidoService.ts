import { prisma } from "../lib/prisma";

export interface ItemPedidoEntrada {
    produtoId: string;
    quantidade: number;
    precoCalculado: number;
    saboresFracoes: Array<{
        saborId: string;
        nome: string;
        fracao: number;
        preco?: number;
    }>;
    observacao?: string;
}

export interface CriarPedidoInput {
    empresaId: number;
    cliente: {
        telefone: string;
        nome: string;
        endereco: string;
    };
    itens: ItemPedidoEntrada[];
    observacoes?: string;
    valorTotal: number;
}

export async function criarPedidoNoBanco({
    empresaId,
    cliente,
    itens,
    observacoes,
    valorTotal,
}: CriarPedidoInput) {
    return prisma.$transaction(async (tx) => {
        const clienteSalvo = await tx.cliente.upsert({
            where: {
                empresaId_telefone: {
                    empresaId,
                    telefone: cliente.telefone,
                },
            },
            update: {
                nome: cliente.nome,
                endereco: cliente.endereco,
            },
            create: {
                empresaId,
                telefone: cliente.telefone,
                nome: cliente.nome,
                endereco: cliente.endereco,
            },
        });

        const novoPedido = await tx.pedido.create({
            data: {
                empresaId,
                clienteId: clienteSalvo.id,
                status: "espera",
                observacoes,
                valorTotal,
                itens: {
                    create: itens.map((item) => ({
                        produtoId: item.produtoId,
                        quantidade: item.quantidade,
                        precoCalculado: item.precoCalculado,
                        saboresFracoes: item.saboresFracoes ?? [],
                    })),
                },
            },
            include: {
                cliente: true,
                itens: {
                    include: {
                        produto: { select: { nome: true } },
                    },
                },
            },
        });

        for (const item of itens) {
            const receitasBase = await tx.produtoInsumo.findMany({
                where: { produtoId: item.produtoId },
            });

            for (const receita of receitasBase) {
                const quantidadeTotalGasta = receita.quantidadeGasta * item.quantidade;
                await tx.insumo.update({
                    where: { id: receita.insumoId },
                    data: {
                        quantidadeAtual: { decrement: quantidadeTotalGasta },
                    },
                });
            }

            if (Array.isArray(item.saboresFracoes)) {
                for (const saborFracao of item.saboresFracoes) {
                    const insumosDoSabor = await tx.saborInsumo.findMany({
                        where: { saborId: saborFracao.saborId },
                    });

                    for (const saborInsumo of insumosDoSabor) {
                        const gastoProporcional =
                            saborInsumo.quantidadeGasta *
                            (saborFracao.fracao || 1) *
                            item.quantidade;

                        await tx.insumo.update({
                            where: { id: saborInsumo.insumoId },
                            data: {
                                quantidadeAtual: { decrement: gastoProporcional },
                            },
                        });
                    }
                }
            }
        }

        return novoPedido;
    });
}