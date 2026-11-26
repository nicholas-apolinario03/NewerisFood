import DashboardLayout from "../layouts/DashboardLayout";
import { useState } from "react";
import { useSabores } from "../hooks/useSabores";
import { useCardapio } from "../hooks/useCardapio";
import { useEstoque } from "../hooks/useEstoque";
import { FormularioInsumo } from "../components/estoque/FormularioEstoque";
import { FormularioProduto } from "../components/cardapio/FormularioProdutos";
import { ListarEstoque } from "../components/estoque/ListaEstoque";
import { FormularioSabor } from "../components/sabores/FormularioSabor";
import { ImportarExportarCardapio } from "../components/cardapio/ImportarExportarCardapio";

import "../css/EstoqueEmpresa.css";

export function EstoqueEmpresa() {
    const { insumos, carregando, erro, cadastrarInsumo, excluirInsumo, recarregarEstoque } = useEstoque();
    const { produto, cadastrarProduto, recarregarProduto } = useCardapio();
    const { carregando: carregandoSabores, salvarSabor, recarregarSabores } = useSabores();

    const [exibirPlanilha, setExibirPlanilha] = useState(false);
    const [exibirFormularioTipos, setExibirFormularioTipos] = useState(false);
    const [exibirFormularioSabores, setExibirFormularioSabores] = useState(false);
    const [exibirFormularioEstoque, setExibirFormularioEstoque] = useState(false);

    const apiUrl = import.meta.env.VITE_API_URL || "";
    const token = localStorage.getItem("token") || "";

    const categoriasExistentes = Array.from(
        new Set(produto.map((p) => p.categoria).filter(Boolean))
    );

    const handleConcluirImportacao = async () => {
        await Promise.all([
            recarregarProduto(),
            recarregarSabores(),
            recarregarEstoque(),
        ]);
    };

    return (
        <DashboardLayout>
            {erro && (
                <div className="estoque-empresa__alerta-erro">
                    {erro}
                </div>
            )}

            <div className="estoque-empresa">
                <div className="estoque-empresa__coluna-esquerda">
                    {/* 0. Importar / Exportar Cardápio em Massa (.xlsx) */}
                    <div className="estoque-empresa__bloco-formulario">
                        <div
                            className="estoque-empresa__cabecalho-formulario"
                            onClick={() => setExibirPlanilha(!exibirPlanilha)}
                        >
                            <h3 className="estoque-empresa__subtitulo">
                                📊 Importar / Exportar Cardápio (.xlsx)
                            </h3>
                            <span className="estoque-empresa__indicador">
                                {exibirPlanilha ? "▲ Recolher" : "▼ Expandir"}
                            </span>
                        </div>

                        {exibirPlanilha && (
                            <div className="estoque-empresa__conteudo-formulario">
                                <ImportarExportarCardapio
                                    apiUrl={apiUrl}
                                    token={token}
                                    onConcluirImportacao={handleConcluirImportacao}
                                />
                            </div>
                        )}
                    </div>

                    {/* 1. Formulário de Produto Base */}
                    <div className="estoque-empresa__bloco-formulario">
                        <div
                            className="estoque-empresa__cabecalho-formulario"
                            onClick={() => setExibirFormularioTipos(!exibirFormularioTipos)}
                        >
                            <h3 className="estoque-empresa__subtitulo">
                                ➕ Adicionar ao Cardápio (Produto Base)
                            </h3>
                            <span className="estoque-empresa__indicador">
                                {exibirFormularioTipos ? "▲ Recolher" : "▼ Expandir"}
                            </span>
                        </div>

                        {exibirFormularioTipos && (
                            <div className="estoque-empresa__conteudo-formulario">
                                <FormularioProduto
                                    insumosDisponiveis={insumos}
                                    categorias={categoriasExistentes}
                                    aoSalvar={cadastrarProduto}
                                    carregando={carregando}
                                />
                            </div>
                        )}
                    </div>

                    {/* 2. Formulário de Sabores */}
                    <div className="estoque-empresa__bloco-formulario">
                        <div
                            className="estoque-empresa__cabecalho-formulario"
                            onClick={() => setExibirFormularioSabores(!exibirFormularioSabores)}
                        >
                            <h3 className="estoque-empresa__subtitulo">
                                ➕ Adicionar Sabores
                            </h3>
                            <span className="estoque-empresa__indicador">
                                {exibirFormularioSabores ? "▲ Recolher" : "▼ Expandir"}
                            </span>
                        </div>

                        {exibirFormularioSabores && (
                            <div className="estoque-empresa__conteudo-formulario">
                                <FormularioSabor
                                    insumosDisponiveis={insumos}
                                    aoSalvar={salvarSabor}
                                    carregando={carregandoSabores}
                                />
                            </div>
                        )}
                    </div>

                    {/* 3. Formulário de Insumos / Estoque */}
                    <div className="estoque-empresa__bloco-formulario">
                        <div
                            className="estoque-empresa__cabecalho-formulario"
                            onClick={() => setExibirFormularioEstoque(!exibirFormularioEstoque)}
                        >
                            <h3 className="estoque-empresa__subtitulo">
                                ➕ Adicionar Insumo ao Estoque
                            </h3>
                            <span className="estoque-empresa__indicador">
                                {exibirFormularioEstoque ? "▲ Recolher" : "▼ Expandir"}
                            </span>
                        </div>

                        {exibirFormularioEstoque && (
                            <div className="estoque-empresa__conteudo-formulario">
                                <FormularioInsumo
                                    aoSalvar={cadastrarInsumo}
                                    carregando={carregando}
                                />
                            </div>
                        )}
                    </div>
                </div>

                <div className="estoque-empresa__coluna-direita">
                    <h2 className="estoque-empresa__titulo">📦 Lista de Insumos em Estoque</h2>
                    <ListarEstoque insumos={insumos} onExcluir={excluirInsumo} />
                </div>
            </div>
        </DashboardLayout>
    );
}