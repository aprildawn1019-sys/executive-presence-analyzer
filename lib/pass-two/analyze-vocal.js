import Anthropic from '@anthropic-ai/sdk';
import fs from 'fs/promises';
import path from 'path';
import { PROJECT_ROOT } from '../python.js';

const MODEL = 'claude-sonnet-4-20250514';
const MAX_TOKENS = 4096;

export async function analyzeVocal(session) {
  const client = new Anthropic();
  const systemPrompt = await loadSystemPrompt(session);
  const analysis = session.analysis;

  if (!analysis || !analysis.full_text) {
    if (session.verbose) console.log('[EP] No transcript text — skipping vocal analysis.');
    session.vocalFindings = { deficit: [], positive: [] };
    return;
  }

  // Load prompts
  const deficitTemplate = await fs.readFile(
    path.join(PROJECT_ROOT, 'prompts', 'vocal-deficit.txt'), 'utf-8'
  );
  const positiveTemplate = await fs.readFile(
    path.join(PROJECT_ROOT, 'prompts', 'vocal-positive.txt'), 'utf-8'
  );

  // Build filler and hedge lists with timestamps
  const fillerList = (session.fillerCuts || [])
    .map(f => `"${f.token}" at ${f.start.toFixed(1)}s`)
    .join(', ');

  const hedgeList = (session.triggerMap || [])
    .filter(t => t.type === 'hedge')
    .map(t => `"${t.token}" at ${t.timestamp.toFixed(1)}s`)
    .join(', ');

  // Pass 3: Vocal deficit analysis
  const deficitPrompt = deficitTemplate
    .replace('{{BASELINE_WPM}}', String(session.baselineWPM?.toFixed(1) || '150'))
    .replace('{{FILLER_LIST}}', fillerList || 'None detected')
    .replace('{{HEDGE_LIST}}', hedgeList || 'None detected');

  const deficitFindings = await callAPI(client, systemPrompt, [
    { type: 'text', text: `TRANSCRIPT:\n${analysis.full_text}` },
    { type: 'text', text: deficitPrompt }
  ], session);

  // Pass 4: Vocal positive analysis
  const positiveFindings = await callAPI(client, systemPrompt, [
    { type: 'text', text: `TRANSCRIPT:\n${analysis.full_text}` },
    { type: 'text', text: positiveTemplate }
  ], session);

  // Assign observation IDs
  for (const f of deficitFindings) {
    session.observationCounter++;
    f.observation_id = `def_${String(session.observationCounter).padStart(3, '0')}`;
    f.media_type = 'audio';
    f.polarity = 'deficit';
    f.double_bind_note = null;
  }
  for (const f of positiveFindings) {
    session.observationCounter++;
    f.observation_id = `pos_${String(session.observationCounter).padStart(3, '0')}`;
    f.media_type = 'audio';
    f.polarity = 'positive';
  }

  // Validate: reject findings without timestamps
  const validDeficit = deficitFindings.filter(f => {
    if (!f.timestamp_start && !f.timestamp) {
      if (session.verbose) console.warn(`[EP] Rejected finding without timestamp: ${f.observation_id}`);
      return false;
    }
    if (!f.timestamp_start) f.timestamp_start = f.timestamp;
    if (!f.timestamp_end) f.timestamp_end = (f.timestamp_start || 0) + 10;
    return true;
  });

  const validPositive = positiveFindings.filter(f => {
    if (!f.timestamp_start && !f.timestamp) return false;
    if (!f.timestamp_start) f.timestamp_start = f.timestamp;
    if (!f.timestamp_end) f.timestamp_end = (f.timestamp_start || 0) + 10;
    return true;
  });

  session.vocalFindings = {
    deficit: validDeficit,
    positive: validPositive
  };

  if (session.verbose) {
    console.log(`[EP] Vocal analysis: ${validDeficit.length} deficit, ${validPositive.length} positive findings`);
  }
}

async function callAPI(client, systemPrompt, content, session) {
  const delays = [2000, 4000, 8000, 16000];

  for (let attempt = 0; attempt <= 3; attempt++) {
    try {
      const response = await client.messages.create({
        model: MODEL,
        max_tokens: MAX_TOKENS,
        system: systemPrompt,
        messages: [{ role: 'user', content }]
      });

      if (session.verbose) {
        const usage = response.usage;
        console.log(`[EP] API call: ${usage.input_tokens} in, ${usage.output_tokens} out`);
      }

      return parseJsonResponse(response.content[0].text, session);
    } catch (err) {
      if (err.status === 429 && attempt < 3) {
        await sleep(delays[attempt]);
        continue;
      }
      if (err.message?.includes('timeout')) {
        if (session.verbose) console.warn('[EP] API timeout — skipping this pass.');
        return [];
      }
      throw err;
    }
  }
  return [];
}

function parseJsonResponse(text, session) {
  const trimmed = text.trim();
  try { const p = JSON.parse(trimmed); return Array.isArray(p) ? p : [p]; } catch {}
  const cb = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (cb) { try { const p = JSON.parse(cb[1].trim()); return Array.isArray(p) ? p : [p]; } catch {} }
  const am = trimmed.match(/\[[\s\S]*\]/);
  if (am) { try { return JSON.parse(am[0]); } catch {} }
  if (session.verbose) console.warn('[EP] Warning: Could not parse vocal API response as JSON.');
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
