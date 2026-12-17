import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LEGAL_DOCUMENTS,
  LEGAL_OPERATOR,
  LEGAL_TEMPLATE_NOTICE,
  getAdjacentLegalDocuments,
  getAllLegalSlugs,
  getLegalDocumentBySlug,
  isValidLegalSlug,
} from './legal-documents';
import { RECEIPT_DISCLAIMER } from './receipts';

test('legal documents catalog includes all 6 required unique slugs with valid structure', () => {
  const slugs = getAllLegalSlugs();
  assert.deepEqual(slugs, [
    'terms',
    'privacy',
    'disclaimer',
    'refunds',
    'acceptable-use',
    'android-sms-disclosure',
  ]);
  assert.equal(new Set(slugs).size, slugs.length);

  for (const doc of LEGAL_DOCUMENTS) {
    assert.ok(doc.title.trim().length > 0);
    assert.ok(doc.shortTitle.trim().length > 0);
    assert.ok(doc.summary.trim().length > 20);
    assert.ok(doc.sections.length >= 4, `${doc.slug} should have at least 4 sections`);

    const sectionIds = new Set<string>();
    for (const section of doc.sections) {
      assert.ok(section.id.trim().length > 0);
      assert.equal(sectionIds.has(section.id), false, `duplicate section id ${section.id}`);
      sectionIds.add(section.id);
      assert.ok(section.heading.trim().length > 0);
      assert.ok(section.paragraphs.length > 0);
      for (const p of section.paragraphs) {
        assert.ok(p.trim().length > 20);
      }
    }
  }
});

test('disclaimer embeds the exact locked receipt disclaimer and Ethio telecom independence notice', () => {
  const disclaimer = getLegalDocumentBySlug('disclaimer');
  assert.ok(disclaimer);
  const fullText = disclaimer.sections
    .flatMap((s) => [...s.paragraphs, ...(s.bullets ?? []), ...(s.callout ? [s.callout] : [])])
    .join('\n');

  assert.ok(fullText.includes(RECEIPT_DISCLAIMER));
  assert.match(fullText, /NOT owned by, affiliated with/i);
  assert.match(fullText, /Ethio telecom/i);
  assert.match(fullText, /never receives, holds, controls/i);
  assert.match(LEGAL_TEMPLATE_NOTICE, /not constitute legal advice/i);
  assert.equal(LEGAL_OPERATOR.brand, 'BirrGate');
  assert.equal(LEGAL_OPERATOR.organization, 'Nexgrid Digital Systems');
});

test('legal slug lookup rejects unknown and path-traversal values and returns adjacent docs', () => {
  assert.equal(isValidLegalSlug('terms'), true);
  assert.equal(isValidLegalSlug(''), false);
  assert.equal(isValidLegalSlug('../terms'), false);
  assert.equal(isValidLegalSlug('unknown-doc'), false);
  assert.equal(getLegalDocumentBySlug('../etc/passwd'), undefined);
  assert.equal(getLegalDocumentBySlug('nonexistent'), undefined);

  const firstAdj = getAdjacentLegalDocuments('terms');
  assert.equal(firstAdj.prev, null);
  assert.equal(firstAdj.next?.slug, 'privacy');

  const midAdj = getAdjacentLegalDocuments('disclaimer');
  assert.equal(midAdj.prev?.slug, 'privacy');
  assert.equal(midAdj.next?.slug, 'refunds');

  const lastAdj = getAdjacentLegalDocuments('android-sms-disclosure');
  assert.equal(lastAdj.prev?.slug, 'acceptable-use');
  assert.equal(lastAdj.next, null);
});
