import { Component } from 'react'

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { error: null }
  }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    console.error('Application error:', error, info)
  }

  render() {
    if (!this.state.error) return this.props.children
    let details = ''
    try {
      const parsed = JSON.parse(this.state.error.message)
      if (parsed?.operationType && parsed?.error) {
        details = `${parsed.operationType}: ${parsed.error}`
      }
    } catch {
      details = this.state.error?.message || ''
    }
    return (
      <div className="info-page narrow">
        <h1>Something went wrong</h1>
        <p>We hit an unexpected problem loading this view. Try refreshing or returning home.</p>
        {details && <p dir="auto">{details}</p>}
        <div className="panel-actions" style={{ justifyContent: 'flex-start', marginTop: '16px' }}>
          <button className="primary" type="button" onClick={() => this.setState({ error: null })}>
            Try again
          </button>
          <a className="secondary" href="/">
            Back home
          </a>
        </div>
      </div>
    )
  }
}
