import Anthropic from '@anthropic-ai/sdk';
import fs from 'fs/promises';
import path from 'path';
import { PROJECT_ROOT } from '../python.js';

const MODEL = 'claude-sonnet-4-20250514';
const MAX_TOKENS = 4096;

export async function generateCorrections(session) {
  const client = new Anthropic();
  const systemPrompt = await loadSystemPrompt(session);
  const allDeficit = session.allFindings?.deficit || [];

  // Filter to correctable dimensions
  const correctableDimensions = ['hedging_language', 'filler_words', 'conviction_language'];
  const passages = allDeficit.filter(f => correctableDimensions.includes(f.dimension));

  let corrections = [];

  if (passages.length > 0) {
    const template = await fs.readFile(
      path.join(PROJECT_ROOT, 'prompts', 'corrections.txt'), 'utf-8'
    );
    const prompt = template.replace('{{PASSAGES}}', JSON.stringify(passages, null, 2));

    corrections = await callAPI(client, systemPrompt, prompt, session);
  }

  // Post-processing: inject context-sensitive double-bind notes (deterministic)
  // Section 11 (Signal Strength vs. Audience Reception) is always in the report.
  // Per-finding notes are opt-in via --reception-notes (default: on).
  const allFindings = [...allDeficit];
  if (session.receptionNotes !== false) {
    injectDoubleBindNotes(allFindings, session.context);
  }

  // Assemble corrections text with pause markers
  const assembledText = assembleCorrectionsText(corrections, session.transcript);

  // Build complete findings JSON
  const findings = {
    session_id: session.sessionId,
    pattern_summary: session.synthesisResult?.pattern_summary || '',
    deficit_findings: allDeficit,
    corrections,
    positive_findings: session.allFindings?.positive || [],
    visual_patterns: session.visualMetrics || {},
    assembled_corrections_text: assembledText,
    sources_consulted: session.synthesisResult?.sources_consulted || [
      'Hewlett 2023', 'Burgoon et al. 2021', 'NCVS 2022'
    ],
    top_3_recommendations: session.synthesisResult?.top_3_recommendations || [],
    key_metrics: session.synthesisResult?.key_metrics || {}
  };

  // Write findings.json
  const findingsPath = path.join(session.tmpDir, 'findings.json');
  await fs.writeFile(findingsPath, JSON.stringify(findings, null, 2));
  session.findings = findings;

  if (session.verbose) {
    console.log(`[EP] Corrections: ${corrections.length} generated`);
    console.log(`[EP] Findings written: ${findingsPath}`);
    console.log(`[EP] Total findings: ${allDeficit.length} deficit, ${findings.positive_findings.length} positive`);
  }
}

// ── Context-sensitive double-bind notes ──

const CONTEXT_ENVIRONMENTS = {
  corporate: {
    keywords: ['corporate', 'executive', 'leadership', 'management', 'team meeting', 'all-hands', 'town hall', 'c-suite', 'vp', 'director', 'quarterly', 'strategy'],
    hedging: `In corporate leadership settings, hedging language ("I think," "sort of") directly undermines perceived decisiveness — the dimension most correlated with promotion readiness (Hewlett, 2023). Research documents that women in corporate hierarchies face a narrower band: hedging costs credibility, but unhedged directness sometimes triggers backlash from audiences expecting relational warmth. The most effective corporate pattern documented by Trzebiatowski et al. (2022) is to lead with the declarative claim, then add a single warm-close ("I'm confident in this direction — and I want to hear where you see risks"). This preserves authority while signaling collaboration.`,
    conviction: `In corporate settings, ownership language ("I decided," "my recommendation is") maps directly to Hewlett's Gravitas pillar — the strongest predictor of executive advancement. Research documents a reception gap: identical ownership language from men and women is sometimes evaluated differently by senior leadership audiences (Eagly & Karau, 2002). The signal itself remains the right target. In hierarchical corporate environments specifically, pairing ownership language with data-grounding ("The data shows X, and my recommendation is Y") is documented as the most penalty-resistant form of assertiveness.`,
    vocal: `Corporate presentation norms reward controlled vocal delivery. NCVS benchmarks (140–160 WPM) apply regardless of speaker gender. Research documents that women's vocal authority patterns — particularly lower pitch and deliberate pace — are more scrutinized in corporate settings than in media or keynote contexts. Strategic pausing before key claims is the highest-leverage vocal signal in these environments: it reads as deliberation, not hesitation.`
  },
  board: {
    keywords: ['board', 'investor', 'shareholder', 'fundraising', 'pitch', 'due diligence', 'fiduciary', 'governance'],
    hedging: `Board and investor audiences have the lowest tolerance for hedging language documented in EP research (Hewlett, 2023). "I think" or "hopefully" in a board context costs more credibility per instance than in any other professional setting. Research also documents that women presenting to boards face amplified scrutiny on certainty signals (Flink et al., 2024). The effective pattern: eliminate hedges entirely from board-facing content. Where genuine uncertainty exists, name it explicitly ("The range is $2–4M depending on X") rather than hedging around it ("I think it might be around $3M").`,
    conviction: `Board audiences evaluate conviction language as a proxy for operator competence. Distancing language ("one could argue," "some might say") is particularly costly in this context. The documented double bind is acute in board settings: the same assertive "the answer is" framing that builds credibility for some speakers triggers "too aggressive" reception for others based on audience assumptions (Trzebiatowski et al., 2022). The risk-minimizing approach in board contexts is to anchor claims in evidence and outcomes — conviction grounded in data is the most audience-proof form of authority.`,
    vocal: `Board presentations reward a narrower pace band than other contexts — 140–150 WPM with longer strategic pauses signals control and gravity. NCVS benchmarks apply equally to all speakers. In board settings specifically, pace spikes above 170 WPM during Q&A read as defensiveness regardless of speaker gender. Deliberate deceleration on financial claims and strategic recommendations is the highest-value vocal pattern in this context.`
  },
  media: {
    keywords: ['media', 'interview', 'press', 'journalist', 'news', 'television', 'tv', 'camera', 'reporter'],
    hedging: `Media interviews compress message into sound bites — hedging language wastes scarce airtime and weakens the quote a journalist will extract. Research documents that hedge-free responses are 3x more likely to be quoted accurately (Hewlett, 2023). The double bind in media contexts has a specific shape: women who give direct, hedge-free answers are sometimes framed as "combative" in editorial context (Flink et al., 2024). The documented counter-strategy is to lead with a clean declarative answer, then bridge: "The answer is X. Here's why that matters."`,
    conviction: `Media interviews reward strong ownership language more than any other context — it produces quotable, clear messaging. The reception asymmetry documented by Trzebiatowski et al. (2022) applies: assertive framing from some speakers is received as "confident" while identical framing from others is received as "difficult." In media contexts, the most effective approach is conviction paired with audience-facing language ("What matters for [audience/customers/patients] is...") which grounds assertiveness in service rather than ego.`,
    vocal: `Media vocal delivery favors a slightly faster pace (145–165 WPM) than corporate presentations, with shorter pauses. The NCVS benchmarks remain the baseline. In media contexts specifically, vocal variety matters more than in any other setting — monotone delivery in a media interview reads as disengaged or scripted. Research documents that women's vocal patterns in media settings face pitch-policing that men's do not (NCVS, 2022). Developing a natural dynamic range between emphasis and baseline is more effective than targeting any specific pitch.`
  },
  podcast: {
    keywords: ['podcast', 'long-form', 'conversation', 'episode', 'host', 'guest'],
    hedging: `Podcast conversations are more forgiving of occasional hedging than formal presentations — the conversational register makes some hedging feel natural. However, habitual hedging ("I think," "sort of") still undermines authority over a long-form conversation (Hewlett, 2023). The double bind is less acute in podcast contexts than in corporate or board settings, because the conversational format normalizes a wider range of communication styles. The effective pattern: eliminate hedges from your substantive claims while allowing natural hedging in transitional/social moments.`,
    conviction: `Long-form podcast conversations reward a blend of conviction and genuine curiosity that reads as intellectual confidence. Pure declarative ownership language can sound rehearsed in a conversational format. Research documents that the most effective podcast communicators alternate between strong claims and authentic questions — this pattern builds authority without triggering the assertiveness penalty documented by Trzebiatowski et al. (2022).`,
    vocal: `Podcast delivery rewards a conversational pace (135–160 WPM) with natural variation. Strategic pauses work differently here — they signal thoughtfulness rather than authority. The NCVS benchmarks are a reference point, not a target range. In podcast contexts, the documented double bind around vocal patterns is lower than in corporate settings — audiences expect and accept more vocal range and personality.`
  },
  keynote: {
    keywords: ['keynote', 'conference', 'presentation', 'talk', 'stage', 'audience', 'speaker', 'summit', 'symposium'],
    hedging: `Keynote audiences grant the speaker high status by default — hedging language actively undermines that status grant (Hewlett, 2023). On stage, every "I think" and "sort of" is amplified by the formal context. Research documents that the double bind is present but attenuated in keynote settings: the audience has already opted in to hearing this speaker, which provides more permission for directness (Flink et al., 2024). The effective keynote pattern: eliminate all hedges from your core message. If you want to acknowledge complexity, use "What I've learned is..." rather than "I think maybe..."`,
    conviction: `Keynotes reward the strongest conviction language of any context. The audience expects a point of view. Distancing language ("one could argue") feels evasive from a keynote stage. The documented double bind operates differently here than in meetings: keynote audiences are more receptive to assertiveness across speaker demographics because the format itself authorizes authority (Trzebiatowski et al., 2022). This is the context where maximizing conviction language carries the lowest reception risk.`,
    vocal: `Keynote vocal delivery should sit at 140–155 WPM — slightly slower than conversation — with pronounced strategic pauses (2–3 seconds) before key claims. These pauses are the highest-impact vocal signal on stage. NCVS benchmarks apply. Research documents that women keynote speakers face more vocal scrutiny than men, particularly on pitch and pace stability. Pace-for-emphasis (deliberate 15–20% deceleration on key claims) is the most effective vocal technique in this context because it reads as intentional authority regardless of audience assumptions.`
  }
};

const DEFAULT_NOTES = {
  hedging: `Research documents that reducing hedging language improves perceived competence across professional contexts (Hewlett, 2023). For speakers navigating environments where assertiveness may be received differently based on audience assumptions, the most effective approach is to combine direct substance with brief relational framing \u2014 clear declarative content bookended by warm opening/closing cues. This retains authority while reducing likeability risk (Trzebiatowski, McCluney & Hernandez, 2022).`,
  conviction: `The recommendation to use declarative ownership language is consistent across all communication research frameworks (Hewlett, 2023; Burgoon et al., 2021). Research documents a reception asymmetry: assertive language may be evaluated differently depending on audience assumptions about the speaker (Eagly & Karau, 2002). The signal itself remains the right target; awareness of your specific audience context is the calibration layer this tool cannot provide.`,
  vocal: `Vocal delivery benchmarks (NCVS, 2022) apply regardless of speaker gender. Research documents that women's vocal patterns are assessed differently by some audiences \u2014 a factor outside the speaker's control. Developing controlled pace, strategic pausing, and vocal variety maximizes signal strength within your sphere of influence.`
};

function detectContext(contextString) {
  if (!contextString) return null;
  const lower = contextString.toLowerCase();

  // Check each environment, return first match (ordered by specificity)
  for (const [env, config] of Object.entries(CONTEXT_ENVIRONMENTS)) {
    for (const keyword of config.keywords) {
      if (lower.includes(keyword)) return env;
    }
  }
  return null;
}

function injectDoubleBindNotes(findings, contextString) {
  const env = detectContext(contextString);
  const notes = env ? CONTEXT_ENVIRONMENTS[env] : null;

  for (const finding of findings) {
    // Inject notes for all deficit findings in these dimensions (no score threshold)
    if (finding.dimension === 'hedging_language') {
      finding.double_bind_note = notes?.hedging || DEFAULT_NOTES.hedging;
    }
    if (finding.dimension === 'conviction_language') {
      finding.double_bind_note = notes?.conviction || DEFAULT_NOTES.conviction;
    }
    if (finding.dimension === 'vocal_authority') {
      finding.double_bind_note = notes?.vocal || DEFAULT_NOTES.vocal;
    }
  }
}

function assembleCorrectionsText(corrections, transcript) {
  if (!corrections || corrections.length === 0) {
    return transcript?.full_text || '';
  }

  // Sort corrections by linked observation timestamp
  const sorted = [...corrections].sort((a, b) => {
    const aId = parseInt(a.linked_observation_id?.replace(/\D/g, '') || '0');
    const bId = parseInt(b.linked_observation_id?.replace(/\D/g, '') || '0');
    return aId - bId;
  });

  // Build corrected text with pause markers
  let assembled = '';
  for (const cor of sorted) {
    if (assembled) assembled += ' [PAUSE_1500] ';
    assembled += cor.corrected_text || cor.original_text;
  }

  // Add paragraph-level pauses at major breaks
  assembled = assembled.replace(/\.\s+/g, '. [PAUSE_1500] ');
  assembled = assembled.replace(/([.!?])\s*\[PAUSE_1500\]\s*\[PAUSE_1500\]/g, '$1 [PAUSE_2500]');

  return assembled;
}

// compareToBenchmarks removed in v1 — exemplar benchmarks are a v2 feature.
// See SKILL-exemplars.md for v2 planning.

async function callAPI(client, systemPrompt, prompt, session) {
  const delays = [2000, 4000, 8000, 16000];
  for (let attempt = 0; attempt <= 3; attempt++) {
    try {
      const response = await client.messages.create({
        model: MODEL,
        max_tokens: MAX_TOKENS,
        system: systemPrompt,
        messages: [{ role: 'user', content: prompt }]
      });
      if (session.verbose) {
        console.log(`[EP] API call: ${response.usage.input_tokens} in, ${response.usage.output_tokens} out`);
      }
      const text = response.content[0].text.trim();
      try { const p = JSON.parse(text); return Array.isArray(p) ? p : [p]; } catch {}
      const cb = text.match(/```(?:json)?\s*([\s\S]*?)```/);
      if (cb) { try { const p = JSON.parse(cb[1].trim()); return Array.isArray(p) ? p : [p]; } catch {} }
      const am = text.match(/\[[\s\S]*\]/);
      if (am) { try { return JSON.parse(am[0]); } catch {} }
      return [];
    } catch (err) {
      if (err.status === 429 && attempt < 3) { await sleep(delays[attempt]); continue; }
      if (session.verbose) console.warn(`[EP] Corrections API error: ${err.message}`);
      return [];
    }
  }
  return [];
}

async function loadSystemPrompt(session) {
  const template = await fs.readFile(
    path.join(PROJECT_ROOT, 'prompts', 'system.txt'), 'utf-8'
  );
  return template.replace('{{CONTEXT}}', session.context || 'Not specified');
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}
