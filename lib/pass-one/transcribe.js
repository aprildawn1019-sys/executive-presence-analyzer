import { nodewhisper } from 'nodejs-whisper';
import fs from 'fs/promises';
import path from 'path';

/**
 * Run Whisper transcription only — produces raw word list.
 * Does NOT filter by speaker. Called in parallel with diarization.
 */
export async function transcribeAudio(session) {
  const model = session.model;

  try {
    await runWhisper(session.audioPath, model, session);
  } catch (err) {
    if (model !== 'base.en') {
      console.warn(`Transcription failed with ${model}, retrying with base.en...`);
      try {
        await runWhisper(session.audioPath, 'base.en', session);
      } catch (retryErr) {
        throw new Error(`Transcription failed: ${retryErr.message}`);
      }
    } else {
      throw new Error(`Transcription failed: ${err.message}`);
    }
  }

  // Find whisper output files
  const audioDir = path.dirname(session.audioPath);
  const audioBase = path.basename(session.audioPath);

  let rawSegments = [];

  const jsonCandidates = [
    path.join(audioDir, `${audioBase}.json`),
    path.join(audioDir, `${path.basename(audioBase, path.extname(audioBase))}.json`),
  ];
  const srtCandidates = [
    path.join(audioDir, `${audioBase}.srt`),
    path.join(audioDir, `${path.basename(audioBase, path.extname(audioBase))}.srt`),
  ];

  let jsonLoaded = false;
  for (const jsonPath of jsonCandidates) {
    try {
      const jsonContent = await fs.readFile(jsonPath, 'utf-8');
      const parsed = JSON.parse(jsonContent);
      if (parsed.transcription) {
        rawSegments = parsed.transcription;
      } else if (Array.isArray(parsed)) {
        rawSegments = parsed;
      }
      jsonLoaded = true;
      if (session.verbose) console.log(`[EP] Loaded whisper output: ${jsonPath}`);
      break;
    } catch { /* try next */ }
  }

  if (!jsonLoaded) {
    for (const srtPath of srtCandidates) {
      try {
        const srtContent = await fs.readFile(srtPath, 'utf-8');
        rawSegments = parseSRT(srtContent);
        if (session.verbose) console.log(`[EP] Loaded whisper output (SRT): ${srtPath}`);
        break;
      } catch { /* try next */ }
    }
  }

  if (rawSegments.length === 0) {
    try {
      const files = await fs.readdir(audioDir);
      throw new Error(`No whisper output found. Files in ${audioDir}: ${files.join(', ')}`);
    } catch (e) {
      if (e.message.includes('No whisper output')) throw e;
      throw new Error('No whisper output found. Ensure whisper model is downloaded: npx nodejs-whisper download');
    }
  }

  const allWords = extractWords(rawSegments);

  if (allWords.length === 0) {
    throw new Error('No words extracted from transcript.');
  }

  // Store raw words on session — mergeTranscript() will filter by speaker
  session.rawWords = allWords;

  // Clean up whisper output files
  const bases = [audioBase, path.basename(audioBase, path.extname(audioBase))];
  for (const base of bases) {
    for (const ext of ['.json', '.srt', '.txt', '.vtt', '.lrc', '.csv']) {
      try { await fs.unlink(path.join(audioDir, `${base}${ext}`)); } catch {}
    }
  }

  if (session.verbose) {
    console.log(`[EP] Whisper: ${allWords.length} words extracted`);
  }
}

/**
 * Merge raw transcription with diarization to produce final transcript.
 * Called after both transcribeAudio() and diarize() have completed.
 */
export async function mergeTranscript(session) {
  const outputPath = path.join(session.tmpDir, 'transcript.json');
  const allWords = session.rawWords;

  if (!allWords || allWords.length === 0) {
    throw new Error('No raw words available — transcription may have failed.');
  }

  // Filter words by target speaker using diarization segments
  const targetWords = [];
  for (const word of allWords) {
    const wordMid = (word.start + word.end) / 2;
    const seg = findDiarizationSegment(session.diarization, wordMid);
    if (seg && seg.speaker === session.targetSpeaker) {
      targetWords.push(word);
    }
  }

  if (targetWords.length === 0) {
    throw new Error('Target speaker has insufficient speech for analysis (0 words detected).');
  }

  const segments = buildSegments(targetWords, session.targetSpeaker);
  const targetActiveSeconds = segments.reduce((sum, seg) => sum + (seg.end - seg.start), 0);

  if (targetActiveSeconds < 60) {
    throw new Error(`Target speaker has insufficient speech for analysis (${targetActiveSeconds.toFixed(0)}s detected, need 60s minimum).`);
  }

  const silences = detectSilences(segments, targetWords);
  const speakerSummary = buildSpeakerSummary(session.diarization);
  const fullText = targetWords.map(w => w.word).join(' ');

  const transcript = {
    session_id: session.sessionId,
    target_speaker: session.targetSpeaker,
    total_duration_seconds: round3(session.audioDuration),
    target_speaker_active_seconds: round3(targetActiveSeconds),
    segments,
    silences,
    speaker_summary: speakerSummary,
    full_text: fullText
  };

  await fs.writeFile(outputPath, JSON.stringify(transcript, null, 2));
  session.transcript = transcript;

  // Free raw words from memory
  session.rawWords = null;

  if (session.verbose) {
    console.log(`[EP] Transcript merged: ${targetWords.length} words, ${segments.length} segments, ${silences.length} silences`);
    console.log(`[EP] Target speaker active: ${(targetActiveSeconds / 60).toFixed(1)} min`);
  }
}

// ── Whisper runner ──

async function runWhisper(audioPath, modelName, session) {
  const silentLogger = { debug: () => {}, error: console.error, log: () => {} };

  await nodewhisper(audioPath, {
    modelName,
    autoDownloadModelName: modelName,
    removeWavFileAfterTranscription: false,
    logger: session.verbose ? console : silentLogger,
    whisperOptions: {
      outputInJson: true,
      outputInJsonFull: true,
      outputInSrt: true,
      outputInText: false,
      wordTimestamps: true,
      splitOnWord: true,
      language: 'en',
      timestamps_length: 20,
    }
  });
}

// ── Parsing ──

function extractWords(segments) {
  const words = [];

  for (const seg of segments) {
    if (seg.tokens && Array.isArray(seg.tokens)) {
      for (const token of seg.tokens) {
        const text = (token.text || '').trim();
        if (!text || text.startsWith('[')) continue;

        const start = token.offsets
          ? token.offsets.from / 1000
          : parseTimestamp(token.t0 || seg.timestamps?.from || '0');
        const end = token.offsets
          ? token.offsets.to / 1000
          : parseTimestamp(token.t1 || seg.timestamps?.to || '0');

        words.push({
          word: text,
          start: round3(start),
          end: round3(end),
          confidence: token.p ?? 0.9
        });
      }
    } else if (seg.text || seg.speech) {
      const text = (seg.text || seg.speech || '').trim();
      if (!text) continue;

      const start = seg.offsets ? seg.offsets.from / 1000
        : parseTimestamp(seg.timestamps?.from || seg.start || '0');
      const end = seg.offsets ? seg.offsets.to / 1000
        : parseTimestamp(seg.timestamps?.to || seg.end || '0');

      const wordList = text.split(/\s+/).filter(Boolean);
      const segDur = end - start;
      const wordDur = wordList.length > 0 ? segDur / wordList.length : 0;

      for (let i = 0; i < wordList.length; i++) {
        words.push({
          word: wordList[i],
          start: round3(start + i * wordDur),
          end: round3(start + (i + 1) * wordDur),
          confidence: 0.85
        });
      }
    }
  }

  return words;
}

function parseSRT(content) {
  const segments = [];
  const blocks = content.trim().split(/\n\n+/);

  for (const block of blocks) {
    const lines = block.split('\n');
    if (lines.length < 3) continue;

    const timeLine = lines[1];
    const match = timeLine.match(/(\d{2}:\d{2}:\d{2}[.,]\d{3})\s*-->\s*(\d{2}:\d{2}:\d{2}[.,]\d{3})/);
    if (!match) continue;

    const start = parseTimestamp(match[1].replace(',', '.'));
    const end = parseTimestamp(match[2].replace(',', '.'));
    const text = lines.slice(2).join(' ').trim();

    if (text) segments.push({ text, start, end });
  }

  return segments;
}

function parseTimestamp(ts) {
  if (typeof ts === 'number') return ts;
  if (!ts) return 0;
  const str = ts.toString().trim();
  const parts = str.split(':');
  if (parts.length === 3) return parseFloat(parts[0]) * 3600 + parseFloat(parts[1]) * 60 + parseFloat(parts[2]);
  if (parts.length === 2) return parseFloat(parts[0]) * 60 + parseFloat(parts[1]);
  return parseFloat(str) || 0;
}

function round3(n) { return Math.round(n * 1000) / 1000; }

// ── Speaker filtering ──

function findDiarizationSegment(diarization, timestamp) {
  for (const seg of diarization) {
    if (timestamp >= seg.start && timestamp <= seg.end) return seg;
  }
  let nearest = null, nearestDist = Infinity;
  for (const seg of diarization) {
    const dist = Math.min(Math.abs(timestamp - seg.start), Math.abs(timestamp - seg.end));
    if (dist < nearestDist && dist < 0.5) { nearestDist = dist; nearest = seg; }
  }
  return nearest;
}

function buildSegments(words, targetSpeaker) {
  const segments = [];
  let current = null;
  for (const word of words) {
    if (!current) {
      current = { speaker: targetSpeaker, start: word.start, end: word.end, words: [word] };
    } else if (word.start - current.end > 2.0) {
      segments.push(current);
      current = { speaker: targetSpeaker, start: word.start, end: word.end, words: [word] };
    } else {
      current.end = word.end;
      current.words.push(word);
    }
  }
  if (current) segments.push(current);
  return segments;
}

function detectSilences(segments, words) {
  const silences = [];
  for (let i = 0; i < words.length - 1; i++) {
    const gap = words[i + 1].start - words[i].end;
    if (gap > 0.3) {
      const prevWord = words[i].word.toLowerCase();
      const isSentenceBoundary = /[.?!]$/.test(prevWord) ||
        ['so', 'and', 'but', 'because'].includes(prevWord.replace(/[.,!?]$/, ''));
      let type = 'breath';
      if (gap > 1.5) type = isSentenceBoundary ? 'strategic' : 'unstrategic';
      let context = 'within_turn';
      const gapMid = (words[i].end + words[i + 1].start) / 2;
      let inSegment = false;
      for (const seg of segments) {
        if (gapMid >= seg.start && gapMid <= seg.end) { inSegment = true; break; }
      }
      if (!inSegment) context = 'between_target_turns';
      silences.push({ start: round3(words[i].end), end: round3(words[i + 1].start), duration: round3(gap), context, type });
    }
  }
  return silences;
}

function buildSpeakerSummary(diarization) {
  const summary = {};
  for (const seg of diarization) {
    if (!summary[seg.speaker]) summary[seg.speaker] = { turn_count: 0, total_seconds: 0 };
    summary[seg.speaker].turn_count++;
    summary[seg.speaker].total_seconds = round3(summary[seg.speaker].total_seconds + (seg.end - seg.start));
  }
  return summary;
}
