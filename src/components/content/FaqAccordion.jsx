import { Plus } from 'lucide-react'
import { faq } from '../../data/content'

export default function FaqAccordion({ limit = faq.length }) {
  return <div className="faq-list">
    {faq.slice(0, limit).map(({ question, answer }, i) => (
      <details key={question} id={i === 1 ? 'formats' : undefined}>
        <summary><h3>{question}</h3><Plus size={20} /></summary>
        <p>{answer}</p>
      </details>
    ))}
  </div>
}
