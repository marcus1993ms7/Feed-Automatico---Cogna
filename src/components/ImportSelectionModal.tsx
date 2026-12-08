import React, { useState, useEffect } from 'react';
import { 
  FileSpreadsheet, 
  Layers, 
  Columns, 
  Check, 
  X, 
  ArrowRight, 
  ArrowLeft, 
  Search, 
  Hash, 
  Type, 
  Calendar, 
  CheckCircle,
  Table,
  CheckCircle2,
  Sparkles
} from 'lucide-react';
import { FileDataStructure, ColumnInfo } from '../types';

interface ImportSelectionModalProps {
  isOpen: boolean;
  onClose: () => void;
  structure: FileDataStructure;
  selectedSheetIndex: number;
  selectedIdColumn: string;
  onConfirm: (sheetIndex: number, idColumn: string) => void;
}

export const ImportSelectionModal: React.FC<ImportSelectionModalProps> = ({
  isOpen,
  onClose,
  structure,
  selectedSheetIndex,
  selectedIdColumn,
  onConfirm,
}) => {
  const [step, setStep] = useState<1 | 2>(1);
  const [currentSheetIdx, setCurrentSheetIdx] = useState<number>(selectedSheetIndex);
  const [currentColumn, setCurrentColumn] = useState<string>(selectedIdColumn);
  const [columnSearch, setColumnSearch] = useState('');

  // Sync state when structure or props change
  useEffect(() => {
    setCurrentSheetIdx(selectedSheetIndex);
    setCurrentColumn(selectedIdColumn);
    setStep(1);
  }, [isOpen, selectedSheetIndex, selectedIdColumn]);

  if (!isOpen || !structure || structure.sheets.length === 0) {
    return null;
  }

  const activeSheet = structure.sheets[currentSheetIdx] || structure.sheets[0];

  // Auto select default column if current column is not found in active sheet
  const activeHeaders = activeSheet.headers || [];
  if (activeHeaders.length > 0 && (!currentColumn || !activeHeaders.includes(currentColumn))) {
    const likelyId = activeHeaders.find((h) =>
      /^(id|sku|codigo|código|code|ref|referencia|referência)$/i.test(h.trim())
    );
    if (likelyId) {
      setCurrentColumn(likelyId);
    } else {
      setCurrentColumn(activeHeaders[0]);
    }
  }

  const filteredColumns = activeSheet.columnsInfo.filter((col) =>
    col.name.toLowerCase().includes(columnSearch.toLowerCase())
  );

  const handleSelectSheet = (idx: number) => {
    setCurrentSheetIdx(idx);
    const targetSheet = structure.sheets[idx];
    if (targetSheet && targetSheet.headers.length > 0) {
      const likelyId = targetSheet.headers.find((h) =>
        /^(id|sku|codigo|código|code|ref|referencia|referência)$/i.test(h.trim())
      );
      if (likelyId) {
        setCurrentColumn(likelyId);
      } else {
        setCurrentColumn(targetSheet.headers[0]);
      }
    }
  };

  const handleFinish = () => {
    onConfirm(currentSheetIdx, currentColumn);
    onClose();
  };

  const getTypeBadge = (type: ColumnInfo['type']) => {
    switch (type) {
      case 'Número':
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
            <Hash className="w-3 h-3" />
            Número
          </span>
        );
      case 'Data':
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200">
            <Calendar className="w-3 h-3" />
            Data
          </span>
        );
      case 'Booleano':
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
            <CheckCircle className="w-3 h-3" />
            Booleano
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
            <Type className="w-3 h-3" />
            Texto
          </span>
        );
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        
        {/* Modal Header */}
        <div className="p-5 md:p-6 bg-slate-900 text-white flex justify-between items-center border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-indigo-500/20 border border-indigo-400/30 rounded-xl flex items-center justify-center text-indigo-400 shrink-0">
              <FileSpreadsheet className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-bold text-lg text-white">Configurar Importação da Planilha</h3>
              <p className="text-xs text-slate-400">
                {structure.fileName} &bull; Selecione a aba e a coluna principal
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Step Wizard Nav */}
        <div className="bg-slate-50 border-b border-slate-200 px-6 py-3 flex items-center justify-between">
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => setStep(1)}
              className={`flex items-center gap-2 text-xs font-bold transition-all ${
                step === 1 ? 'text-indigo-600' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-extrabold ${
                step === 1 ? 'bg-indigo-600 text-white' : 'bg-slate-200 text-slate-600'
              }`}>
                1
              </div>
              Qual aba deseja usar?
            </button>

            <span className="text-slate-300 font-bold">&rarr;</span>

            <button
              type="button"
              onClick={() => setStep(2)}
              className={`flex items-center gap-2 text-xs font-bold transition-all ${
                step === 2 ? 'text-indigo-600' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-extrabold ${
                step === 2 ? 'bg-indigo-600 text-white' : 'bg-slate-200 text-slate-600'
              }`}>
                2
              </div>
              Qual coluna importar como ID?
            </button>
          </div>

          <div className="text-xs text-slate-500 font-medium hidden sm:block">
            Passo {step} de 2
          </div>
        </div>

        {/* Modal Body */}
        <div className="p-6 flex-grow overflow-y-auto space-y-6">
          {step === 1 ? (
            /* STEP 1: Select Sheet */
            <div className="space-y-4">
              <div className="bg-indigo-50 border border-indigo-100 p-4 rounded-2xl">
                <h4 className="font-bold text-indigo-950 text-sm flex items-center gap-2">
                  <Layers className="w-4 h-4 text-indigo-600" />
                  Passo 1: Selecione a aba (planilha) para importar
                </h4>
                <p className="text-xs text-indigo-800 mt-1">
                  Detectamos {structure.sheets.length} {structure.sheets.length === 1 ? 'aba' : 'abas'} nesta planilha. Clique em uma aba para selecionar os dados que deseja processar.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                {structure.sheets.map((sheet, idx) => {
                  const isSelected = idx === currentSheetIdx;
                  return (
                    <button
                      key={sheet.name}
                      type="button"
                      onClick={() => handleSelectSheet(idx)}
                      className={`p-5 rounded-2xl border text-left transition-all relative flex flex-col justify-between ${
                        isSelected
                          ? 'bg-indigo-50/90 border-indigo-500 ring-2 ring-indigo-500/20 shadow-sm'
                          : 'bg-white border-slate-200 hover:border-slate-300 hover:shadow-xs'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between mb-3">
                          <div className="w-9 h-9 rounded-xl bg-slate-100 flex items-center justify-center text-slate-700 font-bold">
                            <FileSpreadsheet className="w-5 h-5 text-indigo-600" />
                          </div>
                          {isSelected && (
                            <span className="w-6 h-6 rounded-full bg-indigo-600 text-white flex items-center justify-center">
                              <Check className="w-4 h-4" />
                            </span>
                          )}
                        </div>
                        <h5 className="font-bold text-slate-800 text-base truncate mb-1" title={sheet.name}>
                          {sheet.name}
                        </h5>
                        <p className="text-xs text-slate-500">
                          {sheet.totalRows.toLocaleString()} linhas &bull; {sheet.totalColumns} colunas
                        </p>
                      </div>

                      <div className="mt-4 pt-3 border-t border-slate-100 text-[11px] text-slate-400 font-mono truncate">
                        Colunas: {sheet.headers.slice(0, 3).join(', ')}{sheet.headers.length > 3 ? '...' : ''}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            /* STEP 2: Select ID Column */
            <div className="space-y-4">
              <div className="bg-indigo-50 border border-indigo-100 p-4 rounded-2xl flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                <div>
                  <h4 className="font-bold text-indigo-950 text-sm flex items-center gap-2">
                    <Columns className="w-4 h-4 text-indigo-600" />
                    Passo 2: Qual coluna deseja importar/usar como ID?
                  </h4>
                  <p className="text-xs text-indigo-800 mt-1">
                    Aba selecionada: <strong>{activeSheet.name}</strong> ({activeSheet.totalColumns} colunas disponíves)
                  </p>
                </div>

                <div className="relative w-full sm:w-64">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={columnSearch}
                    onChange={(e) => setColumnSearch(e.target.value)}
                    placeholder="Filtrar colunas..."
                    className="w-full pl-9 pr-3 py-1.5 bg-white border border-indigo-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>
              </div>

              {/* Columns Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 max-h-[300px] overflow-y-auto p-1">
                {filteredColumns.map((col) => {
                  const isSelected = currentColumn.trim().toLowerCase() === col.name.trim().toLowerCase();
                  return (
                    <div
                      key={col.name}
                      onClick={() => setCurrentColumn(col.name)}
                      className={`p-4 rounded-2xl border transition-all cursor-pointer flex flex-col justify-between ${
                        isSelected
                          ? 'bg-indigo-50/90 border-indigo-500 ring-2 ring-indigo-500/20 shadow-xs'
                          : 'bg-white border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <h5 className="font-bold text-slate-800 text-sm truncate flex items-center gap-1.5" title={col.name}>
                            <Table className="w-4 h-4 text-slate-400 shrink-0" />
                            {col.name}
                          </h5>
                          {getTypeBadge(col.type)}
                        </div>

                        <div className="text-[11px] text-slate-500 bg-slate-50 p-2 rounded-xl border border-slate-100 mt-2">
                          <span className="text-[10px] uppercase font-bold text-slate-400 block mb-1">Valores de amostra:</span>
                          <div className="flex flex-wrap gap-1 font-mono text-[11px] text-slate-700">
                            {col.samples.length > 0 ? (
                              col.samples.map((s, idx) => (
                                <span key={idx} className="bg-white px-1.5 py-0.5 rounded border border-slate-200 truncate max-w-[100px]">
                                  {s}
                                </span>
                              ))
                            ) : (
                              <span className="italic text-slate-400">Vazio</span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="mt-3 pt-2 border-t border-slate-100 flex items-center justify-between">
                        <span className="text-[11px] text-slate-400">
                          {col.nonEmptyCount} registros
                        </span>
                        <div className={`px-2.5 py-1 text-xs font-bold rounded-lg flex items-center gap-1 ${
                          isSelected ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600'
                        }`}>
                          {isSelected ? <Check className="w-3.5 h-3.5" /> : 'Selecionar'}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Data Preview Box */}
              {activeSheet.previewRows.length > 0 && (
                <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200">
                  <h5 className="text-xs font-bold text-slate-600 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                    Pré-visualização da coluna selecionada ({currentColumn})
                  </h5>
                  <div className="flex flex-wrap gap-2">
                    {activeSheet.previewRows.slice(0, 5).map((row, rIdx) => (
                      <div key={rIdx} className="bg-white px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-mono text-indigo-900 font-semibold shadow-2xs">
                        {String(row[currentColumn] ?? 'N/A')}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-4 md:p-5 bg-slate-50 border-t border-slate-200 flex justify-between items-center">
          {step === 2 ? (
            <button
              type="button"
              onClick={() => setStep(1)}
              className="px-4 py-2 bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5"
            >
              <ArrowLeft className="w-4 h-4" />
              Voltar para Escolha de Aba
            </button>
          ) : (
            <div />
          )}

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-slate-600 hover:text-slate-800 text-xs font-bold"
            >
              Cancelar
            </button>

            {step === 1 ? (
              <button
                type="button"
                onClick={() => setStep(2)}
                className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-md shadow-indigo-100 transition-all flex items-center gap-2 cursor-pointer"
              >
                Próximo: Escolher Coluna
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleFinish}
                className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-md shadow-emerald-100 transition-all flex items-center gap-2 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                Confirmar Seleção ({activeSheet.name} &bull; {currentColumn})
              </button>
            )}
          </div>
        </div>

      </div>
    </div>
  );
};
