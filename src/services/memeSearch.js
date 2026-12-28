export const CONCEPT_GRAPH = Object.freeze({
  sweating: ['nervous', 'anxious', 'panic', 'stress', 'hard choice', 'dilemma', 'tense', 'button', 'buttons'],
  disappointed: ['hands on hips', 'staring', 'unimpressed', 'sigh', 'cricket fan', 'done', 'pakistani fan'],
  confused: ['math', 'equations', 'what', 'question mark', 'puzzled', 'calculating', 'blinking', 'samajh'],
  ignoring: ['looking away', 'distracted', 'nah', 'no', 'prefer', 'rejecting', 'choosing', 'girlfriend'],
  screaming: ['yelling', 'angry', 'argument', 'shouting', 'pointing', 'dramatic', 'cat', 'woman'],
  salary: ['broke', 'no money', 'paisa', 'wallet empty', 'month end', 'bank balance', 'garib', 'hera pheri'],
  exam: ['studying', 'last night', 'syllabus', 'results', 'backbencher', 'marks', 'college', 'padhai'],
  coding: ['bug', 'production', 'works on my machine', 'stack overflow', 'deploy friday', 'git', 'programmer'],
  burning: ['fire', 'fine', 'chaos', 'disaster', 'dog', 'calm', 'everything is fine', 'this is fine'],
  waiting: ['skeleton', 'bench', 'forever', 'slow', 'loading', 'still waiting', 'patience'],
  betrayal: ['pointing', 'gun', 'astronaut', 'always has been', 'shock', 'twist', 'dhokha'],
  laughing: ['crying', 'hysterical', 'funny', 'lol', 'rofl', 'hasna', 'joke', 'comedy'],
  cricket: ['ipl', 'world cup', 'six', 'out', 'umpire', 'dhoni', 'kohli', 'rohit', 'match', 'stadium'],
  sarcasm: ['really', 'clapping', 'slow clap', 'mocking', 'spongebob', 'sure', 'wow', 'accha'],
  flex: ['rich', 'paisa', 'sunglasses', 'swag', 'chad', 'sigma', 'boss', 'attitude'],
  friendship: ['bro', 'dost', 'bhai', 'handshake', 'hug', 'gang', 'homies', 'squad'],
  anime: ['naruto', 'goku', 'jojo', 'shinchan', 'doraemon', 'manga', 'shonen', 'japan'],
  kdrama: ['korean', 'drama', 'oppa', 'shocked', 'stare', 'romance', 'kpop'],
  panic: ['scared', 'running', 'deadline', 'emergency', 'sweating', 'kal exam', 'danger'],
  happy: ['dancing', 'celebrate', 'party', 'yay', 'excited', 'win', 'victory', 'khushi'],
})

const HINGLISH_NORMALIZATIONS = [
  [/\bbohot\b|\bbht\b/g, 'bahut'],
  [/\bnhi\b|\bnahee\b/g, 'nahi'],
  [/\bkyaa+\b/g, 'kya'],
  [/\bbhaai+\b|\bbhaya\b/g, 'bhai'],
  [/\bpaisaa+\b|\bpyse\b/g, 'paisa'],
  [/\barrey\b|\barey\b/g, 'arre'],
  [/\bsamaj\b/g, 'samajh'],
  [/\bdosth\b/g, 'dost'],
  [/\bbaburaao\b|\bbabu\s*rao\b/g, 'baburao'],
  [/\bchhoti\b|\bchoti\b/g, 'chhoti'],
  [/\bpaagal\b/g, 'pagal'],
  [/\bmujhee\b/g, 'mujhe'],
]

const DESCRIBE_TRIGGERS = new Set([
  'guy', 'girl', 'man', 'woman', 'uncle', 'boy', 'cat', 'dog', 'skeleton', 'astronaut',
  'buttons', 'button', 'crying', 'pointing', 'looking', 'sweating', 'holding', 'sitting',
  'standing', 'running', 'walking', 'staring', 'hands', 'hips', 'fire', 'burning',
  'math', 'equations', 'panel', 'when', 'about', 'meme', 'room', 'bench', 'table',
  'yelling', 'screaming', 'smiling', 'distracted', 'shrugging', 'blinking', 'face',
])

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'is', 'in', 'on', 'at', 'of', 'to', 'for', 'with', 'and', 'or',
  'that', 'this', 'his', 'her', 'their', 'meme', 'template', 'image', 'photo', 'one',
  'where', 'who', 'very', 'like', 'about', 'into', 'from',
])

export function normalizeQuery(raw) {
  let s = String(raw || '').normalize('NFC').toLowerCase().trim()
  for (const [pattern, replacement] of HINGLISH_NORMALIZATIONS) {
    s = s.replace(pattern, replacement)
  }
  // Keep letters from all scripts (Latin, Devanagari, Tamil, Telugu, etc.) and numbers
  s = s.replace(/[^\p{L}\p{M}\p{N}\s\u200c\u200d]+/gu, ' ').replace(/\s+/g, ' ').trim()
  return s
}

export function tokenize(raw) {
  const norm = normalizeQuery(raw)
  if (!norm) return []
  return norm.split(' ').filter(t => t.length >= 1 && !STOP_WORDS.has(t))
}

export function detectSearchMode(rawQuery, explicitMode = 'auto') {
  if (explicitMode === 'name' || explicitMode === 'describe') return explicitMode
  const tokens = tokenize(rawQuery)
  if (!tokens.length) return 'name'
  if (tokens.length >= 3) return 'describe'
  if (tokens.some(t => DESCRIBE_TRIGGERS.has(t))) return 'describe'
  return 'name'
}

export function editDistance(a, b) {
  if (a === b) return 0
  if (!a.length) return b.length
  if (!b.length) return a.length
  const m = a.length
  const n = b.length
  const dp = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1))
  for (let i = 0; i <= m; i++) dp[i][0] = i
  for (let j = 0; j <= n; j++) dp[0][j] = j
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        dp[i][j] = Math.min(dp[i][j], dp[i - 2][j - 2] + 1)
      }
    }
  }
  return dp[m][n]
}

export function trigramSet(text) {
  const s = `  ${normalizeQuery(text)}  `
  const out = new Set()
  if (s.length < 3) return out
  for (let i = 0; i <= s.length - 3; i++) {
    out.add(s.slice(i, i + 3))
  }
  return out
}

export function trigramSimilarity(a, b) {
  const ta = trigramSet(a)
  const tb = trigramSet(b)
  if (!ta.size || !tb.size) return 0
  let inter = 0
  for (const g of ta) if (tb.has(g)) inter++
  return inter / (ta.size + tb.size - inter)
}

function expandConcepts(tokens) {
  const expanded = new Set()
  for (const tok of tokens) {
    if (Object.hasOwn(CONCEPT_GRAPH, tok)) {
      for (const term of CONCEPT_GRAPH[tok]) {
        for (const sub of tokenize(term)) expanded.add(sub)
      }
    }
    for (const [concept, list] of Object.entries(CONCEPT_GRAPH)) {
      if (list.some(item => item === tok || item.split(' ').includes(tok))) {
        expanded.add(concept)
        for (const term of list) {
          for (const sub of tokenize(term)) expanded.add(sub)
        }
      }
    }
  }
  return expanded
}

function nameFieldScore(normQ, tokens, candidate) {
  const titleNorm = normalizeQuery(candidate)
  if (!titleNorm) return 0
  if (titleNorm === normQ) return 1.0
  if (titleNorm.startsWith(normQ)) return 0.92
  if (titleNorm.includes(normQ)) return 0.82
  const tri = trigramSimilarity(normQ, titleNorm)
  const words = titleNorm.split(' ')
  let wordBest = 0
  for (const t of tokens) {
    if (t.length < 2) continue
    for (const w of words) {
      if (w === t) { wordBest += 1; break }
      if (w.startsWith(t)) { wordBest += 0.82; break }
      const maxDist = t.length >= 6 ? 2 : t.length >= 4 ? 1 : 0
      if (maxDist > 0 && Math.abs(w.length - t.length) <= maxDist && editDistance(t, w) <= maxDist) {
        wordBest += 0.72
        break
      }
    }
  }
  const wordScore = tokens.length ? wordBest / tokens.length : 0
  return Math.max(tri * 0.9, wordScore * 0.95)
}

/**
 * Hybrid Name + Hinglish/Regional Alias + BM25 Describe-a-Meme Search.
 * Returns matching items sorted by relevance with explainable matchReasons.
 */
export function searchMemes(items, rawQuery, {
  mode = 'auto',
  regions = [],
  languages = [],
  minScore = 0.14,
} = {}) {
  const normQ = normalizeQuery(rawQuery)
  if (!normQ) {
    return { items, detectedMode: mode === 'auto' ? 'name' : mode }
  }
  const tokens = tokenize(rawQuery)
  const effectiveTokens = tokens.length ? tokens : normQ.split(' ').filter(Boolean)
  const detectedMode = detectSearchMode(rawQuery, mode)
  const expanded = expandConcepts(effectiveTokens)

  // Document frequency for lightweight BM25
  const docCount = Math.max(1, items.length)
  const df = new Map()
  const docData = items.map(item => {
    const descParts = [
      item.sceneDescription || '',
      ...(item.visualEntities || []),
      ...(item.actions || []),
      ...(item.emotions || []),
      ...(item.tags || []),
      item.panelCount ? `${item.panelCount} panel` : '',
      item.source || '',
    ]
    const descText = normalizeQuery(descParts.join(' '))
    const descTokens = descText.split(' ').filter(Boolean)
    const unique = new Set(descTokens)
    for (const u of unique) df.set(u, (df.get(u) || 0) + 1)
    return { item, descText, descTokens, descLen: descTokens.length || 1 }
  })
  const avgLen = docData.reduce((s, d) => s + d.descLen, 0) / docCount

  const isDescribe = detectedMode === 'describe'
  const wName = isDescribe ? 0.18 : 0.56
  const wAlias = isDescribe ? 0.20 : 0.30
  const wBm25 = isDescribe ? 0.38 : 0.09
  const wConcept = isDescribe ? 0.24 : 0.05

  const maxLikes = Math.max(100, ...items.map(i => Number(i.likes) || 0))
  const results = []

  for (const { item, descText, descTokens, descLen } of docData) {
    const reasons = new Set()
    const sName = nameFieldScore(normQ, effectiveTokens, item.title || '')
    if (sName >= 0.72) reasons.add(item.title)

    let sAlias = 0
    const aliases = [...(item.aliases || []), ...(item.quotes || [])]
    for (const alias of aliases) {
      const sc = nameFieldScore(normQ, effectiveTokens, alias)
      if (sc > sAlias) {
        sAlias = sc
        if (sc >= 0.65) reasons.add(alias)
      }
    }

    // BM25 over structured scene/entities/actions/emotions/tags
    let bm25Raw = 0
    const tf = new Map()
    for (const dt of descTokens) tf.set(dt, (tf.get(dt) || 0) + 1)
    const k1 = 1.4
    const b = 0.7
    for (const tok of effectiveTokens) {
      let freq = tf.get(tok) || 0
      if (!freq && tok.length >= 3 && descText.includes(tok)) {
        freq = 0.65
      }
      if (freq > 0) {
        const docFreq = df.get(tok) || 0.5
        const idf = Math.log(1 + (docCount - docFreq + 0.5) / (docFreq + 0.5))
        bm25Raw += idf * ((freq * (k1 + 1)) / (freq + k1 * (1 - b + b * (descLen / Math.max(1, avgLen)))))
        reasons.add(tok)
      }
    }
    const sBm25 = Math.min(1, bm25Raw / Math.max(1.8, effectiveTokens.length * 1.35))

    // Concept expansion match
    let conceptHits = 0
    if (expanded.size) {
      const itemTerms = new Set(descTokens)
      for (const et of expanded) {
        if (itemTerms.has(et)) {
          conceptHits++
          if (reasons.size < 4 && !effectiveTokens.includes(et)) reasons.add(et)
        }
      }
    }
    const sConcept = Math.min(1, conceptHits / 3.0)

    const tagMatch = effectiveTokens.every(token=>descTokens.includes(token))
    const baseScore = (tagMatch ? 0.18 : 0) + wName * sName + wAlias * sAlias + wBm25 * sBm25 + wConcept * sConcept
    const exactMatchBonus = (sName >= 0.9 || sAlias >= 0.9) ? 0.35 : 0
    const regionMatch = (regions.includes(item.region) || languages.includes(item.language)) ? 1 : 0
    const popNorm = Math.log1p(Math.max(0, Number(item.likes) || 0)) / Math.log1p(maxLikes)
    const finalScore = (baseScore + exactMatchBonus) * (1 + 0.15 * regionMatch + 0.08 * popNorm)

    if (finalScore >= minScore) {
      results.push({
        ...item,
        _searchScore: finalScore,
        matchReasons: [...reasons].slice(0, 3),
      })
    }
  }

  results.sort((a, b) => b._searchScore - a._searchScore || (Number(b.likes) || 0) - (Number(a.likes) || 0))
  return {
    items: results.map(({ _searchScore, ...rest }) => rest),
    detectedMode,
  }
}
