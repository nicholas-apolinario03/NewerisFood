import { Request, Response } from "express";
import { prisma } from "../lib/prisma";
import { criarPedidoNoBanco, notificarStatusPedidoWhatsApp } from "../services/pedidoService";

export async function criarPedido(req: Request, res: Response) {
    try {
        const empresaId = Number((req as any).empresaId);
        const { cliente, pedido, observacoes, valorTotal } = req.body;

        if (!cliente || !cliente.telefone || !pedido || !Array.isArray(pedido) || pedido.length === 0) {
            return res.status(400).json({ error: "Dados incompletos para criação do pedido." });
        }

        const resultado = await criarPedidoNoBanco({
            empresaId,
            cliente,
            itens: pedido,
            observacoes,
            valorTotal: Number(valorTotal ?? 0),
        });

        return res.status(201).json(resultado);
    } catch (error: any) {
        console.error("Erro ao processar pedido:", error);
        return res.status(500).json({ error: "Erro interno ao cadastrar pedido e atualizar estoque." });
    }
}

export async function listarPedidos(req: Request, res: Response) {
    try {
        const empresaId = Number((req as any).empresaId);

        const pedidosDb = await prisma.pedido.findMany({
            where: { empresaId },
            include: {
                cliente: true,
                itens: {
                    include: {
                        produto: { select: { nome: true } },
                    },
                },
            },
            orderBy: {
                createdAt: "desc",
            },
        });

        const pedidosFormatados = pedidosDb.map((p) => ({
            ...p,
            criadoEm: p.createdAt,
            pedido: p.itens.map((item: any) => ({
                produtoId: item.produtoId,
                nome: item.produto?.nome || "Produto",
                quantidade: item.quantidade,
                precoCalculado: item.precoCalculado,
                saboresFracoes: item.saboresFracoes,
                observacao: item.observacao,
            })),
        }));

        return res.status(200).json(pedidosFormatados);
    } catch (error: any) {
        console.error("Erro ao listar pedidos:", error);
        return res.status(500).json({ error: "Erro interno ao buscar pedidos." });
    }
}

export async function atualizarStatusPedido(req: Request, res: Response) {
    try {
        const empresaId = Number((req as any).empresaId);
        const { id } = req.params;
        const { status } = req.body;

        const statusValidos = ["espera", "preparando", "saiu para entrega", "concluido"];
        if (!statusValidos.includes(status)) {
            return res.status(400).json({ error: "Status inválido." });
        }

        const pedidoExiste = await prisma.pedido.findFirst({
            where: { id: Number(id), empresaId },
        });

        if (!pedidoExiste) {
            return res.status(404).json({ error: "Pedido não encontrado." });
        }

        const pedidoAtualizado = await prisma.pedido.update({
            where: { id: Number(id) },
            data: { status },
            include: { cliente: true, itens: true },
        });

        if (pedidoExiste.status !== pedidoAtualizado.status && pedidoAtualizado.cliente?.telefone) {
            await notificarStatusPedidoWhatsApp({
                empresaId,
                pedidoId: pedidoAtualizado.id,
                novoStatus: pedidoAtualizado.status,
                telefoneCliente: pedidoAtualizado.cliente.telefone,
                nomeCliente: pedidoAtualizado.cliente.nome,
            });
        }

        return res.status(200).json(pedidoAtualizado);
    } catch (error: any) {
        console.error("Erro ao atualizar status do pedido:", error);
        return res.status(500).json({ error: "Erro interno ao atualizar status." });
    }
}