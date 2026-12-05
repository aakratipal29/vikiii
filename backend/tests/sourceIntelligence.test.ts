import { describe, expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import {
  analyzeSourceItem,
  extractDocumentText,
  extractEvidenceCandidates,
  normalizeSourceText,
} from '../src/services/sourceIntelligence.service.js';

function createSinglePagePdf(text: string): Buffer {
  const safeText = text.replace(/([\\()])/g, '\\$1');
  const stream = `BT /F1 12 Tf 72 720 Td (${safeText}) Tj ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let document = '%PDF-1.4\n';
  const offsets = [0];
  for (let index = 0; index < objects.length; index += 1) {
    offsets.push(Buffer.byteLength(document));
    document += `${index + 1} 0 obj\n${objects[index]}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(document);
  document += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  document += offsets.slice(1).map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('');
  document += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return Buffer.from(document);
}

describe('Phase 5 source text normalization and evidence extraction', () => {
  it('extracts searchable text from a PDF document', async () => {
    const text = await extractDocumentText(
      createSinglePagePdf('Please submit the form by December 15, 2026.'),
      'application/pdf'
    );
    expect(text).toContain('Please submit the form by December 15, 2026.');
  });

  it('extracts plain text and normalizes it through the same pipeline', async () => {
    const text = await extractDocumentText(
      Buffer.from('Please submit the report by 2026-12-15.\r\n', 'utf8'),
      'text/plain'
    );
    expect(text).toBe('Please submit the report by 2026-12-15.');
  });

  it('extracts raw text from a DOCX file', async () => {
    const fixturePath = new URL(
      '../../node_modules/mammoth/test/test-data/single-paragraph.docx',
      import.meta.url
    );
    const buffer = await readFile(fixturePath);
    expect(await extractDocumentText(buffer, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'))
      .toBe('Walking on imported air');
  });

  it('normalizes newlines, tabs, nonbreaking spaces, and repeated blank lines', () => {
    expect(normalizeSourceText('  Alpha\r\n\tBeta\u00a0  \n\n\nGamma  ')).toBe(
      'Alpha\nBeta\n\nGamma'
    );
  });

  it('extracts a possible deadline with a literal evidence excerpt and date', () => {
    const candidates = extractEvidenceCandidates(
      'Please submit the signed verification form by December 15, 2026 at 5 PM.',
      new Date('2026-12-01T08:00:00.000Z')
    );

    expect(candidates).toHaveLength(1);
    expect(candidates[0]).toMatchObject({
      discoveryType: 'deadline',
      deadlineAt: '2026-12-15T00:00:00.000Z',
      confidence: 0.78,
      evidenceExcerpt: 'Please submit the signed verification form by December 15, 2026 at 5 PM.',
    });
  });

  it('uses source date for relative deadlines and identifies follow-up commitments', () => {
    const candidates = extractEvidenceCandidates(
      'Please reply within 3 days. Please confirm whether Tuesday works.',
      new Date('2026-12-01T08:00:00.000Z')
    );

    expect(candidates[0]?.deadlineAt).toBe('2026-12-04T08:00:00.000Z');
    expect(candidates[0]?.discoveryType).toBe('deadline');
    expect(candidates[1]?.discoveryType).toBe('promised_followup');
    expect(candidates[1]?.deadlineAt).toBeNull();
  });

  it('ignores dates without an obligation cue and deduplicates repeated evidence', () => {
    const candidates = extractEvidenceCandidates(
      'The conference is on December 15, 2026. Please submit the report by December 15, 2026. Please submit the report by December 15, 2026.'
    );

    expect(candidates).toHaveLength(1);
    expect(candidates[0]?.evidenceExcerpt).toContain('Please submit the report');
  });

  it('skips an already persisted discovery when the same source is analyzed again', async () => {
    const source = {
      id: 'source-1',
      user_id: 'user-1',
      item_type: 'note',
      title: 'Application note',
      mime_type: 'text/plain',
      file_size_bytes: null,
      extracted_text: 'Please submit the report by December 15, 2026.',
      summary: null,
      metadata: {},
      processing_status: 'analyzed',
      created_at: '2026-12-01T08:00:00.000Z',
      updated_at: '2026-12-01T08:00:00.000Z',
    };
    let sourceQueries = 0;
    let discoveryInsertCalls = 0;

    const supabase = {
      from(table: string) {
        const query: Record<string, (...args: unknown[]) => unknown> = {};
        query.select = () => query;
        query.update = () => query;
        query.insert = () => {
          if (table === 'discoveries') discoveryInsertCalls += 1;
          return query;
        };
        query.eq = () => query;
        query.maybeSingle = async () => {
          if (table === 'source_items') {
            sourceQueries += 1;
            return { data: source, error: null };
          }
          return { data: { id: 'discovery-existing' }, error: null };
        };
        query.single = async () => ({ data: { ...source, processing_status: 'analyzed' }, error: null });
        query.then = (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
          Promise.resolve({ data: null, error: null }).then(resolve, reject);
        return query;
      },
    };

    const result = await analyzeSourceItem('user-1', supabase as never, 'source-1');
    expect(sourceQueries).toBe(1);
    expect(discoveryInsertCalls).toBe(0);
    expect(result.discoveriesCreated).toBe(0);
    expect(result.duplicatesSkipped).toBe(1);
  });
});
