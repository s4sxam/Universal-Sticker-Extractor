import * as t from '@babel/types'

// Translate UI text at React render time. Values, file names, canvas nodes and URLs
// stay untouched. Using JSX keeps the server markup and browser tree identical.
export default function localize() {
  return { visitor: {
    Program: {
      enter(path, state) {
        state.local = /[\\/]src[\\/].*\.jsx$/.test(state.filename || '')
        if (state.local) state.fn = path.scope.generateUidIdentifier('translate')
      },
      exit(path, state) {
        if (state.used) path.unshiftContainer('body', t.importDeclaration([
          t.importSpecifier(state.fn, t.identifier('translate')),
        ], t.stringLiteral('/src/i18n/t.js')))
      },
    },
    JSXElement(path, state) {
      if (!state.local) return
      const opening = path.node.openingElement
      const name = opening.name.name
      if (!name || !(/^[a-z]/.test(name) || ['Link','NavLink'].includes(name))) return
      if (['pre','code','script','style','textarea','kbd','svg','canvas'].includes(name)) return
      if (opening.attributes.some(a => a.name?.name === 'dir' || a.name?.name === 'translate')) return
      function wrap(node) {
        state.used = true
        return t.jsxExpressionContainer(t.callExpression(state.fn, [node]))
      }
      for (const attr of opening.attributes) {
        if (!['title','aria-label','placeholder','alt'].includes(attr.name?.name)) continue
        if (t.isStringLiteral(attr.value) && attr.value.value) attr.value = wrap(attr.value)
        else if (t.isJSXExpressionContainer(attr.value)) attr.value = wrap(attr.value.expression)
      }
      if (name === 'option' && !opening.attributes.some(a => a.name?.name === 'value')) return
      path.node.children = path.node.children.map(child => {
        if (t.isJSXText(child) && /[A-Za-z]/.test(child.value)) {
          const [value] = t.react.buildChildren({ children: [child] })
          if (value) return wrap(value)
        }
        if (t.isJSXExpressionContainer(child) && t.isExpression(child.expression) &&
          !t.isJSXElement(child.expression) && !t.isJSXFragment(child.expression)) return wrap(child.expression)
        return child
      })
    },
  } }
}
