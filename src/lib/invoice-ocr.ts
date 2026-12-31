import { createWorker } from 'tesseract.js';

export interface ParsedInvoiceResult {
  invoiceNo?: string;
  invoiceDate?: string; // DD-MM-YYYY
  netAmount?: string;
  tsvText: string;
  rawText: string;
  itemCount: number;
}

/**
 * Extracts text from a PDF (using embedded text if available, otherwise rendering
 * each page to a high-res canvas and running Tesseract OCR) or an image file.
 */
export async function extractTextFromInvoiceFile(
  file: File,
  onProgress?: (status: string, progress?: number) => void
): Promise<string> {
  const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');

  if (!isPdf) {
    onProgress?.('Running OCR on image...', 0);
    const worker = await createWorker('eng', 1, {
      logger: (m) => {
        if (m.status === 'recognizing text' && typeof m.progress === 'number') {
          onProgress?.('Recognizing text...', Math.round(m.progress * 100));
        }
      },
    });
    try {
      const { data } = await worker.recognize(file);
      return data.text || '';
    } finally {
      await worker.terminate();
    }
  }

  // PDF handling via pdfjs-dist legacy build (compatible with older browsers like Chrome 109 / Win 7)
  onProgress?.('Loading PDF...', 0);
  const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
  pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';

  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
  const numPages = pdf.numPages;

  // 1. Check if PDF already has selectable text
  let embeddedText = '';
  for (let pageNum = 1; pageNum <= numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const textContent = await page.getTextContent();
    const pageStrings = (textContent.items as Array<{ str?: string }>)
      .map((item) => item.str || '')
      .join(' ');
    embeddedText += pageStrings + '\n';
  }

  if (embeddedText.replace(/\s+/g, '').length > 100) {
    onProgress?.('Extracted PDF text...', 100);
    return embeddedText;
  }

  // 2. Scanned PDF: render each page to canvas and run Tesseract OCR
  const worker = await createWorker('eng', 1, {
    logger: (m) => {
      if (m.status === 'recognizing text' && typeof m.progress === 'number') {
        onProgress?.(`Running OCR...`, Math.round(m.progress * 100));
      }
    },
  });

  try {
    let fullText = '';
    for (let pageNum = 1; pageNum <= numPages; pageNum++) {
      onProgress?.(`Scanning page ${pageNum} of ${numPages}...`, Math.round(((pageNum - 1) / numPages) * 100));
      const page = await pdf.getPage(pageNum);
      const viewport = page.getViewport({ scale: 2.5 });

      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d');
      if (!context) continue;

      canvas.width = viewport.width;
      canvas.height = viewport.height;

      await page.render({ canvasContext: context, viewport, canvas }).promise;
      const { data } = await worker.recognize(canvas);
      fullText += (data.text || '') + '\n';
    }
    return fullText;
  } finally {
    await worker.terminate();
  }
}

/**
 * Normalizes common OCR mistakes in numbers and pack sizes, and parses
 * TASMAC invoice metadata + line items into tab-separated rows.
 */
export function parseTasmacOcrText(rawText: string): ParsedInvoiceResult {
  // Normalize table pipe characters and whitespace
  const cleanedLines = rawText
    .split('\n')
    .map((line) =>
      line
        .replace(/[|¦[\]{}]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter(Boolean);

  const joined = cleanedLines.join(' ');

  // Extract metadata
  const invNoMatch = joined.match(/(?:Invoice\s*No|Indent\s*Number)\s*:?\s*([A-Z0-9\/_-]+)/i);
  const invDateMatch = joined.match(/(?:Invoice|Indent)\s*Date\s*:?\s*(\d{1,2}[-\/]\d{1,2}[-\/]\d{4})/i);
  const netAmtMatch = joined.match(/Net\s*Amount\s*:?\s*[₹Rs.\s]*([\d,]+(?:\.\d+)?)/i);

  // Strip footer/header noise and merge into a single normalized stream for row extraction
  const stream = joined
    .replace(/\(C\)\s*Copyright\s+\d{4}\s+Tamil Nadu State Marketing Corporation[\s\S]*?https?:\/\/\S+\s+\d+\/\d+/gi, ' ')
    .replace(/\(C\)\s*Copyright\s+\d{4}\s+Tamil Nadu State Marketing Corporation[\s\S]*?(?:reserved|\d+\/\d+)/gi, ' ')
    // Fix common OCR typos in pack sizes like "180m1", "75Oml", "180 ml"
    .replace(/\b(\d+)\s*[mM][lL1I]\b/g, '$1ml')
    .replace(/\b(\d+)Oml\b/gi, '$10ml')
    .replace(/\s+/g, ' ')
    .trim();

  // Pattern A: 9-column TASMAC Invoice
  // SrNo BrandName PackSize Rate QtyCases QtyBottles AddedValue VAT% Amount
  const invoiceRowRegex =
    /(?:^|\s)(\d{1,3})\s+([A-Za-z0-9].*?)\s+(\d+\s*(?:ml|ltr|l))\s+([\d,]+(?:\.\d+)?)\s+(\d+)\s+(\d+)\s+([\d,]+(?:\.\d+)?)\s+\d+\s*%\s*([\d,]+(?:\.\d+)?)(?=\s|$)/gi;

  const tsvRows: string[] = [];
  let match: RegExpExecArray | null;

  while ((match = invoiceRowRegex.exec(stream)) !== null) {
    const srNo = match[1];
    const brandName = match[2].trim();
    const packSize = match[3].replace(/\s+/g, '').toLowerCase();
    const rate = match[4].replace(/,/g, '');
    const qtyCases = parseInt(match[5], 10) || 0;
    const qtyBottles = parseInt(match[6], 10) || 0;
    const qty = qtyBottles > 0 ? `${qtyCases}.${qtyBottles}` : `${qtyCases}`;
    const addedValue = match[7];
    const amount = match[8];

    tsvRows.push([srNo, brandName, packSize, rate, qty, addedValue, amount].join('\t'));
  }

  // Pattern B fallback: 7-column TASMAC Indent (require decimal on Amount so next row Sr.No isn't swallowed)
  if (tsvRows.length === 0) {
    const indentRowRegex =
      /(?:^|\s)(\d{1,3})\s+([A-Za-z0-9].*?)\s+(\d+\s*(?:ml|ltr|l))\s+([\d,]+(?:\.\d+)?)\s+([\d,]+(?:\.\d+)?)\s+([\d,]+(?:\.\d+)?)\s+([\d,]+\.\d+)(?=\s|$)/gi;
    while ((match = indentRowRegex.exec(stream)) !== null) {
      tsvRows.push([
        match[1],
        match[2].trim(),
        match[3].replace(/\s+/g, '').toLowerCase(),
        match[4],
        match[5],
        match[6],
        match[7],
      ].join('\t'));
    }
  }

  // Pattern C fallback: 6-column TASMAC Indent (Portrait print where Amount column is clipped off)
  if (tsvRows.length === 0) {
    // Strip clipped single/short Amount digit fragments sitting between AddedValue (.dd) and next row's Sr.No
    const cStream = stream.replace(/(\d+\.\d{2})\s+\d{1,3}(?=\s+\d{1,3}(?!\d)\s+)/g, '$1');
    const clippedIndentRegex =
      /(?:^|\s)(\d{1,3})\s+([A-Za-z0-9].*?)\s+(\d+\s*(?:ml|ltr|l))\s+([\d,]+\.\d+)\s+([\d,]+(?:\.\d+)?)\s+([\d,]+\.\d+)(?=\s|$)/gi;
    while ((match = clippedIndentRegex.exec(cStream)) !== null) {
      const rateNum = parseFloat(match[4].replace(/,/g, '')) || 0;
      const qtyNum = parseFloat(match[5].replace(/,/g, '')) || 0;
      const computedAmount = (rateNum * qtyNum).toFixed(2);
      tsvRows.push([
        match[1],
        match[2].trim(),
        match[3].replace(/\s+/g, '').toLowerCase(),
        match[4],
        match[5],
        match[6],
        computedAmount,
      ].join('\t'));
    }
  }

  return {
    invoiceNo: invNoMatch?.[1]?.trim(),
    invoiceDate: invDateMatch?.[1]?.trim(),
    netAmount: netAmtMatch?.[1]?.replace(/,/g, '').trim(),
    tsvText: tsvRows.join('\n'),
    rawText,
    itemCount: tsvRows.length,
  };
}
