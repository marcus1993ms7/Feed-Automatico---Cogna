import React, { useState } from 'react';
import { Image as ImageIcon, X, Search, ExternalLink, CheckCircle2 } from 'lucide-react';

export interface DriveImageFile {
  id: string;
  name: string;
  thumbnailUrl: string;
  driveUrl: string;
}

interface ImagesPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  images: DriveImageFile[];
  folderLink: string;
}

export const ImagesPreviewModal: React.FC<ImagesPreviewModalProps> = ({
  isOpen,
  onClose,
  images,
  folderLink,
}) => {
  const [searchTerm, setSearchTerm] = useState('');

  if (!isOpen) return null;

  const filteredImages = images.filter((img) =>
    img.name.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[85vh] flex flex-col overflow-hidden">
        
        {/* Header */}
        <div className="p-5 md:p-6 bg-slate-900 text-white flex justify-between items-center border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-indigo-500/20 border border-indigo-400/30 rounded-xl flex items-center justify-center text-indigo-400 shrink-0">
              <ImageIcon className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-bold text-lg text-white">Imagens na Pasta do Google Drive</h3>
              <p className="text-xs text-slate-400">
                {images.length} {images.length === 1 ? 'imagem encontrada' : 'imagens encontradas'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Filter Bar */}
        <div className="p-4 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row justify-between items-center gap-3">
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar imagem por nome..."
              className="w-full pl-9 pr-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          <div className="flex items-center gap-2">
            <a
              href={folderLink}
              target="_blank"
              rel="noreferrer"
              className="text-xs text-indigo-600 hover:text-indigo-800 font-bold flex items-center gap-1 bg-white px-3 py-1.5 rounded-xl border border-slate-200"
            >
              Abrir Pasta no Google Drive
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>

        {/* Image Grid */}
        <div className="p-6 flex-grow overflow-y-auto">
          {filteredImages.length === 0 ? (
            <div className="text-center py-12 text-slate-400">
              <ImageIcon className="w-12 h-12 mx-auto mb-3 opacity-40" />
              <p className="text-sm font-bold text-slate-600">Nenhuma imagem encontrada com esse nome</p>
              <p className="text-xs text-slate-400 mt-1">Tente pesquisar com outro termo.</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
              {filteredImages.map((img) => (
                <div
                  key={img.id}
                  className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs hover:shadow-md transition-all flex flex-col group"
                >
                  <div className="h-32 bg-slate-100 relative overflow-hidden flex items-center justify-center p-2">
                    <img
                      src={img.thumbnailUrl}
                      alt={img.name}
                      referrerPolicy="no-referrer"
                      className="max-h-full max-w-full object-contain rounded-lg transition-transform group-hover:scale-105"
                      onError={(e) => {
                        // Fallback icon if thumbnail cannot load
                        e.currentTarget.style.display = 'none';
                        const parent = e.currentTarget.parentElement;
                        if (parent) {
                          parent.classList.add('flex', 'items-center', 'justify-center');
                          parent.innerHTML = `<span class="text-xs text-slate-400 font-medium text-center p-2">Sem miniatura</span>`;
                        }
                      }}
                    />
                  </div>
                  <div className="p-2.5 bg-white flex-grow flex flex-col justify-between border-t border-slate-100">
                    <p className="text-xs font-bold text-slate-800 truncate" title={img.name}>
                      {img.name}
                    </p>
                    <a
                      href={img.driveUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[10px] text-indigo-600 font-bold hover:underline mt-1 flex items-center gap-0.5"
                    >
                      Ver no Drive
                      <ExternalLink className="w-2.5 h-2.5" />
                    </a>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex justify-between items-center text-xs text-slate-500 font-medium">
          <div className="flex items-center gap-1.5 text-emerald-700 font-semibold bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>Pronto para vincular com a planilha</span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold cursor-pointer transition-all shadow-xs"
          >
            Fechar
          </button>
        </div>

      </div>
    </div>
  );
};
