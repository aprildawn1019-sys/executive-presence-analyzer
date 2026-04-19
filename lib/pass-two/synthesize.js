import Anthropic from '@anthropic-ai/sdk';
import fs from 'fs/promises';
import path from 'path';
import { PROJECT_ROOT } from '../python.js';

const MODEL = 'claude-sonnet-4-20250514';
const MAX_TOKENS = 4096;

export async function synthesize(session) {
  const client = new Anthropic();
  const systemPrompt = await loadSystemPrompt(session);

  // Merge all findings
  const allDeficit = [
    ...(session.visualFindings?.deficit || []),
    ...(session.vocalFindings?.deficit || [])
  ];
  const allPositive = [
    ...(session.visualFindings?.positive || []),
    ...(session.vocalFindings?.positive || [])
  ];

  session.allFindings = { deficit: allDeficit, positive: allPositive };

  // Load synthesis prompt
  const template = await fs.readFile(
    path.join(PROJECT_ROOT, 'prompts', 'synthesis.txt'), 'utf-8'
  );

  const prompt = template
    .replace('{{DEFICIT_FINDINGS}}', JSON.stringify(allDeficit, null, 2))
    .replace('{{POSITIVE_FINDINGS}}', JSON.stringify(allPositive, null, 2))
    .replace('{{METRICS}}', JSON.stringify(session.metrics, null, 2));

  // Pass 5: Integrated synthesis
  const response = await callAPI(client, systemPrompt, prompt, session);

  if (!response) {
    session.synthesisResult = {
      pattern_summary: '',
      top_3_recommendations: [],
      key_metrics: {},
      sources_consulted: ['Hewlett 2023', 'Burgoon et al. 2021', 'NCVS 2022']
    };
    console.warn('[EP] Warning: Synthesis API call failed — using fallback.');
  } else {
    session.synthesisResult = response;
  }

  // Populate visual_metrics from visual findings
  const visualDeficit = session.visualFindings?.deficit || [];
  const visualPositive = session.visualFindings?.positive || [];
  const allVisual = [...visualDeficit, ...visualPositive];

  const eyeContactFrames = allVisual.filter(f => f.dimension === 'trust_signals');
  const dominanceFrames = allVisual.filter(f => f.dimension === 'dominance_signals');
  const composureFrames = allVisual.filter(f => f.dimension === 'composure_signals');

  session.visualMetrics = {
    eye_contact_ratio: computeVisualRatio(eyeContactFrames),
    dominance_posture_ratio: computeVisualRatio(dominanceFrames),
    composure_stillness_ratio: computeVisualRatio(composureFrames),
    trust_signal_clusters_detected: visualPositive.filter(f =>
      f.signal_type === 'trust_cluster'
    ).length
  };

  if (session.verbose) {
    console.log(`[EP] Synthesis complete: ${session.synthesisResult.top_3_recommendations?.length || 0} recommendations`);
  }
}

function computeVisualRatio(findings) {
  if (findings.length === 0) return 0;
  const positiveCount = findings.filter(f => f.polarity === 'positive').length;
  return Math.round((positiveCount / findings.length) * 100) / 100;
}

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
        const usage = response.usage;
        console.log(`[EP] API call: ${usage.input_tokens} in, ${usage.output_tokens} out`);
      }

      const text = response.content[0].text.trim();
      try { return JSON.parse(text); } catch {}
      const cb = text.match(/```(?:json)?\s*([\s\S]*?)```/);
      if (cb) { try { return JSON.parse(cb[1].trim()); } catch {} }
      const om = text.match(/\{[\s\S]*\}/);
      if (om) { try { return JSON.parse(om[0]); } catch {} }

      if (session.verbose) console.warn('[EP] Warning: Could not parse synthesis response.');
      return null;
    } catch (err) {
      if (err.status === 429 && attempt < 3) {
        await sleep(delays[attempt]);
        continue;
      }
      if (session.verbose) console.warn(`[EP] Synthesis API error: ${err.message}`);
      return null;
    }
  }
  return null;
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
