import { blank, keepVisible, nodeFor, uid } from './model.js'

export const shapes = ['Rectangle', 'Circle', 'Triangle', 'Star', 'Heart', 'Arrow', 'Bubble', 'Burst']
export const stamps = ['Smile', 'Bolt', 'Cloud', 'Sparkle']
export const topics = ['Reaction', 'Exam memes', 'Work & coding', 'Cricket', 'Before & after', 'Friends']
export const layouts = [
  { title: 'Classic', cols: 1, rows: 1, caption: 'Classic' },
  { title: 'Caption bar', cols: 1, rows: 1, caption: 'Caption bar' },
  { title: 'Dark caption', cols: 1, rows: 1, caption: 'Dark bar' },
  { title: 'Speech bubble', cols: 1, rows: 1, caption: 'Speech bubble' },
  { title: 'Double speech', cols: 1, rows: 1, caption: 'Double speech' },
  { title: 'Subtitle', cols: 1, rows: 1, caption: 'Subtitle' },
  { title: 'Breaking news', cols: 1, rows: 1, caption: 'Breaking news' },
  { title: 'POV card', cols: 1, rows: 1, caption: 'POV' },
  { title: 'Poster', cols: 1, rows: 1, caption: 'Poster' },
  { title: 'Before & after', cols: 2, rows: 1 },
  { title: 'Versus', cols: 2, rows: 1, caption: 'Caption bar', badge: 'VS' },
  { title: 'Expectation vs reality', cols: 2, rows: 1, caption: 'Dark bar', labels: true },
  { title: 'Top & bottom', cols: 1, rows: 2 },
  { title: 'Two-part twist', cols: 1, rows: 2, caption: 'Caption bar', labels: true },
  { title: 'Three panels', cols: 1, rows: 3 },
  { title: 'Four panels', cols: 2, rows: 2 },
]

export const captionModes = [
  'Classic', 'Caption bar', 'Dark bar', 'Speech bubble', 'Double speech',
  'Subtitle', 'Breaking news', 'POV', 'Poster', 'Free text',
]

export function textNode(doc, text, values = {}) {
  const { width, height } = doc.stage
  return nodeFor(doc, 'text', text.slice(0, 45) || 'Text', {
    text, fit: true, fill: '#17151e', font: 'DM Sans Variable', bold: true,
    width: width * .84, height: height * .22, fontSize: Math.round(width * .13),
    align: 'center', leading: 1.1, ...values,
  })
}

export function caption(doc, mode, words = []) {
  const { width: w, height: h } = doc.stage
  const style = {
    height: h * .19, width: w * .91, fill: '#ffffff', font: 'Anton',
    stroke: '#19171d', strokeWidth: w * .013, uppercase: true, bold: false,
  }
  const group = uid()
  if (mode === 'Classic') return [
    textNode(doc, words[0] || 'Top text', { ...style, y: h * .12 }),
    textNode(doc, words[1] || 'Bottom text', { ...style, y: h * .88 }),
  ]
  if (mode === 'Speech bubble') return [
    nodeFor(doc, 'shape', 'Speech bubble', {
      shape: 'Bubble', fill: '#ffffff', height: h * .34, width: w * .67,
      x: w * .55, y: h * .24, group, strokeWidth: w * .006,
    }),
    textNode(doc, words[0] || 'Wait, what?', {
      font: 'Bangers', width: w * .58, height: h * .21,
      x: w * .55, y: h * .2, group, bold: false,
    }),
  ]
  if (mode === 'Double speech') {
    const g2 = uid()
    return [
      nodeFor(doc, 'shape', 'Speech bubble 1', {
        shape: 'Bubble', fill: '#ffffff', height: h * .26, width: w * .44,
        x: w * .27, y: h * .21, group, strokeWidth: w * .006,
      }),
      textNode(doc, words[0] || 'Who did this?', {
        font: 'Bangers', width: w * .38, height: h * .16, fontSize: Math.round(w * .075),
        x: w * .27, y: h * .18, group, bold: false,
      }),
      nodeFor(doc, 'shape', 'Speech bubble 2', {
        shape: 'Bubble', fill: '#ffcf48', height: h * .26, width: w * .44,
        x: w * .73, y: h * .29, group: g2, strokeWidth: w * .006,
      }),
      textNode(doc, words[1] || 'Not me!', {
        font: 'Bangers', width: w * .38, height: h * .16, fontSize: Math.round(w * .075),
        x: w * .73, y: h * .26, group: g2, bold: false,
      }),
    ]
  }
  if (mode === 'Subtitle') return [
    textNode(doc, words[0] || 'Meanwhile…', {
      ...style, font: 'DM Sans Variable', uppercase: false, bold: true,
      strokeWidth: 0, fontSize: Math.round(w * .063), y: h * .84, shadow: true, softness: w * .008, offset: 3,
    }),
  ]
  if (mode === 'Caption bar' || mode === 'Dark bar') {
    const dark = mode === 'Dark bar'
    const bar = Math.round(w * .22)
    return [
      nodeFor(doc, 'shape', mode, {
        shape: 'Rectangle', fill: dark ? '#14121b' : '#ffffff', height: bar, width: w, y: bar / 2, group,
      }),
      textNode(doc, words[0] || 'When it finally works', {
        height: bar * .74, y: bar / 2, fill: dark ? '#ffffff' : '#17151e', group,
      }),
    ]
  }
  if (mode === 'Breaking news') {
    const g2 = uid()
    return [
      nodeFor(doc, 'shape', 'News banner', {
        shape: 'Rectangle', fill: '#d62839', height: h * .15, width: w * .94,
        x: w / 2, y: h * .86, corner: 16, strokeWidth: w * .005, stroke: '#ffffff', group,
      }),
      nodeFor(doc, 'shape', 'Live badge', {
        shape: 'Rectangle', fill: '#ffcf48', height: h * .055, width: w * .24,
        x: w * .17, y: h * .77, corner: 8, group: g2,
      }),
      textNode(doc, 'BREAKING', {
        font: 'Bebas Neue', fontSize: Math.round(w * .045), width: w * .22, height: h * .05,
        x: w * .17, y: h * .77, fill: '#17151e', uppercase: true, group: g2,
      }),
      textNode(doc, words[0] || 'Breaking update', {
        font: 'Oswald', fontSize: Math.round(w * .078), width: w * .86, height: h * .11,
        x: w / 2, y: h * .86, fill: '#ffffff', uppercase: true, group,
      }),
    ]
  }
  if (mode === 'POV') {
    return [
      textNode(doc, words[0] || 'POV: Everything went right', {
        font: 'DM Sans Variable', fontSize: Math.round(w * .064), width: w * .84, height: h * .16,
        x: w / 2, y: h * .15, fill: '#17151e', pill: true, pillColor: '#ffffff', corner: 26,
      }),
    ]
  }
  if (mode === 'Poster') {
    return [
      nodeFor(doc, 'shape', 'Poster frame', {
        shape: 'Rectangle', fill: '#14121b', height: h * .24, width: w,
        x: w / 2, y: h * .88, group,
      }),
      textNode(doc, words[0] || 'MAIN CHARACTER', {
        font: 'Bebas Neue', fontSize: Math.round(w * .1), width: w * .88, height: h * .11,
        x: w / 2, y: h * .84, fill: '#ffcf48', uppercase: true, group,
      }),
      textNode(doc, words[1] || 'Zero regrets', {
        font: 'DM Sans Variable', fontSize: Math.round(w * .048), width: w * .84, height: h * .07,
        x: w / 2, y: h * .93, fill: '#f3f1fa', bold: false,
      }),
    ]
  }
  return [textNode(doc, words[0] || 'Your text')]
}

export function addCaption(doc, mode, words) {
  const parts = caption(doc, mode, words)
  const bar = (mode === 'Caption bar' || mode === 'Dark bar') ? parts[0].height : 0
  const nodes = bar ? doc.nodes.map(n => ({ ...n, y: n.y + bar })) : doc.nodes
  return { ...doc, nodes: [...nodes, ...parts], stage: { ...doc.stage, height: doc.stage.height + bar } }
}

const topicLabels = {
  Reaction: ['What I expected', 'What I got', 'Plan B', 'The result'],
  'Exam memes': ['Me before the exam', 'Question one', 'Five minutes left', 'Free at last'],
  'Work & coding': ['Works on my laptop', 'Breaks in production', 'One tiny quick fix', 'Weekend gone'],
  Cricket: ['Last over', 'Six needed', 'One ball left', 'What a finish'],
  'Before & after': ['Before coffee', 'After coffee', 'Round two', 'Now'],
  Friends: ['Plan in group chat', 'Who actually showed up', '5 minutes late', 'Still waiting'],
}

export function makeTemplate(layout, topic = 'Reaction') {
  const doc = blank(1024, layout.rows === 3 ? 1536 : 1024, layout.title)
  doc.stage.background = '#211e2a'
  const labels = topicLabels[topic] || ['Before', 'After', 'Round two', 'Now']
  const cellW = doc.stage.width / layout.cols, cellH = doc.stage.height / layout.rows
  const panelColors = ['#ba9cf6', '#ffb4cb', '#ffce57', '#86e0d5']
  for (let i = 0; i < layout.rows * layout.cols; i++) {
    const x = (i % layout.cols + .5) * cellW, y = (Math.floor(i / layout.cols) + .5) * cellH
    const width = cellW - 16, height = cellH - 16
    doc.nodes.push(nodeFor(doc, 'shape', 'Photo ' + (i + 1), {
      x, y, width, height, slot: i + 1, shape: 'Rectangle', fill: panelColors[i % panelColors.length], corner: 12,
    }))
    const size = Math.min(cellW, cellH) * .44
    const stampType = stamps[i % stamps.length]
    doc.nodes.push(nodeFor(doc, 'shape', stampType, {
      shape: stampType, placeholder: i + 1,
      x, y: y + (layout.caption === 'Speech bubble' || layout.caption === 'Double speech' ? .16
        : layout.caption === 'POV' ? .1
          : layout.caption && !layout.labels ? 0 : -.09) * cellH,
      width: size, height: size, fill: i === 0 ? '#ffcf48' : '#fffaf0', stroke: '#201d29', strokeWidth: size * .032,
    }))
    if (!layout.caption || layout.labels) {
      doc.nodes.push(textNode(doc, labels[i % labels.length], {
        width: width * .9, height: height * .19,
        fontSize: layout.rows > 1 || layout.cols > 1 ? 66 : 86,
        x, y: y + height * .34,
      }))
    }
  }
  if (layout.badge) {
    const g = uid()
    doc.nodes.push(
      nodeFor(doc, 'shape', layout.badge + ' badge', {
        shape: 'Burst', fill: '#ffcf48', width: 170, height: 170, x: doc.stage.width / 2, y: doc.stage.height / 2,
        stroke: '#17151e', strokeWidth: 8, group: g,
      }),
      textNode(doc, layout.badge, {
        font: 'Bangers', fontSize: 74, width: 140, height: 110,
        x: doc.stage.width / 2, y: doc.stage.height / 2, fill: '#17151e', group: g, bold: false,
      }),
    )
  }
  return layout.caption ? addCaption(doc, layout.caption, labels) : doc
}

export function resizeDoc(doc, width, height) {
  const scale = Math.min(width / doc.stage.width, height / doc.stage.height)
  const stage = { ...doc.stage, width, height }
  return {
    ...doc, stage, nodes: doc.nodes.map(n => keepVisible({
      ...n, scaleX: n.scaleX * scale, scaleY: n.scaleY * scale,
      x: (n.x - doc.stage.width / 2) * scale + width / 2, y: (n.y - doc.stage.height / 2) * scale + height / 2,
    }, stage)),
  }
}
