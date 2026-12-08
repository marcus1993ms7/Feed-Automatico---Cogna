import React, { useState } from 'react';
import { 
  Table, 
  Layers, 
  Hash, 
  Type, 
  Calendar, 
  CheckCircle, 
  Eye, 
  Sliders, 
  Database,
  Sparkles,
  Search,
  Check,
  FileSpreadsheet
} from 'lucide-react';
import { FileDataStructure, ColumnInfo } from '../types';
import { formatFileSize } from '../utils/excelParser';

interface TableStructurePreviewProps {
  structure: FileDataStructure;
  selectedIdColumn: string;
  onSelectIdColumn: (colName: string) => void;
  onSheetChange: (index: number) => void;
}

export const TableStructurePreview: React.FC<TableStructurePreviewProps> = ({
  structure,
  selectedIdColumn,
  onSelectIdColumn,
  onSheetChange,
}) => {
  const [activeTab, setActiveTab] = useState<'columns' | 'data'>('columns');
  const [columnSearch, setColumnSearch] = useState('');

  const activeSheet = structure.sheets[structure.activeSheetIndex] || structure.sheets[0];

  if (!activeSheet) {
    return null;
  }

  const filteredColumns = activeSheet.columnsInfo.filter((col) =>
    col.name.toLowerCase().includes(columnSearch.toLowerCase())
  );

  const getTypeBadge = (type: ColumnInfo['type']) => {
    switch (type) {
      case 'Número':
        return (
          <span className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
            <Hash className="w-3 h-3" />
            Número
          </span>
        );
      case 'Data':
        return (
          <span className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200">
            <Calendar className="w-3 h-3" />
            Data
          </span>
        );
      case 'Booleano':
        return (
          <span className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
            <CheckCircle className="w-3 h-3" />
            Booleano
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
            <Type className="w-3 h-3" />
            Texto
          </span>
        );
    }
  };

  return (
    <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
      {/* Top Banner & Sheet Selection */}
      <div className="p-5 md:p-6 bg-slate-900 text-white flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-indigo-500/20 border border-indigo-400/30 rounded-xl flex items-center justify-center text-indigo-400 shrink-0">
            <FileSpreadsheet className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-bold text-lg text-white truncate max-w-xs md:max-w-md">
                {structure.fileName}
              </h3>
              <span className="text-xs bg-slate-800 text-slate-300 px-2 py-0.5 rounded-md font-mono border border-slate-700">
                {formatFileSize(structure.fileSize)}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Estrutura identificada automaticamente na planilha
            </p>
          </div>
        </div>

        {/* Sheet Switcher */}
        {structure.sheets.length > 1 && (
          <div className="flex items-center gap-1 bg-slate-800 p-1 rounded-xl border border-slate-700 max-w-full overflow-x-auto">
            <span className="text-xs text-slate-400 px-2 font-medium shrink-0">Abas:</span>
            {structure.sheets.map((sheet, idx) => (
              <button
                key={sheet.name}
                type="button"
                onClick={() => onSheetChange(idx)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap ${
                  idx === structure.activeSheetIndex
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-slate-300 hover:bg-slate-700'
                }`}
              >
                {sheet.name}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Metrics Header */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 p-4 md:p-6 bg-slate-50 border-b border-slate-200">
        <div className="bg-white p-3.5 rounded-2xl border border-slate-200/80 shadow-2xs flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
            <Database className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Total de Linhas</p>
            <p className="text-lg font-bold text-slate-800">{activeSheet.totalRows.toLocaleString()}</p>
          </div>
        </div>

        <div className="bg-white p-3.5 rounded-2xl border border-slate-200/80 shadow-2xs flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
            <Layers className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Total de Colunas</p>
            <p className="text-lg font-bold text-slate-800">{activeSheet.totalColumns}</p>
          </div>
        </div>

        <div className="bg-white p-3.5 rounded-2xl border border-slate-200/80 shadow-2xs flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center shrink-0">
            <Sliders className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Aba Ativa</p>
            <p className="text-sm font-bold text-slate-800 truncate max-w-[120px]">{activeSheet.name}</p>
          </div>
        </div>

        <div className="bg-white p-3.5 rounded-2xl border border-indigo-200 bg-indigo-50/30 shadow-2xs flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div className="overflow-hidden">
            <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Coluna de ID</p>
            <p className="text-sm font-bold text-indigo-700 truncate">
              {selectedIdColumn || 'Nenhuma'}
            </p>
          </div>
        </div>
      </div>

      {/* Tabs & Filters */}
      <div className="px-6 pt-4 border-b border-slate-200 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('columns')}
            className={`pb-3 px-4 text-sm font-bold border-b-2 flex items-center gap-2 transition-all ${
              activeTab === 'columns'
                ? 'border-indigo-600 text-indigo-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Layers className="w-4 h-4" />
            Estrutura de Colunas ({activeSheet.columnsInfo.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('data')}
            className={`pb-3 px-4 text-sm font-bold border-b-2 flex items-center gap-2 transition-all ${
              activeTab === 'data'
                ? 'border-indigo-600 text-indigo-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Eye className="w-4 h-4" />
            Pré-visualização dos Dados
          </button>
        </div>

        {activeTab === 'columns' && (
          <div className="relative mb-3 sm:mb-2 w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={columnSearch}
              onChange={(e) => setColumnSearch(e.target.value)}
              placeholder="Buscar coluna..."
              className="w-full pl-9 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
          </div>
        )}
      </div>

      {/* Content Area */}
      <div className="p-4 md:p-6 bg-slate-50/50 min-h-[280px]">
        {activeTab === 'columns' ? (
          <div className="space-y-3">
            <p className="text-xs text-slate-500 mb-3 flex items-center gap-1.5">
              <span>💡</span> Clique em <strong>"Usar como ID"</strong> na coluna correspondente aos nomes de imagem do Google Drive.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredColumns.map((col) => {
                const isSelected = selectedIdColumn.trim().toLowerCase() === col.name.trim().toLowerCase();

                return (
                  <div
                    key={col.name}
                    className={`p-4 rounded-2xl border transition-all flex flex-col justify-between ${
                      isSelected
                        ? 'bg-indigo-50/80 border-indigo-300 ring-2 ring-indigo-500/20 shadow-sm'
                        : 'bg-white border-slate-200 hover:border-slate-300 hover:shadow-2xs'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <h4 className="font-bold text-slate-800 text-sm truncate flex items-center gap-1.5">
                          <Table className="w-4 h-4 text-slate-400 shrink-0" />
                          <span className="truncate" title={col.name}>{col.name}</span>
                        </h4>
                        {getTypeBadge(col.type)}
                      </div>

                      {/* Sample values */}
                      <div className="mt-2 text-xs text-slate-500 bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                        <span className="text-[10px] uppercase font-bold text-slate-400 block mb-1">Amostra de dados:</span>
                        {col.samples.length > 0 ? (
                          <div className="flex flex-wrap gap-1 font-mono text-[11px] text-slate-700">
                            {col.samples.map((sample, sIdx) => (
                              <span key={sIdx} className="bg-white px-1.5 py-0.5 rounded border border-slate-200 truncate max-w-[120px]">
                                {sample}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="italic text-slate-400">Sem valores</span>
                        )}
                      </div>
                    </div>

                    <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
                      <span className="text-[11px] text-slate-500">
                        {col.nonEmptyCount} de {activeSheet.totalRows} preenchidos
                      </span>

                      <button
                        type="button"
                        onClick={() => onSelectIdColumn(col.name)}
                        className={`px-3 py-1.5 text-xs font-bold rounded-xl transition-all flex items-center gap-1 ${
                          isSelected
                            ? 'bg-indigo-600 text-white shadow-xs'
                            : 'bg-slate-100 text-slate-700 hover:bg-indigo-50 hover:text-indigo-600 border border-slate-200'
                        }`}
                      >
                        {isSelected ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            ID Selecionado
                          </>
                        ) : (
                          'Usar como ID'
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          /* Data Preview Table */
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
            <div className="overflow-x-auto max-h-[360px]">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-100 border-b border-slate-200 sticky top-0 z-10">
                    <th className="py-2.5 px-3 font-bold text-slate-400 w-12 text-center border-r border-slate-200">#</th>
                    {activeSheet.headers.map((header) => {
                      const isId = selectedIdColumn.trim().toLowerCase() === header.trim().toLowerCase();
                      return (
                        <th
                          key={header}
                          className={`py-2.5 px-3 font-bold border-r border-slate-200 whitespace-nowrap ${
                            isId ? 'bg-indigo-100 text-indigo-900' : 'text-slate-700'
                          }`}
                        >
                          <div className="flex items-center gap-1.5">
                            <span>{header}</span>
                            {isId && (
                              <span className="px-1.5 py-0.2 bg-indigo-600 text-white text-[10px] font-extrabold rounded-md uppercase">
                                ID
                              </span>
                            )}
                          </div>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-sans">
                  {activeSheet.previewRows.map((row, rIdx) => (
                    <tr key={rIdx} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-2 px-3 text-slate-400 font-mono text-[11px] text-center border-r border-slate-100 bg-slate-50/50">
                        {rIdx + 1}
                      </td>
                      {activeSheet.headers.map((header) => {
                        const isId = selectedIdColumn.trim().toLowerCase() === header.trim().toLowerCase();
                        const val = row[header];
                        return (
                          <td
                            key={header}
                            className={`py-2 px-3 border-r border-slate-100 whitespace-nowrap max-w-xs truncate ${
                              isId ? 'bg-indigo-50/40 font-semibold text-indigo-950' : 'text-slate-700'
                            }`}
                          >
                            {val !== undefined && val !== null ? String(val) : ''}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="p-3 bg-slate-50 border-t border-slate-200 flex justify-between items-center text-xs text-slate-500 font-medium">
              <span>Exibindo primeiras {activeSheet.previewRows.length} linhas de {activeSheet.totalRows}</span>
              <span className="text-[11px] text-slate-400">Tabela completa será processada no servidor</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
