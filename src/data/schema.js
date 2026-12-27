import { creativeRoutes, exportPath, getOrigin, instagramPath, pages, siteName } from './pages.js'
import { faq } from './content.js'

export function metaTags(path, currentOrigin = getOrigin(), canonicalPath = path) {
  const { title, description } = pages[path] || pages['/404']
  const base = currentOrigin || getOrigin()
  const url = base + (canonicalPath === '/' ? '/' : canonicalPath)
  const image = base + '/og-image.png'
  return [
    { name: 'description', content: description },
    { name: 'robots', content: path === '/404' ? 'noindex, nofollow' : 'index, follow' },
    { name: 'application-name', content: siteName },
    { property: 'og:site_name', content: siteName },
    { property: 'og:locale', content: 'en_US' },
    { property: 'og:type', content: 'website' },
    { property: 'og:url', content: url },
    { property: 'og:title', content: title },
    { property: 'og:description', content: description },
    { property: 'og:image', content: image },
    { property: 'og:image:width', content: '1200' },
    { property: 'og:image:height', content: '630' },
    { property: 'og:image:alt', content: siteName },
    { name: 'twitter:card', content: 'summary_large_image' },
    { name: 'twitter:url', content: url },
    { name: 'twitter:title', content: title },
    { name: 'twitter:description', content: description },
    { name: 'twitter:image', content: image },
    { name: 'twitter:image:alt', content: siteName },
  ]
}

const context = 'https://schema.org'

function breadcrumbs(base, path, label) {
  return {
    '@context': context,
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: base + '/' },
      { '@type': 'ListItem', position: 2, name: label, item: base + path },
    ],
  }
}

export async function pageSchema(path, currentOrigin = getOrigin()) {
  if (import.meta.env?.MODE === 'standalone' || path === '/404') return null
  const base = currentOrigin || getOrigin()
  const url = base + path
  const pageTitle = pages[path]?.title.split(' | ')[0] || siteName

  if (Object.hasOwn(creativeRoutes, path)) {
    return [
      {
        '@context': context,
        '@type': 'WebApplication',
        url,
        name: pageTitle,
        description: pages[path].description,
        applicationCategory: 'MultimediaApplication',
        operatingSystem: 'All',
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      },
      breadcrumbs(base, path, pageTitle),
    ]
  }

  if (path === '/' || path === '/faq') {
    const questions = path === '/' ? faq.slice(0, 5) : faq
    const answers = {
      '@context': context,
      '@type': 'FAQPage',
      url,
      mainEntity: questions.map(({ question, answer }) => ({
        '@type': 'Question',
        name: question,
        acceptedAnswer: { '@type': 'Answer', text: answer },
      })),
    }
    if (path === '/faq') return [answers, breadcrumbs(base, path, 'FAQ')]
    return [
      {
        '@context': context,
        '@type': 'WebSite',
        name: siteName,
        url: base + '/',
        potentialAction: {
          '@type': 'SearchAction',
          target: base + '/shared?q={search_term_string}',
          'query-input': 'required name=search_term_string',
        },
      },
      {
        '@context': context,
        '@type': 'WebApplication',
        url,
        name: siteName,
        logo: base + '/mark.svg',
        image: base + '/og-image.png',
        description: pages[path].description,
        applicationCategory: 'UtilitiesApplication',
        operatingSystem: 'All',
        featureList: 'Telegram ZIP extraction, Animated TGS & WebM preview, WebP to PNG conversion, Meme & Sticker Studio, Google Sign-In sticker sharing',
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      },
      answers,
    ]
  }

  if (path === '/shared') {
    return [
      {
        '@context': context,
        '@type': 'CollectionPage',
        url,
        name: pageTitle,
        description: pages[path].description,
      },
      breadcrumbs(base, path, 'Shared stickers'),
    ]
  }

  if (path !== exportPath && path !== instagramPath) {
    return [
      {
        '@context': context,
        '@type': 'WebPage',
        url,
        name: pageTitle,
        description: pages[path]?.description || '',
      },
      breadcrumbs(base, path, pageTitle),
    ]
  }

  const { guides } = await import('./guides.js')
  const guide = path === exportPath ? guides.export : guides.instagram
  const steps = items => items.map(({ title, text }) => ({ '@type': 'HowToStep', name: title, text }))
  const howTo = {
    '@context': context,
    '@type': 'HowTo',
    url,
    name: guide.title,
    description: guide.intro,
    image: base + (path === exportPath ? '/select-stickers.png' : '/save-sticker.png'),
  }
  // Device instructions are alternatives. Story sections are consecutive steps.
  if (path === exportPath) {
    return [
      ...guide.sections.map(({ title, steps: items }) => ({
        ...howTo,
        name: guide.title + ' on ' + title,
        url: url + '#' + title.toLowerCase(),
        step: steps(items),
      })),
      breadcrumbs(base, path, 'Export Telegram stickers'),
    ]
  }
  return [
    { ...howTo, step: guide.sections.flatMap(section => steps(section.steps)) },
    breadcrumbs(base, path, 'Stickers for Instagram'),
  ]
}
