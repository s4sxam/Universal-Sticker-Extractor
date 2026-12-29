const proxy = (endpoint, url) => '/api/' + endpoint + '?url=' + encodeURIComponent(url)

// Rebuild same-origin file actions after the compact feed crosses the network.
export function present(item) {
  if (item.permissions) {
    const allowed = item.permissions
    const result = { ...item, sourceOnly: !allowed.download, proxyUrl: item.audioUrl || item.imageUrl,
      previewProxyUrl: item.imageUrl, proxyVideoUrl: allowed.play ? item.videoUrl : undefined }
    if (!allowed.download) delete result.downloadUrl
    if (!allowed.shareLink) delete result.postUrl
    return result
  }
  if (item.audioUrl) return { ...item, proxyUrl: proxy('sound-fx-audio', item.audioUrl) }
  if (item.videoUrl)
    return {
      ...item,
      proxyUrl: item.imageUrl,
      previewProxyUrl: item.imageUrl,
      proxyVideoUrl: item.embed ? undefined : proxy('meme-video', item.videoUrl),
    }
  return { ...item, proxyUrl: proxy('meme-image', item.imageUrl), previewProxyUrl: item.preview || item.imageUrl }
}

export function compactCard(item) {
  const { aliases, quotes, sceneDescription, visualEntities, actions, emotions, ...card } = item
  if (card.audioUrl && aliases?.length) card.aliases = [aliases[0]]
  return card
}
