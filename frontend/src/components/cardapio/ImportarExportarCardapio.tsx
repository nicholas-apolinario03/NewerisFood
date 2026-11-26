import React, { useRef, useState } from "react";

interface ErroLinhaPlanilha {
    aba: "Produtos" | "Sabores";
    linha: number;
    motivo: string;
}

interface RelatorioImportacao {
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

interface ImportarExportarCardapioProps {
    apiUrl: string; // Ex: import.meta.env.VITE_API_URL
    token: string;  // Token JWT da empresa autenticada
    onConcluirImportacao?: () => void; // Opcional: recarrega produtos/sabores na tela
}

export const ImportarExportarCardapio: React.FC<ImportarExportarCardapioProps> = ({
    apiUrl,
    token,
    onConcluirImportacao,
}) => {
    const inputFileRef = useRef<HTMLInputElement | null>(null);
    const [baixando, setBaixando] = useState(false);
    const [importando, setImportando] = useState(false);
    const [relatorio, setRelatorio] = useState<RelatorioImportacao | null>(null);
    const [mensagemErro, setMensagemErro] = useState<string | null>(null);

    const handleBaixarPlanilha = async () => {
        setMensagemErro(null);
        setBaixando(true);
        try {
            const response = await fetch(`${apiUrl}/cardapio/planilha/exportar`, {
                method: "GET",
                headers: {
                    Authorization: `Bearer ${token}`,
                },
            });

            if (!response.ok) {
                throw new Error("Não foi possível baixar a planilha.");
            }

            const blob = await response.blob();
            const url = window.URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = "cardapio-pizzaria.xlsx";
            document.body.appendChild(link);
            link.click();
            link.remove();
            window.URL.revokeObjectURL(url);
        } catch (err: any) {
            setMensagemErro(err?.message || "Erro ao baixar planilha.");
        } finally {
            setBaixando(false);
        }
    };

    const handleSelecionarArquivo = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const arquivo = e.target.files?.[0];
        if (!arquivo) return;

        setMensagemErro(null);
        setRelatorio(null);
        setImportando(true);

        try {
            const formData = new FormData();
            formData.append("arquivo", arquivo);

            const response = await fetch(`${apiUrl}/cardapio/planilha/importar`, {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${token}`,
                },
                body: formData,
            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data?.erro || "Falha ao importar planilha.");
            }

            setRelatorio(data.relatorio);
            if (onConcluirImportacao) {
                onConcluirImportacao();
            }
        } catch (err: any) {
            setMensagemErro(err?.message || "Erro ao enviar planilha.");
        } finally {
            setImportando(false);
            // Limpa o input para permitir reenviar o mesmo arquivo se o usuário corrigir e salvar de novo
            if (inputFileRef.current) {
                inputFileRef.current.value = "";
            }
        }
    };

    return (
        <div className="space-y-4 rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h3 className="text-base font-semibold text-gray-900">
                        Cardápio em Massa (Excel .xlsx)
                    </h3>
                    <p className="text-sm text-gray-600">
                        Baixe sua planilha atual com o cardápio da loja, edite preços ou adicione itens e reenvie.
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <button
                        type="button"
                        onClick={handleBaixarPlanilha}
                        disabled={baixando || importando}
                        className="rounded-lg border border-gray-300 bg-gray-50 px-4 py-2 text-sm font-medium text-gray-800 hover:bg-gray-100 disabled:opacity-50"
                    >
                        {baixando ? "Baixando..." : "Baixar Planilha (.xlsx)"}
                    </button>

                    <button
                        type="button"
                        onClick={() => inputFileRef.current?.click()}
                        disabled={baixando || importando}
                        className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                        {importando ? "Importando..." : "Importar Planilha (.xlsx)"}
                    </button>

                    <input
                        ref={inputFileRef}
                        type="file"
                        accept=".xlsx"
                        onChange={handleSelecionarArquivo}
                        className="hidden"
                    />
                </div>
            </div>

            {mensagemErro && (
                <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                    {mensagemErro}
                </div>
            )}

            {relatorio && (
                <div className="space-y-3 rounded-lg border border-gray-200 bg-gray-50 p-4 text-sm">
                    <div className="font-semibold text-gray-900">Resumo da importação</div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="rounded-lg border border-gray-200 bg-white p-3">
                            <div className="font-medium text-gray-800">Produtos</div>
                            <div className="mt-1 text-gray-600">
                                Criados: <strong>{relatorio.produtos.criados}</strong> • Atualizados:{" "}
                                <strong>{relatorio.produtos.atualizados}</strong> • Sem alteração:{" "}
                                <strong>{relatorio.produtos.semAlteracao}</strong>
                            </div>
                        </div>

                        <div className="rounded-lg border border-gray-200 bg-white p-3">
                            <div className="font-medium text-gray-800">Sabores</div>
                            <div className="mt-1 text-gray-600">
                                Criados: <strong>{relatorio.sabores.criados}</strong> • Atualizados:{" "}
                                <strong>{relatorio.sabores.atualizados}</strong> • Sem alteração:{" "}
                                <strong>{relatorio.sabores.semAlteracao}</strong>
                            </div>
                        </div>
                    </div>

                    {relatorio.erros.length > 0 && (
                        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3">
                            <div className="font-semibold text-amber-900">
                                Linhas ignoradas ({relatorio.erros.length})
                            </div>
                            <ul className="mt-1.5 list-disc space-y-1 pl-5 text-amber-800">
                                {relatorio.erros.map((err, idx) => (
                                    <li key={idx}>
                                        <strong>{err.aba} — Linha {err.linha}:</strong> {err.motivo}
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
};