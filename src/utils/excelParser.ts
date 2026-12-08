import * as XLSX from 'xlsx';
import { ColumnInfo, FileDataStructure, SheetStructure } from '../types';

export function parseExcelFile(file: File): Promise<FileDataStructure> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = (e) => {
      try {
        const buffer = e.target?.result as ArrayBuffer;
        const workbook = XLSX.read(buffer, { type: 'array', cellDates: true });

        const sheets: SheetStructure[] = workbook.SheetNames.map((sheetName) => {
          const worksheet = workbook.Sheets[sheetName];
          
          // Get raw JSON array of objects
          const rawData = XLSX.utils.sheet_to_json<Record<string, any>>(worksheet, { header: 1 }) as any[][];
          
          if (!rawData || rawData.length === 0) {
            return {
              name: sheetName,
              headers: [],
              totalRows: 0,
              totalColumns: 0,
              columnsInfo: [],
              previewRows: [],
              allRows: [],
            };
          }

          // First non-empty row as header
          const rawHeaders = (rawData[0] || []).map((h, idx) => (h !== undefined && h !== null && String(h).trim() !== '' ? String(h).trim() : `Coluna ${idx + 1}`));
          const dataRows = rawData.slice(1).filter((row) => row && row.some((val) => val !== undefined && val !== null && String(val).trim() !== ''));

          // Build all rows as key-value objects
          const allRows: Record<string, any>[] = dataRows.map((row) => {
            const rowObj: Record<string, any> = {};
            rawHeaders.forEach((header, colIdx) => {
              rowObj[header] = row[colIdx] !== undefined && row[colIdx] !== null ? row[colIdx] : '';
            });
            return rowObj;
          });

          // Build preview rows as key-value objects
          const previewRows: Record<string, any>[] = allRows.slice(0, 15);

          // Compute column metadata across all data rows (up to 200 rows for speed)
          const sampleData = dataRows.slice(0, 200);
          const columnsInfo: ColumnInfo[] = rawHeaders.map((header, colIdx) => {
            const colValues = sampleData.map((row) => row[colIdx]).filter((val) => val !== undefined && val !== null && String(val).trim() !== '');
            
            const uniqueSet = new Set(colValues.map((v) => String(v)));
            const samples = Array.from(uniqueSet).slice(0, 3).map((v) => String(v));

            // Infer type
            let type: ColumnInfo['type'] = 'Texto';
            if (colValues.length > 0) {
              const isNum = colValues.every((v) => typeof v === 'number' || (!isNaN(Number(v)) && String(v).trim() !== ''));
              const isBool = colValues.every((v) => typeof v === 'boolean' || String(v).toLowerCase() === 'true' || String(v).toLowerCase() === 'false');
              const isDate = colValues.every((v) => v instanceof Date || (!isNaN(Date.parse(String(v))) && isNaN(Number(v))));

              if (isNum) type = 'Número';
              else if (isBool) type = 'Booleano';
              else if (isDate) type = 'Data';
              else type = 'Texto';
            }

            return {
              name: header,
              type,
              nonEmptyCount: colValues.length,
              uniqueCount: uniqueSet.size,
              samples,
            };
          });

          return {
            name: sheetName,
            headers: rawHeaders,
            totalRows: dataRows.length,
            totalColumns: rawHeaders.length,
            columnsInfo,
            previewRows,
            allRows,
          };
        });

        resolve({
          fileName: file.name,
          fileSize: file.size,
          sheets,
          activeSheetIndex: 0,
        });
      } catch (err) {
        reject(err || new Error('Falha ao ler arquivo Excel.'));
      }
    };

    reader.onerror = () => reject(new Error('Erro ao ler o arquivo selecionado.'));
    reader.readAsArrayBuffer(file);
  });
}

export function formatFileSize(bytes: number): string {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}
