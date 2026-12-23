import React, { useEffect, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { Download, FileText, X } from 'lucide-react';
import { PdfInlineViewer } from './PdfInlineViewer';

export type AttachmentKind = 'pdf' | 'image' | 'spreadsheet' | 'text' | 'other';

interface ParsedSheet {
  name: string;
  rows: string[][];
}

export interface AttachmentPreviewData {
  fileName: string;
  fileSize: number;
  title: string;
  subtitle?: string;
  kind: AttachmentKind;
  blobUrl?: string;
  pdfBytes?: ArrayBuffer;
  textContent?: string;
  sheets?: ParsedSheet[];
  onDownload?: () => void;
}

function detectKind(fileName: string, mimeType?: string): AttachmentKind {
  const lower = (fileName || '').toLowerCase();
  const mime = (mimeType || '').toLowerCase();
  if (lower.endsWith('.pdf') || mime === 'application/pdf') return 'pdf';
  if (/\.(png|jpe?g)$/.test(lower) || mime.startsWith('image/')) return 'image';
  if (/\.(xlsx|xls|csv)$/.test(lower) || mime.includes('spreadsheet') || mime.includes('excel')) {
    return 'spreadsheet';
  }
  if (/\.(txt|json)$/.test(lower) || mime.startsWith('text/') || mime === 'application/json') {
    return 'text';
  }
  return 'other';
}

function inferMime(fileName: string, fallback = 'application/octet-stream'): string {
  const lower = (fileName || '').toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.txt')) return 'text/plain';
  if (lower.endsWith('.csv')) return 'text/csv';
  if (lower.endsWith('.json')) return 'application/json';
  return fallback;
}

export async function buildAttachmentPreview(
  blob: Blob,
  meta: { fileName: string; fileSize: number; title: string; subtitle?: string; onDownload?: () => void }
): Promise<AttachmentPreviewData> {
  const kind = detectKind(meta.fileName, blob.type);
  if (kind === 'pdf') {
    const pdfBytes = await blob.arrayBuffer();
    const typed = new Blob([pdfBytes], { type: 'application/pdf' });
    return { ...meta, kind, pdfBytes, blobUrl: URL.createObjectURL(typed) };
  }
  if (kind === 'image') {
    const typed = new Blob([blob], { type: inferMime(meta.fileName, blob.type || 'application/octet-stream') });
    return { ...meta, kind, blobUrl: URL.createObjectURL(typed) };
  }
  if (kind === 'spreadsheet') {
    const buffer = await blob.arrayBuffer();
    const wb = XLSX.read(buffer, { type: 'array' });
    const sheets: ParsedSheet[] = wb.SheetNames.map((name) => {
      const matrix = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, defval: '' });
      return {
        name,
        rows: matrix.slice(0, 200).map((r) => (Array.isArray(r) ? r.map((c) => String(c ?? '')) : [])),
      };
    });
    return { ...meta, kind, sheets };
  }
  if (kind === 'text') {
    const raw = await blob.text();
    let textContent = raw;
    if (meta.fileName.toLowerCase().endsWith('.json')) {
      try {
        textContent = JSON.stringify(JSON.parse(raw), null, 2);
      } catch {
        textContent = raw;
      }
    }
    return { ...meta, kind, textContent };
  }
  return { ...meta, kind: 'other' };
}

interface InlineAttachmentPreviewProps {
  preview: AttachmentPreviewData;
  onClose: () => void;
}

export const InlineAttachmentPreview: React.FC<InlineAttachmentPreviewProps> = ({ preview, onClose }) => {
  const [sheetIdx, setSheetIdx] = useState(0);
  const prevUrlRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    setSheetIdx(0);
  }, [preview.fileName]);

  useEffect(() => {
    const prev = prevUrlRef.current;
    if (prev && prev !== preview.blobUrl) {
      URL.revokeObjectURL(prev);
    }
    prevUrlRef.current = preview.blobUrl;
  }, [preview.blobUrl]);

  useEffect(() => {
    return () => {
      if (prevUrlRef.current) URL.revokeObjectURL(prevUrlRef.current);
    };
  }, []);

  return (
    <div className="border-t-2 border-[#0c234d] bg-slate-50">
      <div className="px-5 py-3 bg-[#102347] text-white flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex items-center gap-2.5">
          <FileText className="w-4 h-4 text-sky-300 shrink-0" />
          <div className="min-w-0">
            <p className="text-xs font-bold truncate">
              {preview.fileName} — {preview.title}
            </p>
            {preview.subtitle && <p className="text-[11px] text-sky-200">{preview.subtitle}</p>}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {preview.onDownload && (
            <button
              type="button"
              onClick={preview.onDownload}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-xs font-semibold cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-slate-700 hover:bg-slate-600 text-white text-xs font-semibold cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span>Close</span>
          </button>
        </div>
      </div>

      <div className="p-4">
        {preview.kind === 'pdf' && preview.pdfBytes ? (
          <PdfInlineViewer
            data={preview.pdfBytes}
            fileName={preview.fileName}
            fallbackBlobUrl={preview.blobUrl}
          />
        ) : preview.kind === 'image' && preview.blobUrl ? (
          <div className="flex justify-center bg-white border border-slate-200 rounded p-4 overflow-auto max-h-[640px]">
            <img src={preview.blobUrl} alt={preview.fileName} className="max-w-full h-auto rounded" />
          </div>
        ) : preview.kind === 'spreadsheet' && preview.sheets ? (
          <div className="space-y-3">
            {preview.sheets.length > 1 && (
              <div className="flex flex-wrap gap-1.5">
                {preview.sheets.map((s, idx) => (
                  <button
                    key={s.name}
                    type="button"
                    onClick={() => setSheetIdx(idx)}
                    className={`px-3 py-1 rounded text-xs font-semibold cursor-pointer ${
                      sheetIdx === idx
                        ? 'bg-[#0c234d] text-white'
                        : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {s.name}
                  </button>
                ))}
              </div>
            )}
            <div className="overflow-auto max-h-[560px] border border-slate-300 rounded bg-white">
              {(() => {
                const sheet = preview.sheets[sheetIdx] || preview.sheets[0];
                if (!sheet || sheet.rows.length === 0) {
                  return <div className="p-6 text-center text-xs text-slate-500">This sheet is empty.</div>;
                }
                return (
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-100 text-slate-800 border-b border-slate-300">
                        {sheet.rows[0].map((h, i) => (
                          <th key={i} className="py-2 px-3 font-semibold border-r border-slate-200 whitespace-nowrap">
                            {h || `Col ${i + 1}`}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {sheet.rows.slice(1).map((row, rIdx) => (
                        <tr key={rIdx} className="hover:bg-slate-50">
                          {sheet.rows[0].map((_, cIdx) => (
                            <td key={cIdx} className="py-1.5 px-3 border-r border-slate-100 whitespace-nowrap text-slate-700">
                              {row[cIdx] ?? ''}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                );
              })()}
            </div>
          </div>
        ) : preview.kind === 'text' ? (
          <pre className="p-4 rounded border border-slate-300 bg-white text-xs text-slate-800 font-mono-num overflow-auto max-h-[560px] whitespace-pre-wrap">
            {preview.textContent}
          </pre>
        ) : (
          <div className="p-8 text-center text-xs text-slate-600 bg-white border border-slate-200 rounded">
            Inline preview is not available for this file type. Use the Download button to open it on your computer.
          </div>
        )}
      </div>
    </div>
  );
};
