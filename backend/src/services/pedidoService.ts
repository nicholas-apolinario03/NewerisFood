import axios from "axios";
import { prisma } from "../lib/prisma";

const GRAPH_VERSION = "v20.0";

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

function normalizarTelefoneWhatsApp(telefone: string): string {
    const digitos = telefone.replace(/\D/g, "");
    if (digitos.length === 10 || digitos.length === 11) {
        return `55${digitos}`;
    }
    return digitos;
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

export async function notificarStatusPedidoWhatsApp(params: {
    empresaId: number;
    pedidoId: number;
    novoStatus: string;
    telefoneCliente: string;
    nomeCliente?: string;
}) {
    const { empresaId, pedidoId, novoStatus, telefoneCliente, nomeCliente } = params;

    const mensagensPorStatus: Record<string, string> = {
        preparando: `👨‍🍳 *Pedido #${pedidoId} em preparo!*\n${
            nomeCliente ? `${nomeCliente}, seu` : "Seu"
        } pedido já está na cozinha sendo preparado.`,
        "saiu para entrega": `🛵 *Pedido #${pedidoId} saiu para entrega!*\nNosso entregador já está a caminho do seu endereço.`,
        concluido: `✅ *Pedido #${pedidoId} concluído!*\nObrigado pela preferência e bom apetite! 🍕`,
    };

    const texto = mensagensPorStatus[novoStatus];
    if (!texto) return;

    try {
        const configWhatsapp = await prisma.businessWhatsapp.findUnique({
            where: { empresaId },
        });

        if (!configWhatsapp?.phoneNumberId || !configWhatsapp?.accessToken) {
            return;
        }

        const destino = normalizarTelefoneWhatsApp(telefoneCliente);
        if (!destino) return;

        await axios.post(
            `https://graph.facebook.com/${GRAPH_VERSION}/${configWhatsapp.phoneNumberId}/messages`,
            {
                messaging_product: "whatsapp",
                recipient_type: "individual",
                to: destino,
                type: "text",
                text: { body: texto },
            },
            {
                headers: {
                    Authorization: `Bearer ${configWhatsapp.accessToken}`,
                    "Content-Type": "application/json",
                },
            }
        );
    } catch (error) {
        console.error(`[WhatsApp Status] Falha ao notificar pedido #${pedidoId}:`, error);
    }
}