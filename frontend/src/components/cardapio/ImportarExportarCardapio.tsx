import React, { useRef, useState } from "react";
import { api } from "../../services/api"; // Ajuste o caminho relativo se necessário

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
    onConcluirImportacao?: () => void;
}

export const ImportarExportarCardapio: React.FC<ImportarExportarCardapioProps> = ({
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
            const response = await api.get("/cardapio/planilha/exportar", {
                responseType: "blob",
            });

            const blob = new Blob([response.data], {
                type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            });
            const url = window.URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = "cardapio-pizzaria.xlsx";
            document.body.appendChild(link);
            link.click();
            link.remove();
            window.URL.revokeObjectURL(url);
        } catch (err: any) {
            setMensagemErro(
                err?.response?.data?.erro ||
                    err?.message ||
                    "Não foi possível baixar a planilha."
            );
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

            // O interceptor define Content-Type padrão como application/json;
            // ao enviar FormData, deixamos o browser/axios ajustar o multipart boundary corretamente
            const { data } = await api.post("/cardapio/planilha/importar", formData, {
                headers: {
                    "Content-Type": undefined,
                },
            });

            setRelatorio(data.relatorio);
            if (onConcluirImportacao) {
                onConcluirImportacao();
            }
        } catch (err: any) {
            setMensagemErro(
                err?.response?.data?.erro ||
                    err?.message ||
                    "Erro ao enviar planilha."
            );
        } finally {
            setImportando(false);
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
