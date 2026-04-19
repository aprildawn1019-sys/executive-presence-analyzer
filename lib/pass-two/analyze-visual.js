import Anthropic from '@anthropic-ai/sdk';
import fs from 'fs/promises';
import path from 'path';
import { PROJECT_ROOT } from '../python.js';

const MODEL = 'claude-sonnet-4-20250514';
const MAX_TOKENS = 4096;
const BATCH_SIZE = 10;

export async function analyzeVisual(session) {
  const client = new Anthropic();
  const systemPrompt = await loadSystemPrompt(session);
  const framesDir = path.join(session.tmpDir, 'frames');

  let frameFiles;
  try {
    frameFiles = await fs.readdir(framesDir);
    frameFiles = frameFiles.filter(f => f.endsWith('.jpg')).sort();
  } catch {
    frameFiles = [];
  }

  if (frameFiles.length === 0) {
    if (session.verbose) console.log('[EP] No frames available — skipping visual analysis.');
    session.visualFindings = { deficit: [], positive: [] };
    return;
  }

  // Partition frames by type
  const deficitTypes = ['baseline', 'filler', 'hedge', 'qa-transition', 'recovery'];
  const positiveTypes = ['baseline-positive', 'declarative-cluster', 'strategic-pause-claim'];

  const deficitFrames = frameFiles.filter(f => {
    const type = f.replace(/^\d+_/, '').replace('.jpg', '');
    return deficitTypes.includes(type);
  });
  const positiveFrames = frameFiles.filter(f => {
    const type = f.replace(/^\d+_/, '').replace('.jpg', '');
    return positiveTypes.includes(type);
  });

  // Load prompt templates
  const deficitPrompt = await fs.readFile(
    path.join(PROJECT_ROOT, 'prompts', 'visual-deficit.txt'), 'utf-8'
  );
  const positivePrompt = await fs.readFile(
    path.join(PROJECT_ROOT, 'prompts', 'visual-positive.txt'), 'utf-8'
  );

  // Pass 1: Visual deficit analysis
  const deficitFindings = [];
  for (let i = 0; i < deficitFrames.length; i += BATCH_SIZE) {
    const batch = deficitFrames.slice(i, i + BATCH_SIZE);
    const prompt = deficitPrompt.replace('{{FRAME_COUNT}}', String(batch.length));
    const findings = await analyzeBatch(client, systemPrompt, batch, prompt, framesDir, session);
    deficitFindings.push(...findings);
  }

  // Pass 2: Visual positive analysis
  const positiveFindings = [];
  for (let i = 0; i < positiveFrames.length; i += BATCH_SIZE) {
    const batch = positiveFrames.slice(i, i + BATCH_SIZE);
    const prompt = positivePrompt.replace('{{FRAME_COUNT}}', String(batch.length));
    const findings = await analyzeBatch(client, systemPrompt, batch, prompt, framesDir, session);
    positiveFindings.push(...findings);
  }

  // Filter out low-confidence frames (screen/slide dominated, speaker not visible)
  const lowConfDeficit = deficitFindings.filter(f => f.low_confidence);
  const lowConfPositive = positiveFindings.filter(f => f.low_confidence);
  const scorableDeficit = deficitFindings.filter(f => !f.low_confidence);
  const scorablePositive = positiveFindings.filter(f => !f.low_confidence);

  // Assign observation IDs to scorable findings only
  for (const f of scorableDeficit) {
    session.observationCounter++;
    f.observation_id = `def_${String(session.observationCounter).padStart(3, '0')}`;
    f.media_type = 'video';
    f.polarity = 'deficit';
    f.timestamp_start = f.timestamp;
    f.timestamp_end = (f.timestamp || 0) + 10;
  }
  for (const f of scorablePositive) {
    session.observationCounter++;
    f.observation_id = `pos_${String(session.observationCounter).padStart(3, '0')}`;
    f.media_type = 'video';
    f.polarity = 'positive';
    f.timestamp_start = f.timestamp;
    f.timestamp_end = (f.timestamp || 0) + 10;
  }

  session.visualFindings = {
    deficit: scorableDeficit,
    positive: scorablePositive
  };

  if (session.verbose) {
    const dropped = lowConfDeficit.length + lowConfPositive.length;
    console.log(`[EP] Visual analysis: ${scorableDeficit.length} deficit, ${scorablePositive.length} positive findings`);
    if (dropped > 0) {
      console.log(`[EP] Dropped ${dropped} low-confidence frame(s) (speaker not visible — screen/slide dominated)`);
    }
  }
}

async function analyzeBatch(client, systemPrompt, frameFiles, promptText, framesDir, session) {
  // Build content blocks: images + text prompt
  const content = [];

  for (const file of frameFiles) {
    const filePath = path.join(framesDir, file);
    const imageData = await fs.readFile(filePath);
    const base64 = imageData.toString('base64');

    content.push({
      type: 'image',
      source: {
        type: 'base64',
        media_type: 'image/jpeg',
        data: base64
      }
    });
    content.push({
      type: 'text',
      text: `Filename: ${file}`
    });
  }

  content.push({ type: 'text', text: promptText });

  const response = await callWithRetry(client, systemPrompt, content, session);
  return parseJsonResponse(response, session);
}

async function callWithRetry(client, systemPrompt, content, session, retries = 3) {
  const delays = [2000, 4000, 8000, 16000];

  for (let attempt = 0; attempt <= retries; attempt++) {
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

      return response.content[0].text;
    } catch (err) {
      if (err.status === 429 && attempt < retries) {
        const delay = delays[attempt] || 16000;
        if (session.verbose) console.log(`[EP] Rate limited, retrying in ${delay / 1000}s...`);
        await sleep(delay);
        continue;
      }
      if (err.message?.includes('timeout') || err.code === 'ETIMEDOUT') {
        if (session.verbose) console.warn('[EP] API timeout — skipping this batch.');
        return '[]';
      }
      throw err;
    }
  }
  return '[]';
}

function parseJsonResponse(text, session) {
  // Try to extract JSON array from response
  const trimmed = text.trim();

  // Try direct parse
  try {
    const parsed = JSON.parse(trimmed);
    return Array.isArray(parsed) ? parsed : [parsed];
  } catch { /* continue */ }

  // Try extracting from markdown code block
  const codeBlock = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (codeBlock) {
    try {
      const parsed = JSON.parse(codeBlock[1].trim());
      return Array.isArray(parsed) ? parsed : [parsed];
    } catch { /* continue */ }
  }

  // Try finding array brackets
  const arrayMatch = trimmed.match(/\[[\s\S]*\]/);
  if (arrayMatch) {
    try {
      return JSON.parse(arrayMatch[0]);
    } catch { /* continue */ }
  }

  if (session.verbose) {
    console.warn('[EP] Warning: Could not parse API response as JSON.');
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
