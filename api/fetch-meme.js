import { handleFetchMeme } from '../server/url-fetcher.js'

export default function handler(req, res) {
  return handleFetchMeme(req, res)
}
