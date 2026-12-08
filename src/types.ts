export interface ColumnInfo {
  name: string;
  type: 'Texto' | 'Número' | 'Data' | 'Booleano' | 'Misto';
  nonEmptyCount: number;
  uniqueCount: number;
  samples: string[];
}

export interface SheetStructure {
  name: string;
  headers: string[];
  totalRows: number;
  totalColumns: number;
  columnsInfo: ColumnInfo[];
  previewRows: Record<string, any>[];
  allRows: Record<string, any>[];
}

export interface FileDataStructure {
  fileName: string;
  fileSize: number;
  sheets: SheetStructure[];
  activeSheetIndex: number;
}
