import { readdir,readFile } from 'node:fs/promises'
import { parseSync, traverse } from '@babel/core'
import * as t from '@babel/types'
const terms = new Set()
function add(value) {
  if (typeof value === 'string' && /[a-zA-Z]/.test(value) && !value.startsWith('/') && !/^(?:http|data):/.test(value) && !value.includes('node_modules')) terms.add(value.trim())
}
for (const path of await readdir('src',{recursive:true})) {
  if (!path.endsWith('jsx') || path.endsWith('InfoPage.jsx')) continue
  const tree = parseSync(await readFile('src/'+path,'utf8'),{ parserOpts:{plugins:['jsx']} })
  traverse(tree,{
    JSXElement(p) {
      for(const c of t.react.buildChildren(p.node)) if (t.isStringLiteral(c)) add(c.value)
    },
    JSXAttribute(p) {
      if(['title','placeholder','aria-label','alt'].includes(p.node.name.name))add(p.node.value?.value)
    },
    StringLiteral(p) {
      if (t.isJSXAttribute(p.parent))return
      if(/^[A-Z][a-z]|^[A-Z]+ [A-Z]/.test(p.node.value))add(p.node.value)
    },
  })
}
const hindi = JSON.parse(await readFile('src/i18n/hi.json','utf8'))
console.log([...terms].filter(x=>!Object.hasOwn(hindi,x)).join('|'))
