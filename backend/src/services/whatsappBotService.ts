import axios from "axios";
import { prisma } from "../lib/prisma";
import { criarPedidoNoBanco, type ItemPedidoEntrada } from "./pedidoService";

interface ItemEmMontagem {
    produtoId: string;
    produtoNome: string;
    precoBase: number;
    maxFracoes: number;
    permiteFracionamento: boolean;
    sabores: Array<{ saborId: string; nome: string; preco: number }>;
}

interface EstadoSessao {
    paginaAtual?: number;
    categoriaSelecionada?: string;
    itemEmMontagem?: ItemEmMontagem;
    carrinho: ItemPedidoEntrada[];
    nomeCliente?: string;
    enderecoCliente?: string;
}

const GRAPH_VERSION = "v20.0";
const ITENS_POR_PAGINA = 8;

async function enviarTexto(phoneNumberId: string, accessToken: string, para: string, body: string) {
    await axios.post(
        `https://graph.facebook.com/${GRAPH_VERSION}/${phoneNumberId}/messages`,
        {
            messaging_product: "whatsapp",
            recipient_type: "individual",
            to: para,
            type: "text",
            text: { body },
        },
        {
            headers: {
                Authorization: `Bearer ${accessToken}`,
                "Content-Type": "application/json",
            },
        }
    );
}

async function enviarBotoes(
    phoneNumberId: string,
    accessToken: string,
    para: string,
    bodyText: string,
    botoes: Array<{ id: string; title: string }>
) {
    await axios.post(
        `https://graph.facebook.com/${GRAPH_VERSION}/${phoneNumberId}/messages`,
        {
            messaging_product: "whatsapp",
            recipient_type: "individual",
            to: para,
            type: "interactive",
            interactive: {
                type: "button",
                body: { text: bodyText },
                action: {
                    buttons: botoes.slice(0, 3).map((b) => ({
                        type: "reply",
                        reply: {
                            id: b.id,
                            title: b.title.slice(0, 20),
                        },
                    })),
                },
            },
        },
        {
            headers: {
                Authorization: `Bearer ${accessToken}`,
                "Content-Type": "application/json",
            },
        }
    );
}

async function enviarListaPaginada(params: {
    phoneNumberId: string;
    accessToken: string;
    para: string;
    headerText: string;
    bodyText: string;
    buttonText: string;
    prefixoId: string;
    pagina: number;
    rows: Array<{ id: string; title: string; description?: string }>;
}) {
    const {
        phoneNumberId,
        accessToken,
        para,
        headerText,
        bodyText,
        buttonText,
        prefixoId,
        pagina,
        rows,
    } = params;

    const totalPaginas = Math.max(1, Math.ceil(rows.length / ITENS_POR_PAGINA));
    const paginaSegura = Math.min(Math.max(0, pagina), totalPaginas - 1);
    const inicio = paginaSegura * ITENS_POR_PAGINA;

    const fatia = rows.slice(inicio, inicio + ITENS_POR_PAGINA).map((r) => ({
        id: r.id,
        title: r.title.slice(0, 24),
        description: r.description ? r.description.slice(0, 72) : undefined,
    }));

    if (paginaSegura > 0) {
        fatia.push({
            id: `${prefixoId}_PAG_${paginaSegura - 1}`,
            title: "⬅️ Página anterior",
            description: `Página ${paginaSegura} de ${totalPaginas}`,
        });
    }

    if (paginaSegura < totalPaginas - 1) {
        fatia.push({
            id: `${prefixoId}_PAG_${paginaSegura + 1}`,
            title: "Próxima página ➡️",
            description: `Página ${paginaSegura + 2} de ${totalPaginas}`,
        });
    }

    const textoComPagina =
        totalPaginas > 1
            ? `${bodyText}\n_(Página ${paginaSegura + 1} de ${totalPaginas})_`
            : bodyText;

    await axios.post(
        `https://graph.facebook.com/${GRAPH_VERSION}/${phoneNumberId}/messages`,
        {
            messaging_product: "whatsapp",
            recipient_type: "individual",
            to: para,
            type: "interactive",
            interactive: {
                type: "list",
                header: { type: "text", text: headerText.slice(0, 60) },
                body: { text: textoComPagina },
                footer: { text: "Toque para selecionar" },
                action: {
                    button: buttonText.slice(0, 20),
                    sections: [
                        {
                            title: "Opções disponíveis",
                            rows: fatia.slice(0, 10),
                        },
                    ],
                },
            },
        },
        {
            headers: {
                Authorization: `Bearer ${accessToken}`,
                "Content-Type": "application/json",
            },
        }
    );
}

function extrairPaginaSeNavegacao(selecaoId: string | undefined, prefixoId: string): number | null {
    if (!selecaoId) return null;
    const marcador = `${prefixoId}_PAG_`;
    if (!selecaoId.startsWith(marcador)) return null;
    const num = Number(selecaoId.replace(marcador, ""));
    return Number.isNaN(num) ? null : num;
}

function extrairEntradaUsuario(mensagem: any): { id?: string; texto: string } {
    if (mensagem.type === "interactive") {
        const reply =
            mensagem.interactive?.button_reply || mensagem.interactive?.list_reply;
        return {
            id: reply?.id,
            texto: (reply?.title || "").trim(),
        };
    }

    return {
        texto: (mensagem.text?.body || "").trim(),
    };
}

function calcularPrecoUnitarioItem(item: ItemEmMontagem): number {
    const maiorSabor =
        item.sabores.length > 0
            ? Math.max(...item.sabores.map((s) => Number(s.preco || 0)))
            : 0;
    return Number(item.precoBase || 0) + maiorSabor;
}

function montarSaboresComFracao(item: ItemEmMontagem) {
    if (!item.sabores.length) return [];
    const fracao = Number((1 / item.sabores.length).toFixed(4));
    return item.sabores.map((s) => ({
        saborId: s.saborId,
        nome: s.nome,
        preco: s.preco,
        fracao,
    }));
}

function formatarResumoCarrinho(carrinho: ItemPedidoEntrada[]): string {
    if (!carrinho.length) return "Seu carrinho está vazio.";

    const linhas = carrinho.map((item, idx) => {
        const saboresTexto =
            item.saboresFracoes && item.saboresFracoes.length > 0
                ? ` (${item.saboresFracoes
                      .map((sf) => `${Math.round(sf.fracao * 100)}% ${sf.nome}`)
                      .join(" + ")})`
                : "";
        const subtotalItem = item.precoCalculado * item.quantidade;
        return `${idx + 1}. ${item.quantidade}x ${saboresTexto ? `Item${saboresTexto}` : "Produto"} — R$ ${subtotalItem.toFixed(2)}`;
    });

    const total = carrinho.reduce((acc, i) => acc + i.precoCalculado * i.quantidade, 0);
    return `${linhas.join("\n")}\n\n*Total: R$ ${total.toFixed(2)}*`;
}

async function mostrarMenuCategorias(
    empresaId: number,
    phoneNumberId: string,
    accessToken: string,
    telefone: string,
    pagina = 0
) {
    const produtos = await prisma.produto.findMany({
        where: { empresaId, disponivel: true },
        select: { categoria: true },
    });

    const categorias = Array.from(
        new Set(produtos.map((p) => p.categoria).filter(Boolean))
    );

    if (categorias.length === 0) {
        await enviarTexto(
            phoneNumberId,
            accessToken,
            telefone,
            "No momento não há categorias disponíveis no cardápio."
        );
        return;
    }

    await enviarListaPaginada({
        phoneNumberId,
        accessToken,
        para: telefone,
        headerText: "Cardápio Digital",
        bodyText: "Escolha uma categoria para começar a montar o seu pedido:",
        buttonText: "Ver categorias",
        prefixoId: "CAT",
        pagina,
        rows: categorias.map((cat, index) => ({
            id: `CAT_${index}_${encodeURIComponent(cat)}`,
            title: cat,
            description: `Ver opções de ${cat}`,
        })),
    });
}

async function mostrarProdutosDaCategoria(
    empresaId: number,
    categoria: string,
    phoneNumberId: string,
    accessToken: string,
    telefone: string,
    pagina = 0
) {
    const produtos = await prisma.produto.findMany({
        where: { empresaId, categoria, disponivel: true },
    });

    if (produtos.length === 0) {
        await enviarTexto(
            phoneNumberId,
            accessToken,
            telefone,
            `Não há itens disponíveis em *${categoria}* no momento.`
        );
        await mostrarMenuCategorias(empresaId, phoneNumberId, accessToken, telefone, 0);
        return;
    }

    await enviarListaPaginada({
        phoneNumberId,
        accessToken,
        para: telefone,
        headerText: categoria,
        bodyText: `Selecione o produto/tamanho em *${categoria}*:`,
        buttonText: "Escolher item",
        prefixoId: "PROD",
        pagina,
        rows: produtos.map((prod) => ({
            id: `PROD_${prod.id}`,
            title: prod.nome,
            description: `Base R$ ${prod.precoBase.toFixed(2)}${
                prod.permiteFracionamento && prod.maxFracoes > 1
                    ? ` • até ${prod.maxFracoes} sabores`
                    : ""
            }`,
        })),
    });
}

async function mostrarMenuSabores(
    empresaId: number,
    item: ItemEmMontagem,
    phoneNumberId: string,
    accessToken: string,
    telefone: string,
    pagina = 0
) {
    const sabores = await prisma.sabor.findMany({
        where: { empresaId, disponivel: true },
    });

    const escolhidosIds = new Set(item.sabores.map((s) => s.saborId));
    const disponiveis = sabores.filter((s) => !escolhidosIds.has(s.id));

    const resumoAtual =
        item.sabores.length > 0
            ? `\nSabores já escolhidos (${item.sabores.length}/${item.maxFracoes}): ${item.sabores
                  .map((s) => s.nome)
                  .join(", ")}`
            : `\nEscolha até *${item.maxFracoes}* sabor(es) para *${item.produtoNome}*:`;

    if (disponiveis.length === 0) {
        await enviarBotoes(
            phoneNumberId,
            accessToken,
            telefone,
            `Não há mais sabores disponíveis.${resumoAtual}`,
            [{ id: "SABOR_CONCLUIR", title: "Avançar" }]
        );
        return;
    }

    await enviarListaPaginada({
        phoneNumberId,
        accessToken,
        para: telefone,
        headerText: `Sabores — ${item.produtoNome}`,
        bodyText: `${resumoAtual}\nPreço unitário estimado: *R$ ${calcularPrecoUnitarioItem(item).toFixed(2)}*`,
        buttonText: "Escolher sabor",
        prefixoId: "SAB",
        pagina,
        rows: disponiveis.map((sab) => ({
            id: `SAB_${sab.id}`,
            title: sab.nome,
            description: `+ R$ ${sab.preco.toFixed(2)}`,
        })),
    });
}

async function perguntarQuantidade(
    item: ItemEmMontagem,
    phoneNumberId: string,
    accessToken: string,
    telefone: string
) {
    const precoUnit = calcularPrecoUnitarioItem(item);
    const saboresFracoes = montarSaboresComFracao(item);
    const descSabores =
        saboresFracoes.length > 0
            ? `\nSabores: ${saboresFracoes
                  .map((sf) => `${Math.round(sf.fracao * 100)}% ${sf.nome}`)
                  .join(" + ")}`
            : "";

    await enviarBotoes(
        phoneNumberId,
        accessToken,
        telefone,
        `*${item.produtoNome}*${descSabores}\nValor unitário: *R$ ${precoUnit.toFixed(2)}*\n\nQual quantidade você deseja?`,
        [
            { id: "QTD_1", title: "1 unidade" },
            { id: "QTD_2", title: "2 unidades" },
            { id: "QTD_3", title: "3 unidades" },
        ]
    );
}

async function mostrarResumoCarrinho(
    carrinho: ItemPedidoEntrada[],
    phoneNumberId: string,
    accessToken: string,
    telefone: string
) {
    await enviarBotoes(
        phoneNumberId,
        accessToken,
        telefone,
        `🛒 *Seu Carrinho*\n\n${formatarResumoCarrinho(carrinho)}`,
        [
            { id: "CART_ADD", title: "+ Add item" },
            { id: "CART_FINISH", title: "Finalizar" },
            { id: "CART_CLEAR", title: "Limpar" },
        ]
    );
}

export async function processarMensagemBotWhatsapp(params: {
    empresaId: number;
    phoneNumberId: string;
    accessToken: string;
    telefoneCliente: string;
    mensagem: any;
}) {
    const { empresaId, phoneNumberId, accessToken, telefoneCliente, mensagem } = params;
    const { id: selecaoId, texto } = extrairEntradaUsuario(mensagem);

    const sessao = await prisma.sessaoWhatsapp.findUnique({
        where: {
            empresaId_telefone: {
                empresaId,
                telefone: telefoneCliente,
            },
        },
    });

    const estadoInicial: EstadoSessao = { carrinho: [], paginaAtual: 0 };
    let estado: EstadoSessao = sessao?.estadoJson
        ? ({ ...estadoInicial, ...(sessao.estadoJson as any) } as EstadoSessao)
        : estadoInicial;

    let etapa = sessao?.etapa || "INICIO";

    const salvarSessao = async (novaEtapa: string, novoEstado: EstadoSessao) => {
        etapa = novaEtapa;
        estado = novoEstado;
        await prisma.sessaoWhatsapp.upsert({
            where: {
                empresaId_telefone: {
                    empresaId,
                    telefone: telefoneCliente,
                },
            },
            update: {
                etapa: novaEtapa,
                estadoJson: novoEstado as any,
            },
            create: {
                empresaId,
                telefone: telefoneCliente,
                etapa: novaEtapa,
                estadoJson: novoEstado as any,
            },
        });
    };

    const limparSessao = async () => {
        await prisma.sessaoWhatsapp.deleteMany({
            where: { empresaId, telefone: telefoneCliente },
        });
    };

    if (["menu", "reiniciar", "cancelar", "oi", "olá", "ola"].includes(texto.toLowerCase()) && etapa === "INICIO") {
        await salvarSessao("MENU_CATEGORIAS", { ...estado, paginaAtual: 0 });
        await mostrarMenuCategorias(empresaId, phoneNumberId, accessToken, telefoneCliente, 0);
        return;
    }

    if (etapa === "INICIO") {
        await salvarSessao("MENU_CATEGORIAS", { ...estado, paginaAtual: 0 });
        await mostrarMenuCategorias(empresaId, phoneNumberId, accessToken, telefoneCliente, 0);
        return;
    }

    if (etapa === "MENU_CATEGORIAS") {
        const novaPagina = extrairPaginaSeNavegacao(selecaoId, "CAT");
        if (novaPagina !== null) {
            await salvarSessao("MENU_CATEGORIAS", { ...estado, paginaAtual: novaPagina });
            await mostrarMenuCategorias(empresaId, phoneNumberId, accessToken, telefoneCliente, novaPagina);
            return;
        }

        let categoriaEscolhida = "";
        if (selecaoId?.startsWith("CAT_")) {
            const partes = selecaoId.split("_");
            categoriaEscolhida = decodeURIComponent(partes.slice(2).join("_"));
        } else if (texto) {
            categoriaEscolhida = texto;
        }

        if (!categoriaEscolhida) {
            await mostrarMenuCategorias(
                empresaId,
                phoneNumberId,
                accessToken,
                telefoneCliente,
                estado.paginaAtual || 0
            );
            return;
        }

        await salvarSessao("ESCOLHENDO_PRODUTO", {
            ...estado,
            categoriaSelecionada: categoriaEscolhida,
            paginaAtual: 0,
        });
        await mostrarProdutosDaCategoria(
            empresaId,
            categoriaEscolhida,
            phoneNumberId,
            accessToken,
            telefoneCliente,
            0
        );
        return;
    }

    if (etapa === "ESCOLHENDO_PRODUTO") {
        const novaPagina = extrairPaginaSeNavegacao(selecaoId, "PROD");
        if (novaPagina !== null) {
            await salvarSessao("ESCOLHENDO_PRODUTO", { ...estado, paginaAtual: novaPagina });
            await mostrarProdutosDaCategoria(
                empresaId,
                estado.categoriaSelecionada || "",
                phoneNumberId,
                accessToken,
                telefoneCliente,
                novaPagina
            );
            return;
        }

        const produtoId = selecaoId?.startsWith("PROD_")
            ? selecaoId.replace("PROD_", "")
            : undefined;

        const produto = produtoId
            ? await prisma.produto.findFirst({
                  where: { id: produtoId, empresaId, disponivel: true },
              })
            : await prisma.produto.findFirst({
                  where: {
                      empresaId,
                      disponivel: true,
                      nome: { equals: texto, mode: "insensitive" },
                  },
              });

        if (!produto) {
            await enviarTexto(
                phoneNumberId,
                accessToken,
                telefoneCliente,
                "Opção não encontrada. Selecione um item da lista:"
            );
            await mostrarProdutosDaCategoria(
                empresaId,
                estado.categoriaSelecionada || "",
                phoneNumberId,
                accessToken,
                telefoneCliente,
                estado.paginaAtual || 0
            );
            return;
        }

        const itemEmMontagem: ItemEmMontagem = {
            produtoId: produto.id,
            produtoNome: produto.nome,
            precoBase: produto.precoBase,
            maxFracoes: produto.maxFracoes,
            permiteFracionamento: produto.permiteFracionamento,
            sabores: [],
        };

        if (produto.permiteFracionamento && produto.maxFracoes > 1) {
            await salvarSessao("ESCOLHENDO_SABORES", {
                ...estado,
                itemEmMontagem,
                paginaAtual: 0,
            });
            await mostrarMenuSabores(
                empresaId,
                itemEmMontagem,
                phoneNumberId,
                accessToken,
                telefoneCliente,
                0
            );
        } else {
            await salvarSessao("ESCOLHENDO_QUANTIDADE", {
                ...estado,
                itemEmMontagem,
            });
            await perguntarQuantidade(itemEmMontagem, phoneNumberId, accessToken, telefoneCliente);
        }
        return;
    }

    if (etapa === "ESCOLHENDO_SABORES" && estado.itemEmMontagem) {
        const item = {
            ...estado.itemEmMontagem,
            sabores: [...estado.itemEmMontagem.sabores],
        };

        const novaPagina = extrairPaginaSeNavegacao(selecaoId, "SAB");
        if (novaPagina !== null) {
            await salvarSessao("ESCOLHENDO_SABORES", { ...estado, paginaAtual: novaPagina });
            await mostrarMenuSabores(empresaId, item, phoneNumberId, accessToken, telefoneCliente, novaPagina);
            return;
        }

        if (selecaoId === "SABOR_MAIS") {
            await salvarSessao("ESCOLHENDO_SABORES", { ...estado, paginaAtual: 0 });
            await mostrarMenuSabores(empresaId, item, phoneNumberId, accessToken, telefoneCliente, 0);
            return;
        }

        if (selecaoId === "SABOR_CONCLUIR") {
            await salvarSessao("ESCOLHENDO_QUANTIDADE", {
                ...estado,
                itemEmMontagem: item,
            });
            await perguntarQuantidade(item, phoneNumberId, accessToken, telefoneCliente);
            return;
        }

        const saborId = selecaoId?.startsWith("SAB_")
            ? selecaoId.replace("SAB_", "")
            : undefined;

        const sabor = saborId
            ? await prisma.sabor.findFirst({
                  where: { id: saborId, empresaId, disponivel: true },
              })
            : await prisma.sabor.findFirst({
                  where: {
                      empresaId,
                      disponivel: true,
                      nome: { equals: texto, mode: "insensitive" },
                  },
              });

        if (!sabor) {
            await enviarTexto(
                phoneNumberId,
                accessToken,
                telefoneCliente,
                "Sabor não encontrado. Selecione uma opção da lista:"
            );
            await mostrarMenuSabores(
                empresaId,
                item,
                phoneNumberId,
                accessToken,
                telefoneCliente,
                estado.paginaAtual || 0
            );
            return;
        }

        item.sabores.push({
            saborId: sabor.id,
            nome: sabor.nome,
            preco: sabor.preco,
        });

        if (item.sabores.length >= item.maxFracoes) {
            await salvarSessao("ESCOLHENDO_QUANTIDADE", {
                ...estado,
                itemEmMontagem: item,
            });
            await perguntarQuantidade(item, phoneNumberId, accessToken, telefoneCliente);
        } else {
            await salvarSessao("ESCOLHENDO_SABORES", {
                ...estado,
                itemEmMontagem: item,
                paginaAtual: 0,
            });
            await enviarBotoes(
                phoneNumberId,
                accessToken,
                telefoneCliente,
                `Adicionado *${sabor.nome}* (${item.sabores.length}/${item.maxFracoes}). Deseja adicionar mais algum sabor?`,
                [
                    { id: "SABOR_MAIS", title: "+ Outro sabor" },
                    { id: "SABOR_CONCLUIR", title: "Não, avançar" },
                ]
            );
        }
        return;
    }

    if (etapa === "ESCOLHENDO_SABORES" && !estado.itemEmMontagem) {
        await salvarSessao("MENU_CATEGORIAS", { ...estado, paginaAtual: 0 });
        await mostrarMenuCategorias(empresaId, phoneNumberId, accessToken, telefoneCliente, 0);
        return;
    }

    if (etapa === "ESCOLHENDO_QUANTIDADE" && estado.itemEmMontagem) {
        let quantidade = 0;
        if (selecaoId === "QTD_1") quantidade = 1;
        else if (selecaoId === "QTD_2") quantidade = 2;
        else if (selecaoId === "QTD_3") quantidade = 3;
        else {
            const parsed = parseInt(texto, 10);
            if (!Number.isNaN(parsed) && parsed > 0 && parsed <= 50) {
                quantidade = parsed;
            }
        }

        if (!quantidade) {
            await enviarTexto(
                phoneNumberId,
                accessToken,
                telefoneCliente,
                "Informe uma quantidade válida (ex: 1, 2, 3) ou use os botões."
            );
            return;
        }

        const novoItem: ItemPedidoEntrada = {
            produtoId: estado.itemEmMontagem.produtoId,
            quantidade,
            precoCalculado: calcularPrecoUnitarioItem(estado.itemEmMontagem),
            saboresFracoes: montarSaboresComFracao(estado.itemEmMontagem),
        };

        const novoCarrinho = [...estado.carrinho, novoItem];

        await salvarSessao("CARRINHO", {
            ...estado,
            itemEmMontagem: undefined,
            carrinho: novoCarrinho,
        });

        await mostrarResumoCarrinho(novoCarrinho, phoneNumberId, accessToken, telefoneCliente);
        return;
    }

    if (etapa === "CARRINHO") {
        if (selecaoId === "CART_ADD" || texto.toLowerCase().includes("add")) {
            await salvarSessao("MENU_CATEGORIAS", { ...estado, paginaAtual: 0 });
            await mostrarMenuCategorias(empresaId, phoneNumberId, accessToken, telefoneCliente, 0);
            return;
        }

        if (selecaoId === "CART_CLEAR" || texto.toLowerCase().includes("limpar")) {
            await salvarSessao("MENU_CATEGORIAS", { carrinho: [], paginaAtual: 0 });
            await enviarTexto(phoneNumberId, accessToken, telefoneCliente, "Carrinho limpo.");
            await mostrarMenuCategorias(empresaId, phoneNumberId, accessToken, telefoneCliente, 0);
            return;
        }

        if (selecaoId === "CART_FINISH" || texto.toLowerCase().includes("finalizar")) {
            if (!estado.carrinho.length) {
                await salvarSessao("MENU_CATEGORIAS", { ...estado, paginaAtual: 0 });
                await mostrarMenuCategorias(empresaId, phoneNumberId, accessToken, telefoneCliente, 0);
                return;
            }

            const clienteExistente = await prisma.cliente.findUnique({
                where: {
                    empresaId_telefone: {
                        empresaId,
                        telefone: telefoneCliente,
                    },
                },
            });

            await salvarSessao("PEDINDO_NOME", {
                ...estado,
                nomeCliente: clienteExistente?.nome,
                enderecoCliente: clienteExistente?.endereco,
            });

            if (clienteExistente?.nome) {
                await enviarBotoes(
                    phoneNumberId,
                    accessToken,
                    telefoneCliente,
                    `Encontrei seu cadastro como *${clienteExistente.nome}*. Deseja manter esse nome ou digitar outro?`,
                    [
                        { id: "MANTER_NOME", title: "Manter nome" },
                        { id: "ALTERAR_NOME", title: "Digitar outro" },
                    ]
                );
            } else {
                await enviarTexto(
                    phoneNumberId,
                    accessToken,
                    telefoneCliente,
                    "Perfeito! Qual é o seu *nome completo* para a entrega?"
                );
            }
            return;
        }

        await mostrarResumoCarrinho(estado.carrinho, phoneNumberId, accessToken, telefoneCliente);
        return;
    }

    if (etapa === "PEDINDO_NOME") {
        if (selecaoId === "ALTERAR_NOME") {
            await enviarTexto(
                phoneNumberId,
                accessToken,
                telefoneCliente,
                "Digite o nome que você quer usar para a entrega:"
            );
            return;
        }

        const nomeFinal =
            selecaoId === "MANTER_NOME" && estado.nomeCliente
                ? estado.nomeCliente
                : texto;

        if (!nomeFinal || nomeFinal.length < 2) {
            await enviarTexto(
                phoneNumberId,
                accessToken,
                telefoneCliente,
                "Por favor, informe o seu nome."
            );
            return;
        }

        await salvarSessao("PEDINDO_ENDERECO", {
            ...estado,
            nomeCliente: nomeFinal,
        });

        if (estado.enderecoCliente) {
            await enviarBotoes(
                phoneNumberId,
                accessToken,
                telefoneCliente,
                `Endereço salvo: *${estado.enderecoCliente}*.\nDeseja entregar nesse endereço ou informar um novo?`,
                [
                    { id: "MANTER_END", title: "Usar este endereço" },
                    { id: "ALTERAR_END", title: "Novo endereço" },
                ]
            );
        } else {
            await enviarTexto(
                phoneNumberId,
                accessToken,
                telefoneCliente,
                "Agora informe o seu *endereço completo* (rua, número, bairro e ponto de referência):"
            );
        }
        return;
    }

    if (etapa === "PEDINDO_ENDERECO") {
        if (selecaoId === "ALTERAR_END") {
            await enviarTexto(
                phoneNumberId,
                accessToken,
                telefoneCliente,
                "Digite o endereço completo para entrega:"
            );
            return;
        }

        const enderecoFinal =
            selecaoId === "MANTER_END" && estado.enderecoCliente
                ? estado.enderecoCliente
                : texto;

        if (!enderecoFinal || enderecoFinal.length < 5) {
            await enviarTexto(
                phoneNumberId,
                accessToken,
                telefoneCliente,
                "Por favor, informe um endereço válido com rua e número."
            );
            return;
        }

        const novoEstado: EstadoSessao = {
            ...estado,
            enderecoCliente: enderecoFinal,
        };

        await salvarSessao("CONFIRMANDO_PEDIDO", novoEstado);

        const total = novoEstado.carrinho.reduce(
            (acc, i) => acc + i.precoCalculado * i.quantidade,
            0
        );

        await enviarBotoes(
            phoneNumberId,
            accessToken,
            telefoneCliente,
            `📋 *Resumo do Pedido*\n\n*Cliente:* ${novoEstado.nomeCliente}\n*Endereço:* ${enderecoFinal}\n\n${formatarResumoCarrinho(
                novoEstado.carrinho
            )}\n\n*Valor Total: R$ ${total.toFixed(2)}*\n\nConfirmar envio do pedido?`,
            [
                { id: "PEDIDO_CONFIRMAR", title: "Confirmar pedido" },
                { id: "PEDIDO_RECOMECAR", title: "Refazer" },
            ]
        );
        return;
    }

    if (etapa === "CONFIRMANDO_PEDIDO") {
        if (selecaoId === "PEDIDO_RECOMECAR" || texto.toLowerCase().includes("refazer")) {
            await salvarSessao("MENU_CATEGORIAS", { carrinho: [], paginaAtual: 0 });
            await mostrarMenuCategorias(empresaId, phoneNumberId, accessToken, telefoneCliente, 0);
            return;
        }

        if (selecaoId === "PEDIDO_CONFIRMAR" || texto.toLowerCase().includes("confirmar")) {
            const valorTotal = estado.carrinho.reduce(
                (acc, i) => acc + i.precoCalculado * i.quantidade,
                0
            );

            const pedidoCriado = await criarPedidoNoBanco({
                empresaId,
                cliente: {
                    telefone: telefoneCliente,
                    nome: estado.nomeCliente || "Cliente WhatsApp",
                    endereco: estado.enderecoCliente || "",
                },
                itens: estado.carrinho,
                observacoes: "Pedido realizado via WhatsApp",
                valorTotal,
            });

            await limparSessao();

            await enviarTexto(
                phoneNumberId,
                accessToken,
                telefoneCliente,
                `✅ *Pedido #${pedidoCriado.id} confirmado!*\n\nJá enviamos para a cozinha e o estoque foi atualizado. Em breve você receberá atualizações do status por aqui.`
            );
            return;
        }

        await enviarTexto(
            phoneNumberId,
            accessToken,
            telefoneCliente,
            "Toque em *Confirmar pedido* para finalizar ou *Refazer* para começar novamente."
        );
    }
}