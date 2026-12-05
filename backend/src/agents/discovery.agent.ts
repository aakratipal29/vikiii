import crypto from 'node:crypto';
import { extractEvidenceCandidates } from '../services/sourceIntelligence.service.js';
import { DiscoveryProposalSchema, type DiscoveryProposal, type SourceContext } from './contracts.js';

export function discoverEvidence(sources: SourceContext[], limit = 50): DiscoveryProposal[] {
  const proposals: DiscoveryProposal[] = [];
  const seen = new Set<string>();

  for (const source of sources) {
    const sourceDate = new Date(source.createdAt);
    const candidates = extractEvidenceCandidates(
      source.extractedText,
      Number.isNaN(sourceDate.getTime()) ? new Date() : sourceDate
    );
    for (const candidate of candidates) {
      const id = crypto
        .createHash('sha256')
        .update(`${source.id}\n${candidate.discoveryType}\n${candidate.evidenceExcerpt.toLowerCase().replace(/\s+/g, ' ').trim()}`)
        .digest('hex');
      if (seen.has(id)) continue;
      seen.add(id);
      const proposal = DiscoveryProposalSchema.safeParse({
        id,
        sourceItemId: source.id,
        discoveryType: candidate.discoveryType,
        title: `${candidate.deadlineAt ? 'Potential deadline' : 'Potential commitment'}: ${candidate.evidenceExcerpt.slice(0, 120)}`,
        description: candidate.deadlineAt
          ? 'Evidence suggests a date may be a deadline. Review it before acting.'
          : 'Evidence may describe a commitment. Review it before acting.',
        sourceReference: `${source.itemType}: ${source.title}`,
        evidenceExcerpt: candidate.evidenceExcerpt,
        deadlineAt: candidate.deadlineAt,
        confidence: candidate.confidence,
        suggestedAction: candidate.deadlineAt
          ? 'Confirm whether this date applies to you, then decide whether to create a task.'
          : 'Review the commitment and decide whether to create a task.',
      });
      if (proposal.success) proposals.push(proposal.data);
      if (proposals.length >= limit) return proposals;
    }
  }
  return proposals;
}
