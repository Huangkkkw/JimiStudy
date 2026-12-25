import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import AdmZip from 'adm-zip';
import { XMLParser } from 'fast-xml-parser';

const execFileAsync = promisify(execFile);

export interface ExtractedSlideInfo {
  pageNumber: number;
  text: string;
  speakerNotes: string;
}

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  preserveOrder: false,
  trimValues: false,
});

function collectParagraphText(node: unknown): string[] {
  const paragraphs: string[] = [];

  const extractRuns = (pNode: unknown): string => {
    if (!pNode || typeof pNode !== 'object') return '';
    const parts: string[] = [];
    const walk = (n: unknown): void => {
      if (n === null || n === undefined) return;
      if (typeof n === 'string' || typeof n === 'number') return;
      if (Array.isArray(n)) {
        for (const item of n) walk(item);
        return;
      }
      const obj = n as Record<string, unknown>;
      for (const [key, val] of Object.entries(obj)) {
        if (key === 'a:t') {
          if (typeof val === 'string' || typeof val === 'number') {
            parts.push(String(val));
          } else if (val && typeof val === 'object' && '#text' in (val as Record<string, unknown>)) {
            parts.push(String((val as Record<string, unknown>)['#text'] ?? ''));
          }
        } else if (key === 'a:br') {
          parts.push('\n');
        } else if (key === 'a:tab') {
          parts.push(' ');
        } else if (!key.startsWith('@_')) {
          walk(val);
        }
      }
    };
    walk(pNode);
    return parts.join('').replace(/[ \t]+/g, ' ').trim();
  };

  const findParagraphs = (n: unknown): void => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) {
      for (const item of n) findParagraphs(item);
      return;
    }
    const obj = n as Record<string, unknown>;
    for (const [key, val] of Object.entries(obj)) {
      if (key === 'a:p') {
        const list = Array.isArray(val) ? val : [val];
        for (const pItem of list) {
          const text = extractRuns(pItem);
          if (text) paragraphs.push(text);
        }
      } else if (!key.startsWith('@_')) {
        findParagraphs(val);
      }
    }
  };

  findParagraphs(node);
  return paragraphs;
}

function resolveZipTarget(baseDir: string, target: string): string {
  const normalized = path.posix.normalize(path.posix.join(baseDir, target));
  return normalized.replace(/^\/+/, '');
}

/**
 * Extracts slide text and speaker notes in exact presentation order from a .pptx file.
 */
export function extractPptxMetadata(pptxPath: string): ExtractedSlideInfo[] {
  try {
    const zip = new AdmZip(pptxPath);
    const orderedSlideEntries: string[] = [];

    const presEntry = zip.getEntry('ppt/presentation.xml');
    const presRelsEntry = zip.getEntry('ppt/_rels/presentation.xml.rels');

    if (presEntry && presRelsEntry) {
      const presXml = xmlParser.parse(presEntry.getData().toString('utf8'));
      const relsXml = xmlParser.parse(presRelsEntry.getData().toString('utf8'));

      const relMap = new Map<string, string>();
      const rawRels = relsXml?.Relationships?.Relationship;
      const relList = Array.isArray(rawRels) ? rawRels : rawRels ? [rawRels] : [];
      for (const rel of relList) {
        const id = rel?.['@_Id'];
        const target = rel?.['@_Target'];
        if (id && target) {
          relMap.set(String(id), resolveZipTarget('ppt', String(target)));
        }
      }

      const rawSldIds = presXml?.['p:presentation']?.['p:sldIdLst']?.['p:sldId'];
      const sldIdList = Array.isArray(rawSldIds) ? rawSldIds : rawSldIds ? [rawSldIds] : [];
      for (const sld of sldIdList) {
        const rId = sld?.['@_r:id'];
        if (rId && relMap.has(String(rId))) {
          orderedSlideEntries.push(relMap.get(String(rId))!);
        }
      }
    }

    // Fallback to numeric sorting if presentation.xml parsing yielded nothing
    if (orderedSlideEntries.length === 0) {
      const slideNames = zip
        .getEntries()
        .map((e) => e.entryName)
        .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
        .sort((a, b) => {
          const numA = parseInt(a.match(/slide(\d+)\.xml/i)?.[1] || '0', 10);
          const numB = parseInt(b.match(/slide(\d+)\.xml/i)?.[1] || '0', 10);
          return numA - numB;
        });
      orderedSlideEntries.push(...slideNames);
    }

    const results: ExtractedSlideInfo[] = [];

    orderedSlideEntries.forEach((slidePath, idx) => {
      const pageNumber = idx + 1;
      const slideEntry = zip.getEntry(slidePath);
      let text = '';
      let speakerNotes = '';

      if (slideEntry) {
        try {
          const slideObj = xmlParser.parse(slideEntry.getData().toString('utf8'));
          text = collectParagraphText(slideObj).join('\n');
        } catch {
          text = '';
        }
      }

      // Look up linked speaker notes via slide's .rels
      const slideBaseName = path.posix.basename(slidePath);
      const slideDir = path.posix.dirname(slidePath);
      const relsPath = path.posix.join(slideDir, '_rels', `${slideBaseName}.rels`);
      const slideRelsEntry = zip.getEntry(relsPath);

      if (slideRelsEntry) {
        try {
          const relsObj = xmlParser.parse(slideRelsEntry.getData().toString('utf8'));
          const rawRels = relsObj?.Relationships?.Relationship;
          const relList = Array.isArray(rawRels) ? rawRels : rawRels ? [rawRels] : [];
          const notesRel = relList.find(
            (r) =>
              typeof r?.['@_Type'] === 'string' &&
              r['@_Type'].toLowerCase().includes('notesslide')
          );
          if (notesRel?.['@_Target']) {
            const notesPath = resolveZipTarget(slideDir, String(notesRel['@_Target']));
            const notesEntry = zip.getEntry(notesPath);
            if (notesEntry) {
              const notesObj = xmlParser.parse(notesEntry.getData().toString('utf8'));
              const paragraphs = collectParagraphText(notesObj).filter(
                (p) => p !== String(pageNumber)
              );
              speakerNotes = paragraphs.join('\n').trim();
            }
          }
        } catch {
          speakerNotes = '';
        }
      }

      results.push({ pageNumber, text, speakerNotes });
    });

    return results;
  } catch (err) {
    console.warn('[pptx] Failed to parse PPTX XML metadata:', err);
    return [];
  }
}

async function runPowerShellComConversion(
  progId: 'PowerPoint.Application' | 'KWPP.Application',
  processName: 'POWERPNT' | 'wpp',
  inputPath: string,
  outputPdfPath: string
): Promise<void> {
  const script = `
$ErrorActionPreference = 'Stop'
$inPath = $env:STUDYHELPER_PPTX_IN
$outPath = $env:STUDYHELPER_PDF_OUT
$hadProc = @(Get-Process -Name '${processName}' -ErrorAction SilentlyContinue).Count -gt 0
$app = $null
$pres = $null
try {
  $app = New-Object -ComObject '${progId}'
  $pres = $app.Presentations.Open($inPath, $true, $true, $false)
  $pres.SaveAs($outPath, 32)
} finally {
  if ($pres -ne $null) {
    try { $pres.Close() } catch {}
    [System.Runtime.InteropServices.Marshal]::ReleaseComObject($pres) | Out-Null
  }
  if ($app -ne $null) {
    try {
      if (-not $hadProc -and $app.Presentations.Count -eq 0) {
        $app.Quit()
      }
    } catch {}
    [System.Runtime.InteropServices.Marshal]::ReleaseComObject($app) | Out-Null
  }
  [GC]::Collect()
  [GC]::WaitForPendingFinalizers()
}
`;

  await execFileAsync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', script],
    {
      timeout: 120_000,
      env: {
        ...process.env,
        STUDYHELPER_PPTX_IN: path.resolve(inputPath),
        STUDYHELPER_PDF_OUT: path.resolve(outputPdfPath),
      },
    }
  );

  if (!fs.existsSync(outputPdfPath) || fs.statSync(outputPdfPath).size < 100) {
    throw new Error(`${progId} finished without generating a valid PDF`);
  }
}

async function runLibreOfficeConversion(inputPath: string, outputPdfPath: string): Promise<void> {
  const outDir = path.dirname(outputPdfPath);
  const candidates = [
    'soffice',
    'C:\\Program Files\\LibreOffice\\program\\soffice.exe',
    'C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe',
  ];

  let lastErr: unknown;
  for (const bin of candidates) {
    try {
      await execFileAsync(
        bin,
        ['--headless', '--convert-to', 'pdf', '--outdir', outDir, path.resolve(inputPath)],
        { timeout: 120_000 }
      );
      const expectedName = `${path.basename(inputPath, path.extname(inputPath))}.pdf`;
      const produced = path.join(outDir, expectedName);
      if (fs.existsSync(produced)) {
        if (path.resolve(produced) !== path.resolve(outputPdfPath)) {
          fs.renameSync(produced, outputPdfPath);
        }
        return;
      }
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error('LibreOffice not available');
}

/**
 * Converts a .pptx or .ppt file to a high-fidelity PDF using local PowerPoint (preferred),
 * WPS Office, or LibreOffice.
 */
export async function convertPresentationToPdf(
  inputPath: string,
  outputPdfPath: string
): Promise<{ converter: string }> {
  const errors: string[] = [];

  if (process.platform === 'win32') {
    try {
      await runPowerShellComConversion('PowerPoint.Application', 'POWERPNT', inputPath, outputPdfPath);
      return { converter: 'Microsoft PowerPoint' };
    } catch (err) {
      errors.push(`PowerPoint: ${err instanceof Error ? err.message : String(err)}`);
    }

    try {
      await runPowerShellComConversion('KWPP.Application', 'wpp', inputPath, outputPdfPath);
      return { converter: 'WPS Presentation' };
    } catch (err) {
      errors.push(`WPS: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  try {
    await runLibreOfficeConversion(inputPath, outputPdfPath);
    return { converter: 'LibreOffice' };
  } catch (err) {
    errors.push(`LibreOffice: ${err instanceof Error ? err.message : String(err)}`);
  }

  throw new Error(
    `无法自动将 PPT 转换为 PDF。请确认本机 PowerPoint/WPS/LibreOffice 可正常启动，或先手动将 PPT 另存为 PDF 后导入。\n详情：${errors.join(' | ')}`
  );
}

/**
 * Determines exact PDF page count using pdfjs-dist legacy Node build.
 */
export async function getPdfPageCount(pdfPath: string): Promise<number> {
  try {
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const data = new Uint8Array(fs.readFileSync(pdfPath));
    const loadingTask = pdfjs.getDocument({
      data,
      useSystemFonts: true,
      disableFontFace: true,
      verbosity: 0,
    });
    const doc = await loadingTask.promise;
    const count = doc.numPages;
    await doc.destroy();
    return count;
  } catch (err) {
    console.warn('[pdf] pdfjs page count failed, using fallback:', err);
    // Lightweight fallback
    const buf = fs.readFileSync(pdfPath).toString('latin1');
    const matches = buf.match(/\/Type\s*\/Page\b(?!s)/g);
    return matches ? Math.max(1, matches.length) : 1;
  }
}
