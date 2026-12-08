import React, { useState, useEffect, useMemo } from 'react';
import * as xlsx from 'xlsx';
import { 
  Key, 
  Link as LinkIcon, 
  Search, 
  Image as ImageIcon, 
  ExternalLink, 
  Eye, 
  EyeOff, 
  CheckCircle2, 
  AlertCircle, 
  RefreshCw,
  Copy,
  Check,
  Download,
  Folder,
  BookOpen,
  GraduationCap,
  Sparkles,
  Plus,
  FileSpreadsheet,
  Mail
} from 'lucide-react';
import { ImagesPreviewModal, DriveImageFile } from './components/ImagesPreviewModal';
import { GmailAlertModal } from './components/GmailAlertModal';
import { FileDataStructure } from './types';
import { parseExcelFile } from './utils/excelParser';
import {
  CourseRecord,
  POS_DURATIONS,
  GRAD_MODALITIES,
  normalizeCourseRecord,
} from './utils/courseNormalization';

type Course = CourseRecord;

function formatToBRDate(dateStr: string | null | undefined): string {
  if (!dateStr) return '';
  const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (match) {
    return `${match[3]}/${match[2]}/${match[1]}`;
  }
  try {
    const d = new Date(dateStr);
    if (!isNaN(d.getTime())) {
      const day = String(d.getDate()).padStart(2, '0');
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const year = d.getFullYear();
      return `${day}/${month}/${year}`;
    }
  } catch (_) {}
  return dateStr;
}

export default function App() {
  const [folderLink, setFolderLink] = useState(() => {
    try {
      return localStorage.getItem('drive_folder_link') || '';
    } catch (_) {
      return '';
    }
  });

  const [isSearchingImages, setIsSearchingImages] = useState(false);
  const [driveImages, setDriveImages] = useState<{ count: number; files: DriveImageFile[] } | null>(null);
  const [imagesSearchError, setImagesSearchError] = useState<string | null>(null);
  const [imagesSearchSuccess, setImagesSearchSuccess] = useState<string | null>(null);

  // Courses state
  const [courses, setCourses] = useState<Course[]>([]);
  const [isLoadingCourses, setIsLoadingCourses] = useState(false);
  const [courseError, setCourseError] = useState<string | null>(null);
  const [courseFilter, setCourseFilter] = useState('');
  const [copiedCourseName, setCopiedCourseName] = useState<string | null>(null);
  const [lastCourseUpdate, setLastCourseUpdate] = useState<string | null>(null);
  const [newCoursesAlert, setNewCoursesAlert] = useState<string | null>(null);
  const [removedCourses, setRemovedCourses] = useState<Course[]>([]);
  const [baselineDate, setBaselineDate] = useState<string | null>(null);
  const [showRemoved, setShowRemoved] = useState(false);
  const [isScrapeFallbackActive, setIsScrapeFallbackActive] = useState(false);
  const [courseDataSource, setCourseDataSource] = useState<'parametrizador' | 'scraper' | 'cache_local' | 'unavailable' | null>(null);
  const [isGmailAlertModalOpen, setIsGmailAlertModalOpen] = useState(false);

  // Custom Spreadsheet upload states
  const [uploadedStructure, setUploadedStructure] = useState<FileDataStructure | null>(null);
  const [customIdColumn, setCustomIdColumn] = useState<string>('');
  const [customNameColumn, setCustomNameColumn] = useState<string>('');
  const [customAreaColumn, setCustomAreaColumn] = useState<string>('');
  const [customSheetIndex, setCustomSheetIndex] = useState<number>(0);
  const [customFilter, setCustomFilter] = useState('');
  const [customCurrentPage, setCustomCurrentPage] = useState(1);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [showOnlyMissingImages, setShowOnlyMissingImages] = useState(false);
  const [customTitlePrefix, setCustomTitlePrefix] = useState<'pos' | 'graduacao' | 'none'>('pos');

  type TabId =
    | 'pos_anhanguera'
    | 'pos_unopar'
    | 'graduacao_anhanguera'
    | 'graduacao_unopar'
    | 'graduacao_unime'
    | 'graduacao_unic'
    | 'graduacao_pitagoras'
    | 'graduacao_uniderp'
    | 'planilha_personalizada';

  const VALID_TABS: TabId[] = [
    'pos_anhanguera',
    'pos_unopar',
    'graduacao_anhanguera',
    'graduacao_unopar',
    'graduacao_unime',
    'graduacao_unic',
    'graduacao_pitagoras',
    'graduacao_uniderp',
    'planilha_personalizada',
  ];

  const [selectedTab, setSelectedTab] = useState<TabId>(() => {
    try {
      const saved = localStorage.getItem('selected_tab') as TabId;
      return VALID_TABS.includes(saved) ? saved : 'pos_anhanguera';
    } catch (_) {
      return 'pos_anhanguera';
    }
  });

  const getTabConfig = (tab: string) => {
    switch (tab) {
      case 'pos_unopar': return { brand: 'unopar', level: 'pos-graduacao', label: 'Pós Unopar', domain: 'unopar.com.br', inscricaoBase: 'https://cursos.unopar.com.br' };
      case 'graduacao_anhanguera': return { brand: 'anhanguera', level: 'graduacao', label: 'Graduação Anhanguera', domain: 'anhanguera.com', inscricaoBase: 'https://cursos.anhanguera.com' };
      case 'graduacao_unopar': return { brand: 'unopar', level: 'graduacao', label: 'Graduação Unopar', domain: 'unopar.com.br', inscricaoBase: 'https://cursos.unopar.com.br' };
      case 'graduacao_unime': return { brand: 'unime', level: 'graduacao', label: 'Graduação Unime', domain: 'unime.edu.br', inscricaoBase: 'https://www.unime.edu.br' };
      case 'graduacao_unic': return { brand: 'unic', level: 'graduacao', label: 'Graduação Unic', domain: 'unic.com.br', inscricaoBase: 'https://www.unic.com.br' };
      case 'graduacao_pitagoras': return { brand: 'pitagoras', level: 'graduacao', label: 'Graduação Pitágoras', domain: 'pitagoras.com.br', inscricaoBase: 'https://www.pitagoras.com.br' };
      case 'graduacao_uniderp': return { brand: 'uniderp', level: 'graduacao', label: 'Graduação Uniderp', domain: 'uniderp.com.br', inscricaoBase: 'https://www.uniderp.com.br' };
      case 'planilha_personalizada': return { brand: 'custom', level: 'custom', label: 'Planilha Personalizada', domain: '', inscricaoBase: '' };
      default: return { brand: 'anhanguera', level: 'pos-graduacao', label: 'Pós Anhanguera', domain: 'anhanguera.com', inscricaoBase: 'https://cursos.anhanguera.com' };
    }
  };

  // Set of course IDs that are newly added
  const [newCourseIds, setNewCourseIds] = useState<Set<string>>(() => {
    try {
      const tab = localStorage.getItem('selected_tab') || 'pos_anhanguera';
      const saved = localStorage.getItem(`${tab}_new_courses`);
      return saved ? new Set(JSON.parse(saved)) : new Set();
    } catch (_) {
      return new Set();
    }
  });

  const handleFetchCourses = async (tabParam?: any) => {
    const tab = (typeof tabParam === 'string' ? tabParam : null) || selectedTab;
    const { brand, level } = getTabConfig(tab);
    
    setIsLoadingCourses(true);
    setCourseError(null);
    setNewCoursesAlert(null);

    try {
      const res = await fetch(`/api/fetch-courses?brand=${brand}&level=${level}`);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Erro ao buscar cursos.');
      }

      setIsScrapeFallbackActive(!!data.isFallback);
      setCourseDataSource(data.dataSource || (data.isFallback ? 'cache_local' : 'scraper'));

      const fetchedList: Course[] = (data.courses || [])
        .map((c: any) => normalizeCourseRecord(c, brand, level, data.dataSource))
        .sort((a: Course, b: Course) =>
          a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' })
        );

      // Handle historical data from server
      if (data.history) {
        const serverNewIds = new Set<string>((data.history.added || []).map((c: any) => c.id));
        setNewCourseIds(serverNewIds);
        setRemovedCourses(data.history.removed || []);
        setBaselineDate(data.history.baselineDate);
        
        if (data.history.addedCount > 0 || data.history.removedCount > 0) {
          let alertMsg = `Comparação com 5 dias atrás (${formatToBRDate(data.history.baselineDate)}): `;
          if (data.history.addedCount > 0) alertMsg += `✨ ${data.history.addedCount} novo(s) curso(s). `;
          if (data.history.removedCount > 0) alertMsg += `🗑️ ${data.history.removedCount} removido(s).`;
          setNewCoursesAlert(alertMsg);
        } else {
          setNewCoursesAlert(`Nenhuma alteração detectada nos últimos 5 dias.`);
        }

        try {
          localStorage.setItem(`${tab}_new_courses`, JSON.stringify(Array.from(serverNewIds)));
        } catch (_) {}
      } else {
        // Fallback to local storage logic if history not available
        setCourses((prevCourses) => {
          const knownIds = new Set<string>();
          
          try {
            const savedKnown = localStorage.getItem(`${tab}_known_courses`);
            if (savedKnown) {
              const knownArray: any[] = JSON.parse(savedKnown);
              knownArray.forEach(c => {
                if (typeof c === 'string') knownIds.add(c);
                else if (c && c.id) knownIds.add(c.id);
              });
            }
          } catch (_) {}

          const newlyAdded = fetchedList.filter((c) => !knownIds.has(c.id));

          if (newlyAdded.length > 0) {
            const nextNew = new Set(newlyAdded.map(c => c.id));
            setNewCourseIds(nextNew);
            try {
              localStorage.setItem(`${tab}_new_courses`, JSON.stringify(Array.from(nextNew)));
            } catch (_) {}
            setNewCoursesAlert(`✨ Lista ${getTabConfig(tab).label} atualizada! ${newlyAdded.length} novo(s) curso(s) encontrado(s).`);
          } else {
            setNewCourseIds(new Set()); 
            try {
              localStorage.removeItem(`${tab}_new_courses`);
            } catch (_) {}
            setNewCoursesAlert(`A lista ${getTabConfig(tab).label} já está atualizada.`);
          }

          return fetchedList;
        });
      }

      setCourses(fetchedList);
      try {
        localStorage.setItem(`${tab}_known_courses`, JSON.stringify(fetchedList));
      } catch (_) {}

      if (data.updatedAt) {
        const date = new Date(data.updatedAt);
        setLastCourseUpdate(date.toLocaleString('pt-BR', { 
          day: '2-digit', 
          month: '2-digit', 
          year: 'numeric',
          hour: '2-digit', 
          minute: '2-digit' 
        }));
      } else {
        setLastCourseUpdate(new Date().toLocaleString('pt-BR', { 
          day: '2-digit', 
          month: '2-digit', 
          year: 'numeric',
          hour: '2-digit', 
          minute: '2-digit' 
        }));
      }
    } catch (err: any) {
      setCourseError(err.message || 'Não foi possível carregar a lista de cursos.');
    } finally {
      setIsLoadingCourses(false);
    }
  };

  const loadScrapedCourses = async (tabParam?: string): Promise<boolean> => {
    const tab = tabParam || selectedTab;
    const { brand, level } = getTabConfig(tab);
    try {
      const res = await fetch(`/api/scraped-courses?brand=${brand}&level=${level}`);
      if (res.ok) {
        const data = await res.json();
        const courseList = data.courses || [];
        if (Array.isArray(courseList) && courseList.length > 0) {
          const normalized = courseList
            .map((c: any) => normalizeCourseRecord(c, brand, level, data.dataSource || 'cache_local'))
            .sort((a: Course, b: Course) => a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' }));
          setCourses(normalized);
          setCourseDataSource(data.dataSource || 'cache_local');
          setIsScrapeFallbackActive((data.dataSource || 'cache_local') === 'cache_local');
          
          if (data.updatedAt) {
            const date = new Date(data.updatedAt);
            setLastCourseUpdate(date.toLocaleString('pt-BR', { 
              day: '2-digit', 
              month: '2-digit', 
              year: 'numeric',
              hour: '2-digit', 
              minute: '2-digit' 
            }));
          } else {
            setLastCourseUpdate('Data desconhecida');
          }
          
          try {
            const saved = localStorage.getItem(`${tab}_new_courses`);
            if (saved) {
              setNewCourseIds(new Set(JSON.parse(saved)));
            } else {
              setNewCourseIds(new Set());
            }
          } catch (_) {}
          return true;
        } else {
          setCourses([]);
          setNewCourseIds(new Set());
        }
      }
    } catch (e) {
      console.error('Failed to load scraped courses:', e);
    }
    return false;
  };

  // Initial load or tab change
  useEffect(() => {
    try {
      localStorage.setItem('selected_tab', selectedTab);
    } catch (_) {}
    setSelectedArea('Todas as Áreas');
    setGlobalDuration('Todas');
    setGlobalModality('Todas');
    setShowOnlyWithoutImage(false);
    setShowOnlyNew(false);
    setCurrentPage(1);
    setNewCoursesAlert(null);
    setCourseError(null);
    setRemovedCourses([]);
    setShowRemoved(false);
    setIsScrapeFallbackActive(false);
    setCourseDataSource(null);

    if (selectedTab !== 'planilha_personalizada') {
      loadScrapedCourses(selectedTab).then((loaded) => {
        if (!loaded) {
          handleFetchCourses(selectedTab);
        }
      });
    }
  }, [selectedTab]);

  // Persist folder link in localStorage automatically
  useEffect(() => {
    try {
      if (folderLink) {
        localStorage.setItem('drive_folder_link', folderLink);
      } else {
        localStorage.removeItem('drive_folder_link');
      }
    } catch (_) {}
  }, [folderLink]);

  const handleFetchImages = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();

    if (!folderLink) {
      setImagesSearchError('Por favor, insira o link da pasta do Google Drive.');
      setImagesSearchSuccess(null);
      return;
    }

    setIsSearchingImages(true);
    setImagesSearchError(null);
    setImagesSearchSuccess(null);

    try {
      const res = await fetch('/api/list-images', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ folderLink }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Erro ao buscar imagens no Google Drive.');
      }

      setDriveImages(data);
      const loadedCount = data.count !== undefined ? data.count : (data.files ? data.files.length : 0);
      setImagesSearchSuccess(`Sucesso! ${loadedCount} imagens foram carregadas e vinculadas aos cursos correspondentes.`);
    } catch (err: any) {
      setImagesSearchError(err.message || 'Falha ao buscar imagens.');
      setImagesSearchSuccess(null);
    } finally {
      setIsSearchingImages(false);
    }
  };

  const handleCopyCourse = (name: string) => {
    navigator.clipboard.writeText(name);
    setCopiedCourseName(name);
    setTimeout(() => setCopiedCourseName(null), 2000);
  };

  const handleAddCoursePrompt = () => {
    const name = window.prompt('Insira o nome do novo curso de pós-graduação:');
    if (name && name.trim()) {
      const trimmed = name.trim();
      const newCourse: Course = {
        nome: trimmed,
        area: 'Manual',
        id: `manual-${Date.now()}`,
        modalidade: 'Pós-graduação',
        duracao: 'N/A',
        preco: 'N/A',
        url: 'https://www.anhanguera.com/cursos/pos-graduacao/',
        duracoesDisponiveis: [],
        modalidadesDisponiveis: [],
      };
      
      if (!courses.find(c => c.nome === trimmed)) {
        setCourses(prev => [newCourse, ...prev]);
        setNewCourseIds(prev => {
          const next = new Set(prev);
          next.add(newCourse.id);
          try {
            localStorage.setItem('anhanguera_new_courses', JSON.stringify(Array.from(next)));
          } catch (_) {}
          return next;
        });
        setNewCoursesAlert(`✨ O curso "${trimmed}" foi adicionado com sucesso e marcado com a tag NOVO!`);
      } else {
        alert('Este curso já está presente na lista.');
      }
    }
  };

  const formatCourseName = (name: string, abbreviate = false) => {
    // Remove common prefixes
    let formatted = name
      .replace(/^PÓS-GRADUAÇÃO LATO SENSU EM /i, '')
      .replace(/^PÓS-GRADUAÇÃO EM /i, '')
      .replace(/^PÓS GRADUAÇÃO EM /i, '')
      .replace(/^GRADUAÇÃO EM /i, '')
      .replace(/^CURSO DE /i, '')
      .trim();

    // Optionally abbreviate "Administração" to "Adm."
    formatted = abbreviate ? formatted.replace(/Administração/gi, 'Adm.') : formatted;
    
    // Minor words that should remain lowercase in Portuguese titles
    const minorWords = ['e', 'de', 'do', 'da', 'em', 'para', 'com', 'no', 'na', 'nos', 'nas', 'a', 'o', 'as', 'os', 'dos', 'das'];
    
    return formatted.toLowerCase().split(' ').map((word, index) => {
      if (word.length === 0) return word;
      
      // Keep MBA uppercase
      if (word === 'mba') return 'MBA';
      
      // Handle "Pós-Graduação" specifically or any word with a hyphen
      if (word.includes('-')) {
        return word.split('-').map((part, pIndex) => {
          if (pIndex > 0 && minorWords.includes(part)) return part;
          return part.charAt(0).toUpperCase() + part.slice(1);
        }).join('-');
      }

      // Keep minor words lowercase unless it's the first word
      if (index > 0 && minorWords.includes(word)) return word;
      
      // Handle words that are already abbreviations like "Adm."
      if (word.endsWith('.')) return word.charAt(0).toUpperCase() + word.slice(1);
      
      return word.charAt(0).toUpperCase() + word.slice(1);
    }).join(' ');
  };

  const generateCreativeDescription = (name: string, area: string) => {
    const { level } = getTabConfig(selectedTab);
    const baseName = formatCourseName(name, true);
    const lowerName = name.toLowerCase();
    const lowerArea = area.toLowerCase();
    const isMba = lowerName.includes('mba');
    const isGraduacao = level === 'graduacao' || (level === 'custom' && customTitlePrefix === 'graduacao');

    // Categorized short snippets (complete thoughts)
    const snippets = {
      health: isGraduacao ? "Formação prática para atuar na área da saúde." : "Especialização para transformar o cuidado em saúde.",
      tech: isGraduacao ? "Carreira sólida nas tecnologias mais valorizadas." : "Domine as tecnologias mais requisitadas do mercado.",
      law: isGraduacao ? "Base jurídica completa para sua carreira no Direito." : "Atualização jurídica com foco nas novas tendências.",
      business: isGraduacao ? "Desenvolva competências para gerir negócios e pessoas." : "Visão estratégica para gerir resultados e equipes.",
      edu: isGraduacao ? "Prepare-se para os desafios da educação moderna." : "Práticas inovadoras para o processo de ensino.",
      eng: isGraduacao ? "Formação técnica de excelência para grandes projetos." : "Conhecimento técnico aplicado a grandes projetos.",
      agro: isGraduacao ? "Tecnologia e inovação aplicadas ao campo." : "Tecnologia aplicada ao agronegócio moderno.",
      psych: isGraduacao ? "Estudo profundo do comportamento e mente humana." : "Aprofundamento para intervir no comportamento.",
      social: isGraduacao ? "Compreenda e atue nas dinâmicas da sociedade." : "Especialização em dinâmicas e políticas sociais.",
      comm: isGraduacao ? "Domine as estratégias de comunicação e mídia." : "Aprimoramento em estratégias de comunicação moderna.",
      arts: isGraduacao ? "Desenvolva sua criatividade e expressão artística." : "Aprofundamento em processos criativos e design.",
      generic: isGraduacao ? "Prepare-se para o mercado com formação de qualidade." : "Formação completa para se destacar no mercado."
    };

    // Shorter fallback snippets to use if categorized ones are too long
    const shortFallbacks = [
      "Foco total na sua evolução.",
      "Destaque-se na sua trajetória.",
      "Conhecimento prático e atual.",
      "Evolua sua carreira com foco.",
      "Capacitação de alto nível.",
      "Excelência em sua formação."
    ];

    let category: keyof typeof snippets = 'generic';

    if (lowerArea.includes('saúde') || lowerName.includes('saúde') || lowerName.includes('enfermagem') || lowerName.includes('médico') || lowerName.includes('clínica')) {
      category = 'health';
    } else if (lowerArea.includes('tecnologia') || lowerArea.includes('ti') || lowerName.includes('dados') || lowerName.includes('software') || lowerName.includes('computação') || lowerName.includes('digital') || lowerName.includes('redes')) {
      category = 'tech';
    } else if (lowerArea.includes('direito') || lowerName.includes('direito') || lowerName.includes('jurídica') || lowerName.includes('criminal')) {
      category = 'law';
    } else if (lowerArea.includes('negócios') || lowerArea.includes('gestão') || isMba || lowerName.includes('administração') || lowerName.includes('marketing') || lowerName.includes('vendas') || lowerName.includes('finanças')) {
      category = 'business';
    } else if (lowerArea.includes('educação') || lowerName.includes('pedagogia') || lowerName.includes('ensino') || lowerName.includes('docência')) {
      category = 'edu';
    } else if (lowerArea.includes('engenharia') || lowerName.includes('arquitetura') || lowerName.includes('urbanismo') || lowerName.includes('obra')) {
      category = 'eng';
    } else if (lowerArea.includes('agronomia') || lowerArea.includes('veterinária') || lowerName.includes('agro') || lowerName.includes('rural')) {
      category = 'agro';
    } else if (lowerArea.includes('psicologia') || lowerName.includes('humana') || lowerName.includes('comportamento') || lowerName.includes('mente')) {
      category = 'psych';
    } else if (lowerArea.includes('social') || lowerName.includes('sociedade') || lowerName.includes('serviço social')) {
      category = 'social';
    } else if (lowerArea.includes('comunicação') || lowerName.includes('jornalismo') || lowerName.includes('publicidade') || lowerName.includes('mídia')) {
      category = 'comm';
    } else if (lowerArea.includes('artes') || lowerArea.includes('design') || lowerName.includes('música') || lowerName.includes('moda') || lowerName.includes('estética')) {
      category = 'arts';
    }

    const availableLimit = 125 - baseName.length - 2; // -2 for ": "
    
    // Try primary category snippet
    if (availableLimit >= snippets[category].length) {
      return `${baseName}: ${snippets[category]}`;
    }

    // Try shorter fallbacks
    const fittingFallback = shortFallbacks.find(s => s.length <= availableLimit);
    if (fittingFallback) {
      return `${baseName}: ${fittingFallback}`;
    }

    // If still too long, return just the name (capped at 125)
    return baseName.length > 125 ? baseName.slice(0, 125) : baseName;
  };

  const slugify = (str: string) => {
    return str
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9\s-]/g, '')
      .trim()
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-');
  };

  const findMatchingCourseImage = (courseId: any) => {
    if (!driveImages || !driveImages.files || driveImages.files.length === 0) return null;
    const strId = String(courseId || '').trim();
    if (!strId) return null;
    // Strip trailing image extensions like .jpeg, .jpg, .png, etc., from the courseId
    const lowerId = strId.toLowerCase().replace(/\.(jpe?g|png|gif|webp|bmp|tiff)$/i, '').trim();
    // Match by file name (without extension) exactly matching the course ID
    return driveImages.files.find((file) => {
      const fileNameWithoutExtension = file.name.toLowerCase().replace(/\.[^/.]+$/, '').trim();
      return fileNameWithoutExtension === lowerId;
    });
  };

  const formatCourseRow = (c: Course, applyFiltersInUrl: boolean) => {
    const { level, inscricaoBase } = getTabConfig(selectedTab);
    const isGraduacao = level === 'graduacao';

    const img = findMatchingCourseImage(c.id);
    const imgUrl = img ? img.driveUrl : 'Sem Imagem';
    const isMba = c.nome.toLowerCase().includes('mba');
    const baseNameFormatted = formatCourseName(c.nome, false);
    
    let formattedTitle = '';
    if (isGraduacao) {
      formattedTitle = `Graduação em ${baseNameFormatted}`;
    } else {
      formattedTitle = isMba 
        ? baseNameFormatted 
        : (baseNameFormatted.toLowerCase().startsWith('pós') 
            ? baseNameFormatted.replace(/^pós[- ]graduação/i, 'Pós-Graduação') 
            : `Pós-Graduação em ${baseNameFormatted}`);
    }
    
    let dest = c.url;
    if (isGraduacao && globalModality !== 'Todas' && c.linksPorModalidade?.[globalModality]) {
      dest = c.linksPorModalidade[globalModality];
    } else if (applyFiltersInUrl && level === 'pos-graduacao' && globalDuration !== 'Todas' && c.duracoesDisponiveis.includes(globalDuration)) {
      const durationMatch = globalDuration.match(/\d+/);
      if (durationMatch) {
        const durationNum = durationMatch[0];
        dest = `${inscricaoBase}/pos-graduacao/inscricao?id=${c.id}&modality=EAD_${durationNum}&category=pos-graduacao`;
      }
    }

    const description = generateCreativeDescription(c.nome, c.area);
      
    return [
      c.id,
      formattedTitle,
      description,
      dest,
      imgUrl
    ];
  };

  const handleCustomFileChange = async (file: File) => {
    try {
      setIsLoadingCourses(true);
      setCourseError(null);
      const structure = await parseExcelFile(file);
      setUploadedStructure(structure);
      setCustomSheetIndex(0);
      setCustomCurrentPage(1);
      setShowOnlyMissingImages(false);
      
      // Try to find likely columns from headers
      const sheet = structure.sheets[0];
      if (sheet && sheet.headers.length > 0) {
        const likelyId = sheet.headers.find(h => 
          /^(id|sku|codigo|código|code|ref|referencia|referência|matricula|matrícula|curso_id|id_curso)$/i.test(h.trim())
        );
        setCustomIdColumn(likelyId || sheet.headers[0]);

        const likelyName = sheet.headers.find(h => 
          /^(nome|nome_curso|curso|title|titulo|título|nome do curso|designacao|designação)$/i.test(h.trim())
        );
        setCustomNameColumn(likelyName || sheet.headers[1] || sheet.headers[0]);

        const likelyArea = sheet.headers.find(h => 
          /^(area|área|conhecimento|setor|categoria|category|subcategoria|area_conhecimento|área de conhecimento)$/i.test(h.trim())
        );
        setCustomAreaColumn(likelyArea || "");
      }
      setIsLoadingCourses(false);
    } catch (err: any) {
      setIsLoadingCourses(false);
      setCourseError(err.message || 'Falha ao ler arquivo de planilha.');
    }
  };

  const handleExportCustomSpreadsheet = () => {
    if (!uploadedStructure) return;
    const activeSheet = uploadedStructure.sheets[customSheetIndex];
    if (!activeSheet || activeSheet.allRows.length === 0) return;

    // We copy all rows and add the image link
    const updatedRows = activeSheet.allRows.map((row) => {
      const newRow = { ...row };
      const codeVal = String(row[customIdColumn] || '').trim();
      const match = findMatchingCourseImage(codeVal);
      newRow['Link Imagem Google Drive'] = match ? match.driveUrl : 'Sem Imagem';
      return newRow;
    });

    const workbook = xlsx.utils.book_new();
    const worksheet = xlsx.utils.json_to_sheet(updatedRows);

    // Auto-adjust column widths
    const colWidths = Object.keys(updatedRows[0] || {}).map((key) => {
      let maxLen = key.length;
      updatedRows.forEach((r) => {
        const val = r[key];
        if (val !== undefined && val !== null) {
          const len = String(val).length;
          if (len > maxLen) maxLen = len;
        }
      });
      return { wch: Math.min(Math.max(maxLen + 3, 10), 70) };
    });
    worksheet['!cols'] = colWidths;

    xlsx.utils.book_append_sheet(workbook, worksheet, activeSheet.name);
    
    // Save file
    const originalName = uploadedStructure.fileName.replace(/\.[^/.]+$/, '');
    xlsx.writeFile(workbook, `${originalName}_com_imagens.xlsx`);
  };

  const handleExportCustomStandardPortfolio = () => {
    if (!uploadedStructure) return;
    const activeSheet = uploadedStructure.sheets[customSheetIndex];
    if (!activeSheet || activeSheet.allRows.length === 0) return;

    const headers = ['ID', 'Título Oficial', 'Descrição', 'Destino', 'Imagem'];
    
    const formattedData = activeSheet.allRows.map((row) => {
      const idVal = String(row[customIdColumn] || '').trim();
      const rawName = String(row[customNameColumn] || idVal).trim();
      const rawArea = customAreaColumn ? String(row[customAreaColumn] || '').trim() : 'Planilha Personalizada';
      
      const img = findMatchingCourseImage(idVal);
      const imgUrl = img ? img.driveUrl : 'Sem Imagem';
      
      const baseNameFormatted = formatCourseName(rawName, false);
      const isMba = rawName.toLowerCase().includes('mba');
      let formattedTitle = baseNameFormatted;
      if (customTitlePrefix === 'pos') {
        formattedTitle = isMba
          ? baseNameFormatted
          : (baseNameFormatted.toLowerCase().startsWith('pós')
              ? baseNameFormatted.replace(/^pós[- ]graduação/i, 'Pós-Graduação')
              : `Pós-Graduação em ${baseNameFormatted}`);
      } else if (customTitlePrefix === 'graduacao') {
        formattedTitle = baseNameFormatted.toLowerCase().startsWith('graduação')
          ? baseNameFormatted
          : `Graduação em ${baseNameFormatted}`;
      }

      const description = generateCreativeDescription(rawName, rawArea);
      
      const urlCol = activeSheet.headers.find(h => /^(url|link|destino|href|site|pagina|página)$/i.test(h.trim()));
      const dest = urlCol
        ? String(row[urlCol] || '').trim()
        : (customTitlePrefix === 'graduacao'
            ? `https://cursos.anhanguera.com/inscricao?id=${idVal}`
            : `https://cursos.anhanguera.com/pos-graduacao/inscricao?id=${idVal}`);

      return [
        idVal,
        formattedTitle,
        description,
        dest,
        imgUrl
      ];
    });

    const workbook = xlsx.utils.book_new();
    const worksheet = xlsx.utils.aoa_to_sheet([headers, ...formattedData]);

    const colWidths = headers.map((header, colIndex) => {
      let maxLength = header.length;
      formattedData.forEach(row => {
        const value = row[colIndex];
        if (value !== undefined && value !== null) {
          const strLen = String(value).length;
          if (strLen > maxLength) {
            maxLength = strLen;
          }
        }
      });
      return { wch: Math.min(Math.max(maxLength + 3, 10), 70) };
    });
    worksheet['!cols'] = colWidths;

    xlsx.utils.book_append_sheet(workbook, worksheet, 'Portfolio Customizado');
    
    const originalName = uploadedStructure.fileName.replace(/\.[^/.]+$/, '');
    xlsx.writeFile(workbook, `${originalName}_formato_padrao_portfolio.xlsx`);
  };

  const handleExportCoursesXlsx = () => {
    const { level } = getTabConfig(selectedTab);
    const activeList = showRemoved ? removedCourses : filteredCourses;
    
    if (activeList.length === 0 && courses.length === 0) return;

    const hasFilters = 
      courseFilter.trim() !== '' || 
      selectedArea !== 'Todas as Áreas' || 
      showOnlyWithoutImage || 
      showOnlyNew || 
      (level === 'pos-graduacao' && globalDuration !== 'Todas') || 
      (level === 'graduacao' && globalModality !== 'Todas') ||
      showRemoved;

    const headers = ['ID', 'Título Oficial', 'Descrição', 'Destino', 'Imagem'];
    const workbook = xlsx.utils.book_new();

    const autoAdjustWidths = (worksheet: xlsx.WorkSheet, rows: any[][]) => {
      const colWidths = headers.map((header, colIndex) => {
        let maxLength = header.length;
        rows.forEach(row => {
          const value = row[colIndex];
          if (value !== undefined && value !== null) {
            const strLen = String(value).length;
            if (strLen > maxLength) {
              maxLength = strLen;
            }
          }
        });
        // Cap column width to 70 to keep layout readable, with minimum of 10
        return { wch: Math.min(Math.max(maxLength + 3, 10), 70) };
      });
      worksheet['!cols'] = colWidths;
    };

    if (hasFilters) {
      // Tab 1: Cursos Filtrados
      const filteredData = activeList.map((c) => formatCourseRow(c, true));
      const filteredSheet = xlsx.utils.aoa_to_sheet([headers, ...filteredData]);
      autoAdjustWidths(filteredSheet, filteredData);
      xlsx.utils.book_append_sheet(workbook, filteredSheet, 'Cursos Filtrados');

      // Tab 2: Todos os Cursos
      const allData = courses.map((c) => formatCourseRow(c, false));
      const allSheet = xlsx.utils.aoa_to_sheet([headers, ...allData]);
      autoAdjustWidths(allSheet, allData);
      xlsx.utils.book_append_sheet(workbook, allSheet, 'Todos os Cursos');
    } else {
      // Single Tab: Lista de Cursos
      const allData = courses.map((c) => formatCourseRow(c, false));
      const allSheet = xlsx.utils.aoa_to_sheet([headers, ...allData]);
      autoAdjustWidths(allSheet, allData);
      xlsx.utils.book_append_sheet(workbook, allSheet, 'Lista de Cursos');
    }

    xlsx.writeFile(workbook, `cursos_${selectedTab}.xlsx`);
  };

  const [currentPage, setCurrentPage] = useState(1);
  const [selectedArea, setSelectedArea] = useState('Todas as Áreas');
  const [globalDuration, setGlobalDuration] = useState('Todas');
  const [globalModality, setGlobalModality] = useState('Todas');
  const [showOnlyWithoutImage, setShowOnlyWithoutImage] = useState(false);
  const [showOnlyNew, setShowOnlyNew] = useState(false);
  const itemsPerPage = 50;

  const durations = ['Todas', ...POS_DURATIONS];
  const modalities = ['Todas', ...GRAD_MODALITIES];

  const activeTabConfig = getTabConfig(selectedTab);
  const currentLevel = activeTabConfig.level;

  const matchesBaseSearchAndToggles = (c: Course) => {
    const matchesSearch = c.nome.toLowerCase().includes(courseFilter.toLowerCase()) || 
                         c.area.toLowerCase().includes(courseFilter.toLowerCase());
    if (!matchesSearch) return false;

    if (showOnlyWithoutImage) {
      const matchedImg = findMatchingCourseImage(c.id);
      if (matchedImg) return false;
    }

    if (showOnlyNew && !newCourseIds.has(c.id)) {
      return false;
    }

    return true;
  };

  const coursesMatchingOfferFilter = useMemo(() => {
    return courses.filter((c) => {
      if (!matchesBaseSearchAndToggles(c)) return false;
      if (currentLevel === 'pos-graduacao' && globalDuration !== 'Todas') {
        return c.duracoesDisponiveis.includes(globalDuration);
      }
      if (currentLevel === 'graduacao' && globalModality !== 'Todas') {
        return c.modalidadesDisponiveis.includes(globalModality);
      }
      return true;
    });
  }, [courses, courseFilter, showOnlyWithoutImage, showOnlyNew, currentLevel, globalDuration, globalModality, driveImages, newCourseIds]);

  const coursesMatchingAreaFilter = useMemo(() => {
    return courses.filter((c) => {
      if (!matchesBaseSearchAndToggles(c)) return false;
      if (selectedArea !== 'Todas as Áreas' && c.area !== selectedArea) return false;
      return true;
    });
  }, [courses, courseFilter, selectedArea, showOnlyWithoutImage, showOnlyNew, driveImages, newCourseIds]);

  const areas = useMemo(() => {
    const uniqueAreas = new Set<string>();
    courses.forEach(c => {
      if (c.area) uniqueAreas.add(c.area);
    });
    return ['Todas as Áreas', ...Array.from(uniqueAreas).sort()];
  }, [courses]);

  const areaCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    coursesMatchingOfferFilter.forEach(c => {
      if (c.area) {
        counts[c.area] = (counts[c.area] || 0) + 1;
      }
    });
    return counts;
  }, [coursesMatchingOfferFilter]);

  const durationCounts = useMemo(() => {
    const counts: Record<string, number> = { Todas: coursesMatchingAreaFilter.length };
    for (const d of POS_DURATIONS) counts[d] = 0;
    coursesMatchingAreaFilter.forEach((c) => {
      for (const d of POS_DURATIONS) {
        if (c.duracoesDisponiveis.includes(d)) counts[d] += 1;
      }
    });
    return counts;
  }, [coursesMatchingAreaFilter]);

  const modalityCounts = useMemo(() => {
    const counts: Record<string, number> = { Todas: coursesMatchingAreaFilter.length };
    for (const m of GRAD_MODALITIES) counts[m] = 0;
    coursesMatchingAreaFilter.forEach((c) => {
      for (const m of GRAD_MODALITIES) {
        if (c.modalidadesDisponiveis.includes(m)) counts[m] += 1;
      }
    });
    return counts;
  }, [coursesMatchingAreaFilter]);

  const hasGranularOfferMetadata = useMemo(() => {
    if (currentLevel === 'graduacao') {
      return courses.some((c) => c.modalidadesDisponiveis.length > 0);
    }
    if (currentLevel === 'pos-graduacao') {
      return courses.some((c) => c.duracoesDisponiveis.length > 0);
    }
    return true;
  }, [courses, currentLevel]);

  const filteredCourses = useMemo(() => {
    return coursesMatchingOfferFilter
      .filter((c) => selectedArea === 'Todas as Áreas' || c.area === selectedArea)
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' }));
  }, [coursesMatchingOfferFilter, selectedArea]);

  const hasActiveCourseFilters =
    courseFilter.trim() !== '' ||
    selectedArea !== 'Todas as Áreas' ||
    showOnlyWithoutImage ||
    showOnlyNew ||
    (currentLevel === 'pos-graduacao' && globalDuration !== 'Todas') ||
    (currentLevel === 'graduacao' && globalModality !== 'Todas');

  const clearCourseFilters = () => {
    setCourseFilter('');
    setSelectedArea('Todas as Áreas');
    setGlobalDuration('Todas');
    setGlobalModality('Todas');
    setShowOnlyWithoutImage(false);
    setShowOnlyNew(false);
  };

  const totalPages = Math.ceil(filteredCourses.length / itemsPerPage) || 1;
  const paginatedCourses = filteredCourses.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  // Reset page when any filter changes
  useEffect(() => {
    setCurrentPage(1);
  }, [courseFilter, selectedArea, globalDuration, globalModality, showOnlyWithoutImage, showOnlyNew, showRemoved]);

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col p-4 md:p-6 font-sans text-slate-800">
      <div className="max-w-6xl w-full mx-auto flex flex-col flex-grow space-y-6">
        
        {/* Header Section */}
        <header className="flex flex-col sm:flex-row justify-between items-center bg-white p-4 md:p-5 rounded-2xl shadow-sm border border-slate-200 gap-4">
          <div className="flex items-center gap-3 w-full sm:w-auto">
            <div className="w-10 h-10 bg-indigo-600 rounded-xl flex items-center justify-center shrink-0 shadow-sm text-white">
              <GraduationCap className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-800 leading-tight">Base de Conhecimento - Catálogo Cogna</h1>
              <p className="text-xs text-slate-500 font-medium uppercase tracking-wider">Anhanguera, Unopar, Unime, Unic, Pitágoras e Uniderp</p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end flex-wrap">
            <button
              type="button"
              onClick={() => setIsGmailAlertModalOpen(true)}
              className="px-4 py-2 bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-xl text-xs font-bold shadow-xs transition-all flex items-center gap-2 cursor-pointer"
            >
              <Mail className="w-3.5 h-3.5 text-indigo-600" />
              Alertas por E-mail
            </button>
            {selectedTab !== 'planilha_personalizada' && (
              <button
                type="button"
                onClick={() => handleFetchCourses()}
                disabled={isLoadingCourses}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-sm transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoadingCourses ? 'animate-spin' : ''}`} />
                Atualizar lista
              </button>
            )}
          </div>
        </header>

        {/* Brand/Level Selector Tabs */}
        <div className="bg-white/70 backdrop-blur-sm rounded-2xl border border-slate-200/70 shadow-xs p-2.5 space-y-2">
          {/* Pós-Graduação & Ferramentas Row */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider px-2.5 w-28 shrink-0">
                Pós-Graduação
              </span>
              {(
                [
                  { id: 'pos_anhanguera', label: 'Pós Anhanguera' },
                  { id: 'pos_unopar', label: 'Pós Unopar' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSelectedTab(tab.id)}
                  className={`px-4 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                    selectedTab === tab.id
                      ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-200'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 ml-auto">
              <button
                type="button"
                onClick={() => setSelectedTab('planilha_personalizada')}
                className={`px-4 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  selectedTab === 'planilha_personalizada'
                    ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-200'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-slate-200/80 bg-white'
                }`}
              >
                <Plus className="w-3.5 h-3.5" />
                Planilha Personalizada
              </button>
            </div>
          </div>

          {/* Graduação Row */}
          <div className="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-slate-200/60">
            <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider px-2.5 w-28 shrink-0">
              Graduação
            </span>
            {(
              [
                { id: 'graduacao_anhanguera', label: 'Grad. Anhanguera' },
                { id: 'graduacao_unopar', label: 'Grad. Unopar' },
                { id: 'graduacao_unime', label: 'Grad. Unime' },
                { id: 'graduacao_unic', label: 'Grad. Unic' },
                { id: 'graduacao_pitagoras', label: 'Grad. Pitágoras' },
                { id: 'graduacao_uniderp', label: 'Grad. Uniderp' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSelectedTab(tab.id)}
                className={`px-4 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  selectedTab === tab.id
                    ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-200'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Base de Conhecimento: Courses Table Section / Planilha Personalizada */}
        {selectedTab === 'planilha_personalizada' ? (
          <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 space-y-6">
            {/* Custom Spreadsheet Header */}
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 pb-4 border-b border-slate-100">
              <div>
                <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
                  <FileSpreadsheet className="w-5 h-5 text-indigo-600" />
                  Mapeador de Imagens por Planilha
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  Carregue qualquer planilha Excel ou CSV para associar automaticamente as URLs das imagens da pasta conectada do Google Drive.
                </p>
              </div>

              {uploadedStructure && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setUploadedStructure(null);
                      setCustomIdColumn('');
                      setCustomNameColumn('');
                      setCustomAreaColumn('');
                    }}
                    className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold border border-slate-200 transition-all flex items-center gap-1.5 cursor-pointer"
                  >
                    Remover Planilha
                  </button>
                  <button
                    type="button"
                    onClick={handleExportCustomSpreadsheet}
                    className="px-3.5 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer border border-indigo-200"
                    title="Exporta todas as colunas originais da sua planilha adicionando uma nova coluna com o link da imagem do Drive"
                  >
                    <Download className="w-3.5 h-3.5 text-indigo-600" />
                    Exportar Planilha Original + Imagem
                  </button>
                  <button
                    type="button"
                    onClick={handleExportCustomStandardPortfolio}
                    className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-xs transition-all flex items-center gap-1.5 cursor-pointer border border-emerald-500"
                    title="Exporta no formato padrão de monitoramento (ID, Título Oficial, Descrição, Destino, Imagem) formatando os títulos e gerando as descrições automaticamente"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-emerald-200" />
                    Exportar no Formato Padrão de Portfólio
                  </button>
                </div>
              )}
            </div>

            {/* Error state */}
            {courseError && (
              <div className="p-3 bg-red-50 text-red-700 text-xs rounded-xl flex items-center gap-2 border border-red-200">
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                <span>{courseError}</span>
              </div>
            )}

            {!uploadedStructure ? (
              /* Drag and Drop Zone */
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingFile(true);
                }}
                onDragLeave={() => setIsDraggingFile(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDraggingFile(false);
                  const files = e.dataTransfer.files;
                  if (files && files.length > 0) {
                    handleCustomFileChange(files[0]);
                  }
                }}
                onClick={() => {
                  const input = document.createElement('input');
                  input.type = 'file';
                  input.accept = '.xlsx, .xls, .csv';
                  input.onchange = (e: any) => {
                    const files = e.target.files;
                    if (files && files.length > 0) {
                      handleCustomFileChange(files[0]);
                    }
                  };
                  input.click();
                }}
                className={`border-2 border-dashed rounded-3xl p-12 text-center flex flex-col items-center justify-center gap-4 cursor-pointer transition-all ${
                  isDraggingFile
                    ? 'border-indigo-500 bg-indigo-50/50 scale-[0.99]'
                    : 'border-slate-200 hover:border-slate-300 bg-slate-50/30'
                }`}
              >
                <div className="w-16 h-16 bg-indigo-50 border border-indigo-100 rounded-2xl flex items-center justify-center text-indigo-600 shadow-sm">
                  <FileSpreadsheet className="w-8 h-8" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-800 text-base">Arraste e solte sua planilha aqui</h3>
                  <p className="text-xs text-slate-400 mt-1 max-w-md mx-auto">
                    Suporta arquivos Excel (.xlsx, .xls) ou CSV. Nós identificaremos as colunas automaticamente de forma 100% segura.
                  </p>
                </div>
                <button
                  type="button"
                  className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-md shadow-indigo-100 transition-all flex items-center gap-2 mt-2"
                >
                  Selecionar Arquivo
                </button>
              </div>
            ) : (
              /* SpreadSheet Active Workspace */
              <div className="space-y-5">
                {/* File Configuration Section */}
                <div className="bg-slate-50/50 p-4 rounded-2xl border border-slate-200/50 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="flex flex-col gap-1.5">
                      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Aba Ativa</label>
                      <select
                        value={customSheetIndex}
                        onChange={(e) => {
                          const idx = Number(e.target.value);
                          setCustomSheetIndex(idx);
                          setCustomCurrentPage(1);
                          setShowOnlyMissingImages(false);
                          const sheet = uploadedStructure.sheets[idx];
                          if (sheet && sheet.headers.length > 0) {
                            const likelyId = sheet.headers.find(h => 
                              /^(id|sku|codigo|código|code|ref|referencia|referência|matricula|matrícula|curso_id|id_curso)$/i.test(h.trim())
                            );
                            setCustomIdColumn(likelyId || sheet.headers[0]);

                            const likelyName = sheet.headers.find(h => 
                              /^(nome|nome_curso|curso|title|titulo|título|nome do curso|designacao|designação)$/i.test(h.trim())
                            );
                            setCustomNameColumn(likelyName || sheet.headers[1] || sheet.headers[0]);

                            const likelyArea = sheet.headers.find(h => 
                              /^(area|área|conhecimento|setor|categoria|category|subcategoria|area_conhecimento|área de conhecimento)$/i.test(h.trim())
                            );
                            setCustomAreaColumn(likelyArea || "");
                          }
                        }}
                        className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-indigo-500/20 text-slate-700 font-sans"
                      >
                        {uploadedStructure.sheets.map((s, idx) => (
                          <option key={idx} value={idx}>
                            {s.name} ({s.totalRows} linhas)
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Coluna ID (Código / SKU)</label>
                      <select
                        value={customIdColumn}
                        onChange={(e) => {
                          setCustomIdColumn(e.target.value);
                          setCustomCurrentPage(1);
                        }}
                        className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-indigo-500/20 text-slate-700 font-sans"
                      >
                        {uploadedStructure.sheets[customSheetIndex].headers.map((h, idx) => (
                          <option key={idx} value={h}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Coluna do Nome do Curso</label>
                      <select
                        value={customNameColumn}
                        onChange={(e) => setCustomNameColumn(e.target.value)}
                        className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-indigo-500/20 text-slate-700 font-sans"
                      >
                        {uploadedStructure.sheets[customSheetIndex].headers.map((h, idx) => (
                          <option key={idx} value={h}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Coluna da Área (Opcional)</label>
                      <select
                        value={customAreaColumn}
                        onChange={(e) => setCustomAreaColumn(e.target.value)}
                        className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-indigo-500/20 text-slate-700 font-sans"
                      >
                        <option value="">-- Não Definido (Área Genérica) --</option>
                        {uploadedStructure.sheets[customSheetIndex].headers.map((h, idx) => (
                          <option key={idx} value={h}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Prefix / Format selector for Standard Portfolio Export */}
                  <div className="pt-3 border-t border-slate-200/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex flex-col gap-1">
                      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                        Prefixo do Título Oficial (Exportação Padrão)
                      </label>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(
                          [
                            { id: 'pos', label: 'Pós-Graduação em' },
                            { id: 'graduacao', label: 'Graduação em' },
                            { id: 'none', label: 'Sem prefixo (nada)' },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setCustomTitlePrefix(opt.id)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                              customTitlePrefix === opt.id
                                ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                                : 'bg-white hover:bg-slate-100 text-slate-600 border-slate-200'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    {(() => {
                      const sampleRaw = String(uploadedStructure.sheets[customSheetIndex]?.allRows?.[0]?.[customNameColumn] || 'Administração').trim();
                      const sampleBase = formatCourseName(sampleRaw, false);
                      const samplePreview =
                        customTitlePrefix === 'pos'
                          ? (sampleRaw.toLowerCase().includes('mba') ? sampleBase : `Pós-Graduação em ${sampleBase}`)
                          : customTitlePrefix === 'graduacao'
                          ? `Graduação em ${sampleBase}`
                          : sampleBase;
                      return (
                        <div className="text-[11px] text-slate-500 bg-white border border-slate-200 rounded-xl px-3 py-2 max-w-sm truncate" title={samplePreview}>
                          <span className="font-bold text-slate-400 mr-1.5">Prévia:</span>
                          <span className="font-semibold text-slate-700">{samplePreview}</span>
                        </div>
                      );
                    })()}
                  </div>

                  {/* Progress bar and stats in separate full-width block for balance */}
                  <div className="pt-3 border-t border-slate-200/50">
                    {(() => {
                      const activeSheet = uploadedStructure.sheets[customSheetIndex];
                      const matchedCount = activeSheet.allRows.filter(r => {
                        const codeVal = String(r[customIdColumn] || '').trim();
                        return findMatchingCourseImage(codeVal) !== null;
                      }).length;
                      const percentage = activeSheet.totalRows > 0 ? Math.round((matchedCount / activeSheet.totalRows) * 100) : 0;
                      return (
                        <div className="space-y-2">
                          <div className="flex justify-between items-center text-xs">
                            <span className="font-bold text-slate-500">Mapeamento de Imagens</span>
                            <span className="font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                              {matchedCount} vinculadas com sucesso de {activeSheet.totalRows} ({percentage}%)
                            </span>
                          </div>
                          <div className="w-full bg-slate-200 rounded-full h-2">
                            <div 
                              className="bg-indigo-600 h-2 rounded-full transition-all duration-500" 
                              style={{ width: `${percentage}%` }}
                            />
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                </div>

                {/* Search and stats bar */}
                <div className="flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-4">
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                    <div className="relative sm:w-80">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                      <input
                        type="text"
                        value={customFilter}
                        onChange={(e) => {
                          setCustomFilter(e.target.value);
                          setCustomCurrentPage(1);
                        }}
                        placeholder="Pesquisar na planilha..."
                        className="w-full pl-9 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                      />
                    </div>
                    
                    <label className="flex items-center gap-2 px-3 py-1.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl text-xs font-bold text-slate-600 transition-all cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={showOnlyMissingImages}
                        onChange={(e) => {
                          setShowOnlyMissingImages(e.target.checked);
                          setCustomCurrentPage(1);
                        }}
                        className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500/20 w-3.5 h-3.5"
                      />
                      <span>Apenas linhas sem imagem</span>
                    </label>
                  </div>

                  {(!driveImages || driveImages.files.length === 0) && (
                    <div className="flex items-center gap-1 text-xs text-amber-600 bg-amber-50 px-3.5 py-1.5 rounded-xl border border-amber-200">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>Nenhuma imagem do Google Drive carregada. Adicione o link da pasta abaixo para mapear!</span>
                    </div>
                  )}
                </div>

                {/* Custom Sheet Table */}
                {(() => {
                  const activeSheet = uploadedStructure.sheets[customSheetIndex];
                  const filteredUploadedRows = activeSheet.allRows.filter(r => {
                    const codeVal = String(r[customIdColumn] || '').trim();
                    const hasImage = findMatchingCourseImage(codeVal) !== null;

                    // Filter only missing images if checked
                    if (showOnlyMissingImages && hasImage) {
                      return false;
                    }

                    if (!customFilter) return true;
                    const lowerFilter = customFilter.toLowerCase();
                    return Object.values(r).some(val => 
                      String(val).toLowerCase().includes(lowerFilter)
                    );
                  });

                  const itemsPerPageCustom = 10;
                  const totalCustomPages = Math.ceil(filteredUploadedRows.length / itemsPerPageCustom) || 1;
                  const paginatedCustomRows = filteredUploadedRows.slice(
                    (customCurrentPage - 1) * itemsPerPageCustom, 
                    customCurrentPage * itemsPerPageCustom
                  );

                  return (
                    <div className="space-y-4">
                      <div className="overflow-x-auto rounded-2xl border border-slate-200">
                        <table className="w-full text-left text-xs text-slate-700 table-fixed">
                          <thead className="bg-slate-50 text-slate-500 uppercase font-bold text-[11px] border-b border-slate-200">
                            <tr>
                              <th scope="col" className="px-4 py-3 w-[180px]">Imagem Vinculada</th>
                              {activeSheet.headers.slice(0, 5).map((h, idx) => (
                                <th key={idx} scope="col" className="px-4 py-3 truncate" title={h}>{h}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 bg-white">
                            {paginatedCustomRows.length === 0 ? (
                              <tr>
                                <td colSpan={activeSheet.headers.slice(0, 5).length + 1} className="px-4 py-8 text-center text-slate-400">
                                  Nenhum dado encontrado na planilha.
                                </td>
                              </tr>
                            ) : (
                              paginatedCustomRows.map((row, rIdx) => {
                                const codeVal = String(row[customIdColumn] || '').trim();
                                const match = findMatchingCourseImage(codeVal);
                                return (
                                  <tr key={rIdx} className="hover:bg-slate-50/50 transition-colors">
                                    <td className="px-4 py-3">
                                      {match ? (
                                        <div className="flex items-center gap-2">
                                          <img 
                                            src={match.thumbnailUrl} 
                                            referrerPolicy="no-referrer" 
                                            alt={match.name} 
                                            className="w-8 h-8 rounded-lg object-cover border border-slate-200" 
                                            onError={(e: any) => {
                                              e.target.onerror = null;
                                              e.target.src = "https://images.unsplash.com/photo-1546410531-bb4caa6b424d?q=80&w=200&auto=format&fit=crop";
                                            }}
                                          />
                                          <a 
                                            href={match.driveUrl} 
                                            target="_blank" 
                                            rel="noreferrer" 
                                            className="inline-flex items-center gap-0.5 px-2 py-0.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-md text-[10px] font-bold border border-indigo-100 transition-all"
                                          >
                                            <ExternalLink className="w-2.5 h-2.5" />
                                            Drive
                                          </a>
                                        </div>
                                      ) : (
                                        <span className="text-[10px] text-slate-400 font-medium bg-slate-100 px-2 py-1 rounded-md">Sem Imagem</span>
                                      )}
                                    </td>
                                    {activeSheet.headers.slice(0, 5).map((h, hIdx) => (
                                      <td key={hIdx} className="px-4 py-3 truncate max-w-[200px]" title={String(row[h])}>
                                        {String(row[h] !== undefined && row[h] !== null ? row[h] : '')}
                                      </td>
                                    ))}
                                  </tr>
                                );
                              })
                            )}
                          </tbody>
                        </table>
                      </div>

                      {/* Custom Pagination */}
                      {totalCustomPages > 1 && (
                        <div className="flex justify-between items-center pt-2">
                          <button
                            type="button"
                            onClick={() => setCustomCurrentPage(p => Math.max(1, p - 1))}
                            disabled={customCurrentPage === 1}
                            className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-700 rounded-xl font-bold cursor-pointer transition-all border border-slate-200 text-xs"
                          >
                            Anterior
                          </button>
                          <span className="text-xs text-slate-500 font-bold">
                            Página {customCurrentPage} de {totalCustomPages}
                          </span>
                          <button
                            type="button"
                            onClick={() => setCustomCurrentPage(p => Math.min(totalCustomPages, p + 1))}
                            disabled={customCurrentPage === totalCustomPages}
                            className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-700 rounded-xl font-bold cursor-pointer transition-all border border-slate-200 text-xs"
                          >
                            Próxima
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            )}
          </div>
        ) : (
          /* Base de Conhecimento: Courses Table Section */
          <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 space-y-5">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 pb-4 border-b border-slate-100">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
                  <BookOpen className="w-5 h-5 text-indigo-600" />
                  Cursos ({getTabConfig(selectedTab).label})
                </h2>
                <span className="text-xs bg-indigo-50 text-indigo-700 border border-indigo-200 px-2.5 py-0.5 rounded-full font-bold tabular-nums">
                  {hasActiveCourseFilters
                    ? `${filteredCourses.length} de ${courses.length} Cursos`
                    : `${courses.length} Cursos`}
                </span>
                {courseDataSource === 'parametrizador' && (
                  <span className="text-xs bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-0.5 rounded-full font-bold flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    API Oficial Cogna
                  </span>
                )}
                {driveImages && driveImages.files && driveImages.files.length > 0 && (
                  <span className="text-xs bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-0.5 rounded-full font-bold flex items-center gap-1 tabular-nums">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    {courses.filter(c => findMatchingCourseImage(c.id) !== null).length} Imagens Vinculadas
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-1">
                {courseDataSource === 'parametrizador'
                  ? `Catálogo ao vivo via API Parametrizador Cogna (${getTabConfig(selectedTab).domain})`
                  : (
                    <>
                      Base de conhecimento referenciada em{' '}
                      <a
                        href={getTabConfig(selectedTab).level === 'graduacao' 
                          ? `https://www.${getTabConfig(selectedTab).domain}/cursos/`
                          : `https://www.${getTabConfig(selectedTab).domain}/cursos/${getTabConfig(selectedTab).level}/`
                        }
                        target="_blank"
                        rel="noreferrer"
                        className="text-indigo-600 underline font-semibold"
                      >
                        {getTabConfig(selectedTab).domain}
                      </a>
                    </>
                  )}
                {lastCourseUpdate && ` • Atualizado em ${lastCourseUpdate}`}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
              <div className="relative flex-grow sm:flex-grow-0 sm:w-56">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={courseFilter}
                  onChange={(e) => setCourseFilter(e.target.value)}
                  placeholder="Pesquisar curso..."
                  className="w-full pl-9 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>

              <button
                type="button"
                onClick={handleExportCoursesXlsx}
                disabled={courses.length === 0}
                className="px-3.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer border border-emerald-200 disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5 text-emerald-600" />
                Exportar Excel
              </button>
            </div>
          </div>

          {courseError && (
            <div className="p-3 bg-red-50 text-red-700 text-xs rounded-xl flex items-center gap-2 border border-red-200">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
              <span>{courseError}</span>
            </div>
          )}

          {isScrapeFallbackActive && (
            <div className="p-4 bg-amber-50 text-amber-900 text-xs rounded-2xl flex flex-col sm:flex-row sm:items-start justify-between gap-3 border border-amber-200/60 shadow-sm animate-fadeIn">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold text-amber-800 text-[13px]">
                    {courses.length > 0 ? 'Operando com Cache Local da Marca' : 'Catálogo Temporariamente Indisponível'}
                  </p>
                  <p className="text-amber-700/95 mt-0.5 leading-relaxed">
                    {courses.length > 0
                      ? `A API ao vivo está indisponível no momento. Exibindo exatamente os ${courses.length} cursos do cache local desta marca.`
                      : `Não há cache local próprio para ${getTabConfig(selectedTab).label} e a consulta ao vivo não retornou cursos no momento.`}
                  </p>
                </div>
              </div>
              <div className="text-[10px] bg-amber-100 text-amber-800 border border-amber-200 px-2 py-1 rounded-lg font-bold shrink-0 self-start sm:self-center">
                {courses.length > 0 ? 'Cache Local Ativo' : 'Indisponível'}
              </div>
            </div>
          )}

          {newCoursesAlert && (
            <div className="p-3 bg-emerald-50 text-emerald-800 text-xs rounded-xl flex items-center justify-between gap-2 border border-emerald-200 animate-fadeIn">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-emerald-600 shrink-0" />
                <span className="font-semibold">{newCoursesAlert}</span>
              </div>
              <button
                type="button"
                onClick={() => setNewCoursesAlert(null)}
                className="text-emerald-700 hover:text-emerald-900 font-bold text-xs cursor-pointer px-2 py-0.5 rounded-lg hover:bg-emerald-100"
              >
                Fechar
              </button>
            </div>
          )}



          {/* Filters Row */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none text-xs">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider shrink-0 mr-1">Áreas:</span>
              {areas.map((area) => {
                const count = area === 'Todas as Áreas' ? coursesMatchingOfferFilter.length : (areaCounts[area] || 0);
                return (
                  <button
                    key={area}
                    type="button"
                    onClick={() => setSelectedArea(area)}
                    className={`px-3 py-1.5 rounded-xl font-bold whitespace-nowrap transition-all border cursor-pointer flex items-center gap-2 ${
                      selectedArea === area
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                        : 'bg-slate-50 hover:bg-slate-100 text-slate-600 border-slate-200'
                    }`}
                  >
                    <span>{area}</span>
                    <span className={`px-1.5 py-0.5 rounded-full text-[10px] tabular-nums ${
                      selectedArea === area 
                        ? 'bg-white/20 text-white' 
                        : 'bg-slate-200 text-slate-500'
                    }`}>
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-4 shrink-0 flex-wrap">
              <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl p-1">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider px-2">
                  {currentLevel === 'graduacao' ? 'Modalidade:' : 'Duração:'}
                </span>
                <div className="flex items-center gap-1">
                  {currentLevel === 'graduacao' 
                    ? modalities.map((mod) => (
                        <button
                          key={mod}
                          type="button"
                          onClick={() => setGlobalModality(mod)}
                          className={`px-3 py-1 rounded-lg font-bold text-[10px] transition-all cursor-pointer flex items-center gap-1.5 ${
                            globalModality === mod
                              ? 'bg-indigo-600 text-white shadow-xs'
                              : 'hover:bg-slate-200 text-slate-600'
                          }`}
                        >
                          <span>{mod}</span>
                          <span className={`px-1 rounded-sm text-[9px] font-bold tabular-nums ${
                            globalModality === mod 
                              ? 'bg-white/20 text-white' 
                              : 'bg-slate-200 text-slate-500'
                          }`}>
                            {modalityCounts[mod] ?? 0}
                          </span>
                        </button>
                      ))
                    : durations.map((dur) => (
                        <button
                          key={dur}
                          type="button"
                          onClick={() => setGlobalDuration(dur)}
                          className={`px-3 py-1 rounded-lg font-bold text-[10px] transition-all cursor-pointer flex items-center gap-1.5 ${
                            globalDuration === dur
                              ? 'bg-indigo-600 text-white shadow-xs'
                              : 'hover:bg-slate-200 text-slate-600'
                          }`}
                        >
                          <span>{dur}</span>
                          <span className={`px-1 rounded-sm text-[9px] font-bold tabular-nums ${
                            globalDuration === dur 
                              ? 'bg-white/20 text-white' 
                              : 'bg-slate-200 text-slate-500'
                          }`}>
                            {durationCounts[dur] ?? 0}
                          </span>
                        </button>
                      ))
                  }
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowOnlyWithoutImage(!showOnlyWithoutImage)}
                className={`flex items-center gap-2 px-3 py-2 rounded-xl font-bold text-[11px] transition-all border cursor-pointer ${
                  showOnlyWithoutImage
                    ? 'bg-amber-100 text-amber-700 border-amber-300 shadow-xs'
                    : 'bg-slate-50 hover:bg-slate-100 text-slate-600 border-slate-200'
                }`}
              >
                <div className={`w-3.5 h-3.5 rounded border flex items-center justify-center transition-colors ${showOnlyWithoutImage ? 'bg-amber-600 border-amber-600' : 'border-slate-300'}`}>
                  {showOnlyWithoutImage && <Check className="w-2.5 h-2.5 text-white" />}
                </div>
                Cursos sem Imagem
              </button>

              <button
                type="button"
                onClick={() => setShowOnlyNew(!showOnlyNew)}
                className={`flex items-center gap-2 px-3 py-2 rounded-xl font-bold text-[11px] transition-all border cursor-pointer ${
                  showOnlyNew
                    ? 'bg-emerald-100 text-emerald-700 border-emerald-300 shadow-xs'
                    : 'bg-slate-50 hover:bg-slate-100 text-slate-600 border-slate-200'
                }`}
              >
                <div className={`w-3.5 h-3.5 rounded border flex items-center justify-center transition-colors ${showOnlyNew ? 'bg-emerald-600 border-emerald-600' : 'border-slate-300'}`}>
                  {showOnlyNew && <Check className="w-2.5 h-2.5 text-white" />}
                </div>
                Novos Cursos
                {newCourseIds.size > 0 && (
                  <span className="ml-1 px-1.5 py-0.5 bg-emerald-600 text-white text-[9px] rounded-full shadow-xs">
                    {newCourseIds.size}
                  </span>
                )}
              </button>

              <button
                type="button"
                disabled={removedCourses.length === 0}
                onClick={() => setShowRemoved(!showRemoved)}
                className={`flex items-center gap-2 px-3 py-2 rounded-xl font-bold text-[11px] transition-all border cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  showRemoved
                    ? 'bg-rose-100 text-rose-700 border-rose-300 shadow-xs'
                    : 'bg-slate-50 hover:bg-slate-100 text-slate-600 border-slate-200'
                }`}
              >
                <div className={`w-3.5 h-3.5 rounded border flex items-center justify-center transition-colors ${showRemoved ? 'bg-rose-600 border-rose-600' : 'border-slate-300'}`}>
                  {showRemoved && <Check className="w-2.5 h-2.5 text-white" />}
                </div>
                Removidos
                {removedCourses.length > 0 && (
                  <span className="ml-1 px-1.5 py-0.5 bg-rose-600 text-white text-[9px] rounded-full shadow-xs">
                    {removedCourses.length}
                  </span>
                )}
              </button>
            </div>
          </div>

          {/* Table displaying Course Names */}
          <div className="overflow-x-auto rounded-2xl border border-slate-200">
            <table className="w-full text-left text-xs text-slate-700">
              <thead className="bg-slate-50 text-slate-500 uppercase font-bold text-[11px] border-b border-slate-200">
                <tr>
                  <th scope="col" className="px-4 py-3 min-w-[160px]">ID</th>
                  <th scope="col" className="px-4 py-3 min-w-[240px]">Título oficial</th>
                  <th scope="col" className="px-4 py-3 min-w-[200px]">Descrição</th>
                  <th scope="col" className="px-4 py-3 min-w-[260px]">Destino</th>
                  <th scope="col" className="px-4 py-3 min-w-[120px] text-center">Imagem</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {isLoadingCourses ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                      <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-indigo-600" />
                      <p className="font-semibold text-slate-600">Carregando lista de cursos...</p>
                    </td>
                  </tr>
                ) : (filteredCourses.length === 0 && !showRemoved) ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-slate-500">
                      <div className="max-w-md mx-auto space-y-3">
                        {courses.length === 0 ? (
                          <>
                            <p className="font-semibold text-slate-700">
                              Nenhum curso ativo carregado para {getTabConfig(selectedTab).label}.
                            </p>
                            <p className="text-xs text-slate-500 leading-relaxed">
                              Clique abaixo para consultar novamente o catálogo oficial de {getTabConfig(selectedTab).label}.
                            </p>
                            <button
                              type="button"
                              onClick={() => handleFetchCourses()}
                              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold cursor-pointer transition-all"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                              Atualizar Catálogo
                            </button>
                          </>
                        ) : (
                          <>
                            <p className="font-semibold text-slate-700">
                              Nenhum curso encontrado com os filtros selecionados.
                            </p>
                            {!hasGranularOfferMetadata && (globalDuration !== 'Todas' || globalModality !== 'Todas') && (
                              <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                                O cache local atual não possui detalhamento individual por {currentLevel === 'graduacao' ? 'modalidade (EAD/Semipresencial/Presencial)' : 'duração (4/6/10 Meses)'}. Atualize o catálogo para filtrar por esta oferta.
                              </p>
                            )}
                            {hasActiveCourseFilters && (
                              <button
                                type="button"
                                onClick={clearCourseFilters}
                                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 rounded-xl text-xs font-bold cursor-pointer transition-all"
                              >
                                Limpar filtros
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ) : (
                  <>
                    {/* Render current courses */}
                    {!showRemoved && paginatedCourses.map((course, index) => {
                      const globalIndex = (currentPage - 1) * itemsPerPage + index + 1;
                      const { level, inscricaoBase } = getTabConfig(selectedTab);
                      const isGraduacao = level === 'graduacao';
                      const courseId = course.id;
                      const isMba = course.nome.toLowerCase().includes('mba');
                      const baseNameFormatted = formatCourseName(course.nome, false);
                      
                      let officialTitle = '';
                      if (isGraduacao) {
                        officialTitle = `Graduação em ${baseNameFormatted}`;
                      } else {
                        officialTitle = isMba 
                          ? baseNameFormatted 
                          : (baseNameFormatted.toLowerCase().startsWith('pós') 
                              ? baseNameFormatted.replace(/^pós[- ]graduação/i, 'Pós-Graduação') 
                              : `Pós-Graduação em ${baseNameFormatted}`);
                      }
                      
                      let dest = course.url;
                      if (isGraduacao && globalModality !== 'Todas' && course.linksPorModalidade?.[globalModality]) {
                        dest = course.linksPorModalidade[globalModality];
                      } else if (level === 'pos-graduacao' && globalDuration !== 'Todas' && course.duracoesDisponiveis.includes(globalDuration)) {
                        const durationMatch = globalDuration.match(/\d+/);
                        if (durationMatch) {
                          const durationNum = durationMatch[0];
                          dest = `${inscricaoBase}/pos-graduacao/inscricao?id=${course.id}&modality=EAD_${durationNum}&category=pos-graduacao`;
                        }
                      }

                      const matchedImg = findMatchingCourseImage(course.id);
                      const creativeDesc = generateCreativeDescription(course.nome, course.area);

                      return (
                        <tr key={globalIndex} className="hover:bg-slate-50/80 transition-colors">
                          <td className="px-4 py-3 font-mono text-slate-600">
                            <div className="flex items-center justify-between gap-1.5">
                              <span
                                className="truncate max-w-[120px] bg-slate-100 hover:bg-indigo-50 text-slate-700 font-mono px-2 py-0.5 rounded border border-slate-200 cursor-pointer text-[11px]"
                                title={`ID do Curso: ${courseId}`}
                                onClick={() => handleCopyCourse(courseId)}
                              >
                                {courseId}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleCopyCourse(courseId)}
                                className="p-1 hover:bg-slate-100 rounded text-slate-400 hover:text-slate-600 transition-colors shrink-0 cursor-pointer"
                                title="Copiar ID do Curso"
                              >
                                {copiedCourseName === courseId ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                              </button>
                            </div>
                          </td>
                          <td className="px-4 py-3 font-medium text-slate-800">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-semibold">{officialTitle}</span>
                                {newCourseIds.has(course.id) && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-300 shadow-2xs shrink-0 uppercase tracking-wider">
                                    <Sparkles className="w-3 h-3 text-emerald-600" />
                                    Novo
                                  </span>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={() => handleCopyCourse(officialTitle)}
                                className="p-1 hover:bg-slate-100 rounded text-slate-400 hover:text-slate-600 transition-colors shrink-0 cursor-pointer"
                                title="Copiar Título Oficial"
                              >
                                {copiedCourseName === officialTitle ? (
                                  <Check className="w-3 h-3 text-emerald-600" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                              </button>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-slate-600 font-normal">
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate max-w-[320px] text-xs text-slate-700" title={creativeDesc}>
                                {creativeDesc}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleCopyCourse(creativeDesc)}
                                className="p-1 hover:bg-slate-100 rounded text-slate-400 hover:text-slate-600 transition-colors shrink-0 cursor-pointer"
                                title="Copiar Descrição"
                              >
                                {copiedCourseName === creativeDesc ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                              </button>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-slate-600 font-normal">
                            <div className="flex flex-col gap-2">
                              <div className="flex items-center gap-2">
                                <span className="text-[10px] font-bold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-md border border-indigo-100">
                                  {getTabConfig(selectedTab).level === 'graduacao' 
                                    ? (globalModality === 'Todas' ? course.modalidade : globalModality) 
                                    : (globalDuration === 'Todas' ? course.duracao : globalDuration)}
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-2">
                                <a 
                                  href={dest} 
                                  target="_blank" 
                                  rel="noreferrer"
                                  className="truncate max-w-[200px] text-[10px] text-indigo-600 hover:text-indigo-800 hover:underline transition-colors"
                                  title={dest}
                                >
                                  {dest}
                                </a>
                                <button
                                  type="button"
                                  onClick={() => handleCopyCourse(dest)}
                                  className="p-1 hover:bg-slate-100 rounded text-slate-400 hover:text-slate-600 transition-colors shrink-0 cursor-pointer"
                                  title="Copiar Link"
                                >
                                  {copiedCourseName === dest ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                                </button>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-center">
                            {matchedImg ? (
                              <a
                                href={matchedImg.driveUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1.5 px-2 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-lg text-[11px] font-bold border border-indigo-200 transition-all"
                                title={matchedImg.name}
                              >
                                <img src={matchedImg.thumbnailUrl} alt="" className="w-4 h-4 rounded object-cover" referrerPolicy="no-referrer" />
                                <span>Ver Imagem</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 text-slate-400 border border-slate-200">
                                <ImageIcon className="w-3 h-3" />
                                Sem imagem
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}

                    {/* Render removed courses */}
                    {showRemoved && removedCourses.map((course, idx) => {
                      const baseNameFormatted = formatCourseName(course.nome, false);
                      const isMba = course.nome.toLowerCase().includes('mba');
                      const isGraduacao = getTabConfig(selectedTab).level === 'graduacao';
                      
                      let officialTitle = '';
                      if (isGraduacao) {
                        officialTitle = `Graduação em ${baseNameFormatted}`;
                      } else {
                        officialTitle = isMba 
                          ? baseNameFormatted 
                          : (baseNameFormatted.toLowerCase().startsWith('pós') 
                              ? baseNameFormatted.replace(/^pós[- ]graduação/i, 'Pós-Graduação') 
                              : `Pós-Graduação em ${baseNameFormatted}`);
                      }

                      return (
                        <tr key={`removed-${idx}`} className="bg-rose-50/30 hover:bg-rose-50 transition-colors opacity-80">
                          <td className="px-4 py-3 font-mono text-slate-400">
                            {course.id}
                          </td>
                          <td className="px-4 py-3 font-medium text-slate-500">
                            <div className="flex items-center gap-2">
                              <span className="line-through">{officialTitle}</span>
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-100 text-rose-700 border border-rose-200 uppercase tracking-wider">
                                Removido
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-slate-400 text-xs italic">
                            Curso não presente na última varredura.
                          </td>
                          <td className="px-4 py-3 text-slate-400 text-[10px]">
                            {course.url}
                          </td>
                          <td className="px-4 py-3 text-center text-slate-300">
                            -
                          </td>
                        </tr>
                      );
                    })}
                  </>
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination Controls */}
          {filteredCourses.length > 0 && !isLoadingCourses && (
            <div className="flex flex-col sm:flex-row justify-between items-center gap-3 pt-2 text-xs text-slate-500">
              <div className="tabular-nums">
                Exibindo <span className="font-bold text-slate-700">{(currentPage - 1) * itemsPerPage + 1}</span> até{' '}
                <span className="font-bold text-slate-700">
                  {Math.min(currentPage * itemsPerPage, filteredCourses.length)}
                </span>{' '}
                de <span className="font-bold text-indigo-600">{filteredCourses.length}</span> cursos
              </div>

              {totalPages > 1 && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                    disabled={currentPage === 1}
                    className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-700 rounded-xl font-bold cursor-pointer transition-all border border-slate-200"
                  >
                    Anterior
                  </button>
                  <span className="font-bold text-slate-700 px-2">
                    Página {currentPage} de {totalPages}
                  </span>
                  <button
                    type="button"
                    onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                    disabled={currentPage === totalPages}
                    className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-700 rounded-xl font-bold cursor-pointer transition-all border border-slate-200"
                  >
                    Próxima
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
        )}

        {/* Configuration Form for Google Drive */}
        <form onSubmit={handleFetchImages} className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
            
            {/* Folder Input Card */}
            <div className="md:col-span-12 bg-white rounded-3xl p-6 border border-slate-200 shadow-sm flex flex-col justify-between">
              <div>
                <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest mb-2">
                  Diretório Fonte
                </label>
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-4 gap-2">
                  <h2 className="text-lg font-bold text-slate-800 leading-tight">
                    Link da pasta do Google Drive
                  </h2>
                  <div className="flex items-center gap-1.5 px-3 py-1 bg-emerald-50 text-emerald-700 rounded-full text-[10px] font-bold border border-emerald-100">
                    <Sparkles className="w-3 h-3" />
                    CHAVE DE API CONFIGURADA NO SERVIDOR
                  </div>
                </div>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                    <LinkIcon className="h-5 w-5 text-slate-400" />
                  </div>
                  <input
                    type="url"
                    value={folderLink}
                    onChange={(e) => setFolderLink(e.target.value)}
                    placeholder="https://drive.google.com/drive/folders/..."
                    className="w-full pl-12 pr-4 py-3.5 bg-slate-50 border border-slate-200 rounded-2xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all font-medium"
                    required
                  />
                </div>
              </div>

              <div className="mt-4 flex items-center gap-2">
                {folderLink && (
                  <a
                    href={folderLink}
                    target="_blank"
                    rel="noreferrer"
                    className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold border border-slate-200 transition-all flex items-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-slate-500" />
                    Abrir Pasta no Drive
                  </a>
                )}
                <p className="text-[10px] text-slate-400 ml-auto italic">
                  * Não é necessário informar chave de API. O app utiliza a chave mestre do servidor.
                </p>
              </div>
            </div>

          </div>

          {/* Action Button */}
          <div className="flex justify-center">
            <button
              type="submit"
              disabled={isSearchingImages}
              className="px-8 py-4 bg-indigo-600 hover:bg-indigo-700 text-white rounded-2xl font-bold shadow-lg shadow-indigo-200 disabled:opacity-50 transition-all flex items-center gap-2 text-base cursor-pointer"
            >
              {isSearchingImages ? (
                <>
                  <RefreshCw className="w-5 h-5 animate-spin" />
                  Buscando Imagens na Pasta...
                </>
              ) : (
                <>
                  <Search className="w-5 h-5" />
                  Buscar e Carregar Imagens
                </>
              )}
            </button>
          </div>

          {imagesSearchError && (
            <div className="p-4 rounded-2xl bg-red-50 text-red-700 flex items-start gap-3 border border-red-200 shadow-xs">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-red-600" />
              <div className="text-sm">
                <strong className="font-bold block">Erro ao buscar imagens:</strong>
                <span>{imagesSearchError}</span>
              </div>
            </div>
          )}

          {imagesSearchSuccess && (
            <div className="p-4 rounded-2xl bg-emerald-50 text-emerald-800 flex items-start gap-3 border border-emerald-200 shadow-xs animate-fadeIn">
              <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-emerald-600" />
              <div className="text-sm">
                <strong className="font-bold block">Imagens carregadas:</strong>
                <span>{imagesSearchSuccess}</span>
              </div>
            </div>
          )}
        </form>

      </div>

      <GmailAlertModal
        isOpen={isGmailAlertModalOpen}
        onClose={() => setIsGmailAlertModalOpen(false)}
        onCatalogsUpdated={() => {
          if (selectedTab !== 'planilha_personalizada') {
            loadScrapedCourses(selectedTab);
          }
        }}
      />
    </div>
  );
}


