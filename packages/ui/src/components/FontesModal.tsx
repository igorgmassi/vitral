import { useEffect, useState, type FormEvent } from 'react';
import { vincularFontesApi } from '../api';
import type { FontesExternasProjeto } from '../types';

interface Props {
  aberto: boolean;
  slugProjeto: string;
  fontesAtuais?: FontesExternasProjeto;
  aoFechar: () => void;
  aoNotificar: (msg: string) => void;
  aoAtualizar: () => void;
}

export function FontesModal({
  aberto,
  slugProjeto,
  fontesAtuais,
  aoFechar,
  aoNotificar,
  aoAtualizar,
}: Props) {
  const [pastaFederacao, setPastaFederacao] = useState('');
  const [pastaEvidencias, setPastaEvidencias] = useState('');
  const [pastasDocsTexto, setPastasDocsTexto] = useState('');
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (!aberto) return;
    setPastaFederacao(fontesAtuais?.pastaFederacao ?? '');
    setPastaEvidencias(fontesAtuais?.pastaEvidencias ?? '');
    setPastasDocsTexto((fontesAtuais?.pastasDocumentos ?? []).join('\n'));
  }, [aberto, fontesAtuais]);

  if (!aberto) return null;

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (salvando) return;
    setSalvando(true);
    try {
      const pastasDocumentos = pastasDocsTexto
        .split(/\r?\n/)
        .map(s => s.trim())
        .filter(Boolean);
      await vincularFontesApi({
        projeto: slugProjeto,
        pastaFederacao: pastaFederacao.trim(),
        pastaEvidencias: pastaEvidencias.trim(),
        pastasDocumentos,
      });
      aoNotificar('Fontes externas atualizadas');
      await Promise.resolve(aoAtualizar());
      aoFechar();
    } catch (err) {
      aoNotificar(`Erro ao vincular: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-xl rounded-lg border border-[#8a642c] bg-[#110d0e] shadow-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-white/[0.08] bg-[#1c1616] flex items-center justify-between">
          <div>
            <h2 className="font-serif-vitral text-base text-[#e2ba5d] tracking-wider">
              Fontes &amp; Pastas Vinculadas
            </h2>
            <p className="text-xs text-[#9e9183]">
              Aponte pastas existentes do projeto <span className="font-mono-vitral text-[#f2e7ce]">{slugProjeto}</span> sem alterar os arquivos originais.
            </p>
          </div>
          <button
            type="button"
            onClick={aoFechar}
            className="vitral-focus px-2.5 py-1 rounded border border-[#463a35] text-xs text-[#bfb3a4] hover:border-[#8a642c]"
          >
            Fechar
          </button>
        </div>

        <form onSubmit={salvar} className="p-5 space-y-4 text-xs">
          <div>
            <label className="block text-[#9e9183] mb-1">Pasta de Federação (registro, ordens, mural, changelog)</label>
            <input
              type="text"
              value={pastaFederacao}
              onChange={e => setPastaFederacao(e.target.value)}
              placeholder="Caminho da pasta de federação (opcional)"
              className="vitral-focus w-full bg-[#1c1616] border border-[#463a35] rounded px-3 py-2 font-mono-vitral text-[#f2e7ce]"
            />
          </div>

          <div>
            <label className="block text-[#9e9183] mb-1">Pasta de Evidências (capturas PNG/SVG)</label>
            <input
              type="text"
              value={pastaEvidencias}
              onChange={e => setPastaEvidencias(e.target.value)}
              placeholder="Caminho da pasta de evidências (opcional)"
              className="vitral-focus w-full bg-[#1c1616] border border-[#463a35] rounded px-3 py-2 font-mono-vitral text-[#f2e7ce]"
            />
          </div>

          <div>
            <label className="block text-[#9e9183] mb-1">
              Pastas de Documentação &amp; Mapas (uma por linha)
            </label>
            <textarea
              rows={3}
              value={pastasDocsTexto}
              onChange={e => setPastasDocsTexto(e.target.value)}
              placeholder="Uma pasta por linha (ex.: pasta raiz com contratos, pendências e mapas HTML/PNG)"
              className="vitral-focus w-full bg-[#1c1616] border border-[#463a35] rounded px-3 py-2 font-mono-vitral text-[#f2e7ce]"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/[0.08]">
            <button
              type="button"
              onClick={aoFechar}
              className="vitral-focus px-3.5 py-2 rounded border border-[#463a35] text-[#bfb3a4]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={salvando}
              className="vitral-focus px-4 py-2 rounded border border-[#8a642c] bg-[#961b26] hover:bg-[#b12330] disabled:opacity-50 font-medium text-[#f2e7ce]"
            >
              {salvando ? 'Salvando...' : 'Salvar vínculos'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
