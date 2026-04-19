import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// ── Category mapping ──

const LANG_DIMS = new Set(['hedging_language', 'filler_words', 'conviction_language', 'clarity_structure', 'declarative_cluster', 'conviction_spike']);
const VOCAL_DIMS = new Set(['vocal_pace', 'vocal_variety', 'vocal_authority', 'strategic_pause_claim', 'filler_free_transition', 'strong_qa', 'strong_recovery']);
const PHYS_DIMS = new Set(['dominance_signals', 'composure_signals', 'trust_signals']);

function categoryOf(dim) {
  if (LANG_DIMS.has(dim)) return 'language';
  if (VOCAL_DIMS.has(dim)) return 'vocal';
  if (PHYS_DIMS.has(dim)) return 'physical';
  return 'language'; // default
}

const TIER1 = new Set(['hedging_language', 'filler_words', 'conviction_language', 'declarative_cluster', 'conviction_spike']);

function tierTag(dim) {
  const t = TIER1.has(dim) ? 'detected' : 'observed';
  const c = TIER1.has(dim) ? 'var(--accent)' : 'var(--neutral)';
  return `<span class="tier" style="color:${c}">${t}</span>`;
}

// ── Main ──

export async function generateReport(session) {
  let html = await fs.readFile(path.join(__dirname, 'templates', 'report.html'), 'utf-8');

  const findings = session.findings;
  const metrics = session.metrics;
  const assetsDir = path.join(session.outputDir, 'assets', session.sessionId);
  const ra = `assets/${session.sessionId}`; // relative assets

  // Copy frames
  try {
    const fd = path.join(session.tmpDir, 'frames');
    const dest = path.join(assetsDir, 'frames');
    await fs.mkdir(dest, { recursive: true });
    for (const f of await fs.readdir(fd)) await fs.copyFile(path.join(fd, f), path.join(dest, f));
  } catch {}

  html = html.replace('{{THIRD_PARTY_BANNER}}', session.thirdParty
    ? '<div class="tp-banner">This report was generated for personal learning purposes. It is not suitable for use as an evaluation instrument.</div>'
    : '');
  html = html.replace('{{SESSION_ID}}', session.sessionId);
  html = html.replace('{{HEADER_META}}', headerMeta(session));
  html = html.replace('{{PATTERN_SUMMARY}}', esc(findings.pattern_summary || patternSummary(findings, metrics)));
  html = html.replace('{{BASELINE_DELTA}}', baselineDelta(session.baseline, metrics));

  html = html.replace('{{TAB_NUMBERS}}', tabNumbers(metrics, session.baseline, findings));
  html = html.replace('{{TAB_CHANGE}}', tabChange(findings, session, ra));
  html = html.replace('{{TAB_KEEP}}', tabKeep(findings, ra));

  html = html.replace('{{SELECTION_MAP}}', selectionMap(session));
  html = html.replace('{{CONTEXT_NOTE}}', session.context ? `<p style="font-size:.85rem;margin-top:1rem">Context: <em>${esc(session.context)}</em></p>` : '');

  await fs.writeFile(path.join(session.outputDir, `cpa-report-${session.sessionId}.html`), html);
}

// ── Header ──

function headerMeta(s) {
  return [
    `<span>Video: ${esc(path.basename(s.videoPath))}</span>`,
    `<span>Duration: ${fmtTime(s.videoDuration)}</span>`,
    `<span>Speaker active: ${fmtTime(s.transcript?.target_speaker_active_seconds || 0)}</span>`,
    `<span>Date: ${new Date().toISOString().split('T')[0]}</span>`,
    `<span>Context: ${esc(s.context || 'Not specified')}</span>`
  ].join('\n    ');
}

function patternSummary(f, m) {
  // Build a narrative fallback when the API synthesis isn't available
  const positive = f.positive_findings || [];
  const deficit = f.deficit_findings || [];
  const filler = m?.cat1_disfluency?.filler_rate_per_min;
  const hedge = m?.cat2_authority?.hedge_rate_per_min;

  const parts = [];

  // Lead with strongest moment
  if (positive.length > 0) {
    const best = positive[0];
    const ts = fmtTs(best.timestamp_start);
    const type = (best.signal_type || '').replace(/_/g, ' ');
    parts.push(`Your strongest moment was at ${ts} — a ${type} with zero fillers and direct ownership language.`);
  }

  // Name the contrast
  if (deficit.length > 0 && positive.length > 0) {
    const worst = deficit[0];
    const ts = fmtTs(worst.timestamp_start);
    const dim = (worst.dimension || '').replace(/_/g, ' ');
    if (filler != null && filler > 1.5) {
      parts.push(`That pattern shifted at ${ts}, where ${dim} appeared and your filler rate hit ${filler}/min.`);
    } else if (hedge != null && hedge > 1.5) {
      parts.push(`That pattern shifted at ${ts}, where ${dim} appeared and hedge phrases reached ${hedge}/min.`);
    } else {
      parts.push(`That pattern shifted at ${ts}, where ${dim} became the dominant signal.`);
    }
  }

  // Single priority
  if (deficit.length > 0) {
    const top = deficit[0];
    const dim = (top.dimension || '').replace(/_/g, ' ');
    parts.push(`The main work is ${dim} — replacing those patterns with direct, declarative claims.`);
  }

  return parts.join(' ') || 'Analysis complete. See findings below.';
}

function baselineDelta(bl, m) {
  if (!bl?.metrics || !m) return '';
  const deltas = [];
  const fd = (bl.metrics.filler_rate_per_min || 0) - (m.cat1_disfluency?.filler_rate_per_min || 0);
  if (Math.abs(fd) > 0.3) deltas.push(fd > 0 ? `fillers down ${fd.toFixed(1)}/min` : `fillers up ${(-fd).toFixed(1)}/min`);
  const hd = (bl.metrics.hedge_rate_per_min || 0) - (m.cat2_authority?.hedge_rate_per_min || 0);
  if (Math.abs(hd) > 0.3) deltas.push(hd > 0 ? `hedges down ${hd.toFixed(1)}/min` : `hedges up ${(-hd).toFixed(1)}/min`);
  if (!deltas.length) return '';
  const col = deltas.some(d => d.includes('down')) ? '#059669' : '#dc2626';
  return `<p style="color:${col};font-size:.9rem;margin-top:.6rem;font-weight:500">Since baseline (${esc(bl.date || '')}): ${deltas.join(', ')}</p>`;
}

// ── Tab 1: Your Numbers ──

function tabNumbers(m, bl, findings) {
  if (!m) return '<p>No metrics available.</p>';
  const c1 = m.cat1_disfluency || {}, c2 = m.cat2_authority || {}, c3 = m.cat3_structural || {};
  const pos = m.positive_signals || {}, vis = findings?.visual_patterns || {};
  const b = bl?.metrics || {};

  let h = '';

  // Legend
  h += `<p style="font-size:.7rem;color:var(--text-secondary);margin-bottom:.5rem"><span class="br">research</span> = published numeric threshold &nbsp; <span class="bp">proxy</span> = coaching framework interpretation</p>`;

  // Language Patterns
  h += `<h3 class="cat-header">Language Patterns</h3><p class="cat-practice">Practice at your desk: read, speak, record, adjust</p>`;
  h += '<div class="metric-grid">';
  h += mc('Filler Rate', `${c1.filler_rate_per_min||0}/min`, 'Target: <1/min', 'lower', '¹²', 'p', b.filler_rate_per_min, c1.filler_rate_per_min, true);
  h += mc('Hedge Rate', `${c2.hedge_rate_per_min||0}/min`, 'Target: <1/min', 'lower', '¹', 'p', b.hedge_rate_per_min, c2.hedge_rate_per_min, true);
  h += mc('Passive Voice', `${((c2.passive_voice_ratio||0)*100).toFixed(0)}%`, 'Target: <15%', 'lower', '¹', 'p');
  h += mc('Uptalk', `${((c2.uptalk_ratio||0)*100).toFixed(0)}%`, '', 'lower', '¹', 'p');
  h += mc('Conviction Ratio', `${((c2.conviction_language_ratio||0)*100).toFixed(0)}%`, 'Ownership vs. distancing', 'higher', '¹', 'p', b.conviction_language_ratio, c2.conviction_language_ratio, false);
  h += mc('Ownership Claims', `${pos.declarative_ownership_rate||0}/min`, '', 'higher', '¹', 'p');
  h += '</div>';

  // Vocal Delivery
  h += `<h3 class="cat-header">Vocal Delivery</h3><p class="cat-practice">Practice with headphones: listen to cleaned audio, record short passages, target pace control</p>`;
  h += '<div class="metric-grid">';
  h += mc('Baseline Pace', `${c1.baseline_wpm||'—'} WPM`, '140–160 optimal', 'range', '²³', 'r', b.baseline_wpm, c1.baseline_wpm, false);
  h += mc('Peak Pace', c1.peak_wpm != null ? `${c1.peak_wpm} WPM` : '—', '', 'lower', '²', 'p');
  h += mc('Pace Variance', c1.pace_variance?.toFixed(1) || '—', '', 'lower', '²', 'p');
  h += mc('Strategic Pauses', c3.strategic_pause_count||0, '', 'higher', '²', 'p');
  h += mc('Unstrategic Pauses', c1.unstrategic_pause_count||0, 'Mid-sentence gaps', 'lower', '²', 'p');
  h += mc('Longest Filler-Free', `${(pos.longest_filler_free_stretch_seconds||0).toFixed(0)}s`, '', 'higher', '¹²', 'p');
  h += '</div>';

  // Physical Presence
  h += `<h3 class="cat-header">Physical Presence</h3>`;
  const hasVis = vis.eye_contact_ratio != null;
  if (hasVis) {
    h += `<p class="cat-practice">Practice on camera: record and watch back with sound off</p>`;
    h += '<div class="metric-grid">';
    h += mc('Eye Contact', `${((vis.eye_contact_ratio||0)*100).toFixed(0)}%`, '', 'higher', '¹²', 'p');
    h += mc('Dominance Posture', `${((vis.dominance_posture_ratio||0)*100).toFixed(0)}%`, '', 'higher', '²', 'p');
    h += mc('Composure', `${((vis.composure_stillness_ratio||0)*100).toFixed(0)}%`, '', 'higher', '²', 'p');
    h += mc('Trust Clusters', vis.trust_signal_clusters_detected||0, '', 'higher', '²', 'p');
    h += '</div>';
  } else {
    h += `<p style="font-size:.85rem;color:var(--text-secondary);font-style:italic;padding:.6rem 0">Not analyzed. Video input required.</p>`;
  }
  h += `<p style="font-size:.78rem;color:var(--text-secondary);margin-top:.5rem">Appearance signals — Hewlett's third pillar covering grooming and professional polish — require human observation and are outside the scope of automated analysis.</p>`;

  // Footnotes
  h += `<div class="fn"><sup>1</sup> Hewlett (2023) &nbsp; <sup>2</sup> Burgoon et al. (2021) &nbsp; <sup>3</sup> NCVS (2022)</div>`;

  // Benchmark note
  h += `<div class="bn"><strong>About these benchmarks:</strong> Speaking pace (WPM) is the only fully research-derived numeric threshold. All other target ranges are informed interpretations of coaching frameworks — treat them as directional guidance, not hard cutoffs.</div>`;

  return h;
}

function mc(label, value, sub, dir, sources, badge, blVal, curVal, inverted) {
  const dirHtml = dir === 'lower' ? '<span class="mc-dir">↓ lower is better</span>'
    : dir === 'higher' ? '<span class="mc-dir">↑ higher is better</span>'
    : dir === 'range' ? '<span class="mc-dir">target range</span>' : '';
  const badgeHtml = badge === 'r' ? '<span class="br">research</span>' : badge === 'p' ? '<span class="bp">proxy</span>' : '';
  let delta = '';
  if (blVal != null && curVal != null) {
    const diff = curVal - blVal;
    if (Math.abs(diff) > 0.1) {
      const good = inverted ? diff < 0 : diff > 0;
      const col = good ? '#059669' : '#dc2626';
      const arr = good ? '↓' : '↑';
      delta = `<div class="mc-delta" style="color:${col}">${arr} ${Math.abs(diff).toFixed(1)} vs. baseline</div>`;
    }
  }
  return `<div class="mc">
    <div class="mc-label">${esc(label)}<sup>${sources||''}</sup> ${badgeHtml}</div>
    <div class="mc-value">${esc(String(value))} ${dirHtml}</div>
    ${sub ? `<div class="mc-sub">${esc(sub)}</div>` : ''}
    ${delta}
  </div>`;
}

// ── Tab 2: What to Change ──

function tabChange(findings, session, ra) {
  const deficit = findings.deficit_findings || [];
  const recs = findings.top_3_recommendations || [];
  const corrections = findings.corrections || [];

  if (!deficit.length && !recs.length) return '<p>No patterns identified for development.</p>';

  let h = '';

  // Group deficit findings by category
  const lang = deficit.filter(f => categoryOf(f.dimension) === 'language');
  const vocal = deficit.filter(f => categoryOf(f.dimension) === 'vocal');
  const phys = deficit.filter(f => categoryOf(f.dimension) === 'physical');

  // Priority recommendations at top
  if (recs.length) {
    h += '<h2>Top Priorities</h2>';
    h += recs.map(r => `<div class="fc pri">
      <div class="fh"><span class="rk">#${r.rank}</span></div>
      <div class="ft"><strong>Pattern:</strong> ${esc(r.pattern_to_change || r.what_to_stop || '')}</div>
      <div class="frec"><strong>Instead:</strong> ${esc(r.what_to_do_instead || r.what_to_start || '')}<br><strong>Practice:</strong> ${esc(r.how_to_practice || '')}<br><span class="fr">${esc(r.research_basis || '')}</span></div>
    </div>`).join('\n');
  }

  // Corrections
  if (corrections.length) {
    h += '<h2>Before &amp; After</h2>';
    h += corrections.map(c => {
      const red = c.word_count_original > 0 ? Math.round((1 - c.word_count_corrected / c.word_count_original) * 100) : 0;
      const rem = [...(c.hedges_removed||[]), ...(c.fillers_removed||[])].join(', ');
      return `<div class="cor"><div class="cor-o"><span class="cor-l">Original:</span><blockquote>${esc(c.original_text||'')}</blockquote></div><div class="cor-f"><span class="cor-l">Corrected:</span><blockquote>${esc(c.corrected_text||'')}</blockquote></div><div class="cor-m">${c.word_count_original||0} → ${c.word_count_corrected||0} words (${red}% shorter)${rem ? `<br>Removed: ${esc(rem)}` : ''}</div></div>`;
    }).join('\n');
  }

  // Cleaned audio
  const fillerCount = session.fillerCuts?.length || 0;
  if (fillerCount > 0) {
    const cp = `${ra}/${session.sessionId}-cleaned.wav`;
    h += `<h2>Cleaned Audio</h2><p style="font-size:.88rem;color:var(--text-secondary)">Your voice with ${fillerCount} filler words removed.</p><audio controls src="${cp}"></audio><p class="lnote">Whisper timestamp precision ~50–100ms — very short fillers may not cut cleanly.</p>`;
  }

  // TTS
  if (session.tts) {
    const tp = `${ra}/${session.sessionId}-tts-reference.wav`;
    h += `<h2>Reference Recording</h2><p style="font-size:.88rem;color:var(--text-secondary)"><strong>Synthesized reference voice — not your voice.</strong></p><audio controls src="${tp}"></audio>`;
  }

  // All findings by category
  if (lang.length) {
    h += '<h2>Language Patterns</h2>';
    h += lang.map(f => deficitCard(f, ra)).join('\n');
  }
  if (vocal.length) {
    h += '<h2>Vocal Delivery</h2>';
    h += vocal.map(f => deficitCard(f, ra)).join('\n');
  }
  if (phys.length) {
    h += '<h2>Physical Presence</h2>';
    h += phys.map(f => deficitCard(f, ra)).join('\n');
  }

  return h;
}

function deficitCard(f, ra) {
  const media = mediaEl(f, ra);
  const dbn = f.double_bind_note ? `<div class="dbn"><details><summary>Reception context</summary><p>${esc(f.double_bind_note)}</p></details></div>` : '';
  return `<div class="fc">
    <div class="fh"><span class="ts">${fmtTs(f.timestamp_start)}</span><span class="dim">${esc(f.dimension||'')}</span>${tierTag(f.dimension||'')}</div>
    <div class="ft">${esc(f.pattern||f.evidence||'')}</div>
    ${f.research_context ? `<div class="fr">${esc(f.research_context)}</div>` : ''}
    ${media}
    ${f.recommendation ? `<div class="frec">${esc(f.recommendation)}</div>` : ''}
    ${dbn}
  </div>`;
}

// ── Tab 3: What to Keep ──

function tabKeep(findings, ra) {
  const positive = findings.positive_findings || [];
  if (!positive.length) return '<p class="hn">No qualifying patterns identified for replication. The threshold was not lowered to manufacture positives.</p>';

  const lang = positive.filter(f => categoryOf(f.signal_type) === 'language');
  const vocal = positive.filter(f => categoryOf(f.signal_type) === 'vocal');
  const phys = positive.filter(f => categoryOf(f.signal_type) === 'physical');

  let h = '';

  if (positive.length < 3) {
    h += '<p class="hn">Fewer than 3 qualifying moments found. The threshold was not lowered to manufacture positives.</p>';
  }

  if (lang.length) {
    h += '<h2>Language Patterns</h2>';
    h += lang.map(f => positiveCard(f, ra)).join('\n');
  }
  if (vocal.length) {
    h += '<h2>Vocal Delivery</h2>';
    h += vocal.map(f => positiveCard(f, ra)).join('\n');
  }
  if (phys.length) {
    h += '<h2>Physical Presence</h2>';
    h += phys.map(f => positiveCard(f, ra)).join('\n');
  }

  return h;
}

function positiveCard(f, ra) {
  const media = mediaEl(f, ra);
  return `<div class="fc pos">
    <div class="fh"><span class="ts">${fmtTs(f.timestamp_start)}</span><span class="dim-p">${esc(f.signal_type||'')}</span>${tierTag(f.signal_type||'')}</div>
    <div class="ft">${esc(f.pattern||f.annotation||'')}</div>
    ${media}
    ${f.replication_note ? `<div class="frep"><strong>To replicate:</strong> ${esc(f.replication_note)}</div>` : ''}
  </div>`;
}

// ── Selection Map ──

function selectionMap(s) {
  if (!s.videoDuration || s.videoDuration <= 1200) return '';
  const t = s.videoDuration;
  const p = v => (v / t * 100).toFixed(2);
  let rects = '';
  for (const w of s.selectedWindows?.deficit || []) rects += `<rect x="${p(w.start)}%" y="20" width="${p(w.end-w.start)}%" height="20" fill="#2563eb" opacity=".6" rx="2"/>`;
  for (const w of s.selectedWindows?.positive || []) rects += `<rect x="${p(w.start)}%" y="20" width="${p(w.end-w.start)}%" height="20" fill="#0d9488" opacity=".6" rx="2"/>`;
  return `<div class="section"><h2>Analysis Coverage</h2><div class="sel-map"><svg viewBox="0 0 100 60"><rect x="0" y="20" width="100" height="20" fill="#e5e7eb" rx="2"/>${rects}<text x="0" y="55" font-size="3" fill="#6b7280">0:00</text><text x="100" y="55" font-size="3" fill="#6b7280" text-anchor="end">${fmtTime(t)}</text></svg></div></div>`;
}

// ── Shared ──

function mediaEl(obs, ra) {
  const id = obs.observation_id, pol = obs.polarity, mt = obs.media_type;
  if (mt === 'video') return `<video controls src="${ra}/${id}_${pol}.mp4"></video>`;
  if (mt === 'audio') return `<audio controls src="${ra}/${id}_${pol}.wav"></audio>`;
  if (obs.timestamp_start) {
    const ms = Math.round((obs.timestamp_start||0)*1000);
    const fn = `${String(ms).padStart(6,'0')}_baseline.jpg`;
    return `<img src="${ra}/frames/${fn}" alt="Frame at ${fmtTs(obs.timestamp_start)}" onerror="this.outerHTML='<div class=mna>View original video at ${fmtTs(obs.timestamp_start)}</div>'"/>`;
  }
  return '';
}

function fmtTime(s) {
  if (!s||isNaN(s)) return '0:00';
  const h=Math.floor(s/3600), m=Math.floor((s%3600)/60), sec=Math.floor(s%60);
  return h>0 ? `${h}:${String(m).padStart(2,'0')}:${String(sec).padStart(2,'0')}` : `${m}:${String(sec).padStart(2,'0')}`;
}

function fmtTs(t) {
  if (!t) return '—';
  return `${Math.floor(t/60)}:${String(Math.floor(t%60)).padStart(2,'0')}`;
}

function esc(s) {
  if (!s) return '';
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
