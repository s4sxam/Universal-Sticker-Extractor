import { createClient } from '@supabase/supabase-js'

import project from '../../supabase/client.json' with { type: 'json' }

const url = import.meta.env?.VITE_SUPABASE_URL?.trim() || project.url
const publishableKey = import.meta.env?.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() || project.publishableKey
export const supabaseEnabled = import.meta.env?.VITE_COMMUNITY_BACKEND !== 'firebase'
export const supabase = supabaseEnabled && typeof window !== 'undefined'
  ? createClient(url, publishableKey, { auth: { flowType: 'pkce' } })
  : null

export function communityUser(account) {
  if (!account) return null
  const info = account.user_metadata || {}
  return {
    uid: account.id, email: account.email, emailVerified: Boolean(account.email_confirmed_at),
    displayName: info.full_name || info.name || 'Sticker Creator',
    photoURL: info.avatar_url || info.picture || '',
  }
}

// Supabase persists the PKCE session across same-origin tabs. A popup keeps
// unsaved edits and the local file open in the original tab during sign-in.
export async function signInWithSupabase() {
  const popup = window.open('about:blank', '_blank', 'popup,width=510,height=680')
  if (!popup) throw new Error('Allow popups for this site to sign in with Google.')
  try {
    const response = await fetch(url + '/auth/v1/settings', { headers: { apikey: publishableKey } })
    if (response.ok && !(await response.json()).external?.google) {
      throw new Error('Google sign-in is awaiting setup. You can still copy a link or share a file.')
    }
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin + '/?community-auth=1',
        skipBrowserRedirect: true,
        queryParams: { prompt: 'select_account' },
      },
    })
    if (error || !data.url) throw new Error('Google sign-in is unavailable. Check the Supabase provider settings.')
    popup.location.replace(data.url)
    const deadline = Date.now() + 120_000
    while (Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 500))
      const { data: { session } } = await supabase.auth.getSession()
      if (session) return communityUser(session.user)
      if (popup.closed) return null
    }
    throw new Error('Sign-in timed out. Please try again.')
  } finally {
    if (!popup.closed) popup.close()
  }
}

export async function resultOf(request) {
  const { data, error } = await request
  if (error) {
    if (error.code === '23505') throw Object.assign(new Error('That name or post already exists.'), { code: error.code })
    if (error.code === '42501') throw new Error('Your account can’t change this post. Sign in again or check its owner.')
    if (error.code === 'PGRST205' || error.code === '42P01') throw new Error('Community tables are missing. Apply the Supabase migration.')
    throw new Error(error.message || 'Community service unavailable.')
  }
  return data
}

export const getCreator = (field, value) => resultOf(
  supabase.from('sticker_creators').select('*').eq(field, value).maybeSingle()
)

export async function createProfile(user, username, displayName, avatarUrl) {
  const values = { username, displayName, avatarUrl }
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const profile = await resultOf(supabase.from('sticker_creators').insert(values).select().single())
      return { profile, created: true }
    } catch (error) {
      if (error.code !== '23505') throw error
      const existing = await getCreator('uid', user.uid)
      if (existing) return { profile: existing, created: false }
      values.username = username.slice(0, 17) + '_' + crypto.randomUUID().slice(0, 6)
    }
  }
  throw new Error('Couldn’t reserve a username. Please try again.')
}

const fields = '*,creator:sticker_creators(username,"displayName","avatarUrl")'
function asPost({ creator, ...post }) {
  const createdAtMs = Date.parse(post.createdAt)
  return {
    ...post, createdAtMs, createdAt: { toMillis: () => createdAtMs },
    ownerName: creator?.displayName || 'Sticker Creator',
    ownerPhoto: creator?.avatarUrl || '',
    ownerUsername: creator?.username || '',
  }
}

export async function getPost(id) {
  const row = await resultOf(supabase.rpc('sticker_by_id', { post_id: id }).select(fields).maybeSingle())
  return row && asPost(row)
}

export async function listPosts({ owner, owners, includeUnlisted = false, maxItems = 60 } = {}) {
  let query = supabase.from('sticker_posts').select(fields)
  if(owners){
    if(!owners.length)return []
    if(owners.length>30){
      const rows=[]
      for(let i=0;i<owners.length;i+=30)rows.push(...await listPosts({owners:owners.slice(i,i+30),maxItems}))
      return rows.sort((a,b)=>b.createdAt.toMillis()-a.createdAt.toMillis()).slice(0,maxItems)
    }
    query=query.in('ownerId',owners)
  }
  if (owner) query = query.eq('ownerId', owner)
  if (!includeUnlisted) query = query.eq('visibility', 'public')
  const data = await resultOf(query.order('createdAt', { ascending: false }).limit(Math.max(1, Math.min(60, maxItems))))
  return data.map(asPost)
}

export async function publishPost(payload, signal) {
  const { id, title, caption = '', tags, visibility, mimeType, originalFormat, width, height, previewDataUrl } = payload
  let query = supabase.from('sticker_posts').insert({
    id, title, caption, tags, visibility, mimeType, originalFormat, width, height, previewDataUrl,
  }).select(fields)
  if (signal) query = query.abortSignal(signal)
  return asPost(await resultOf(query.single()))
}

// Only the signed-in user's edges are visible through row-level security.
export async function setRelation(table, field, target, enabled) {
  const edges = supabase.from(table)
  if (enabled) {
    const { error } = await edges.insert({ [field]: target })
    if (error && error.code !== '23505') throw new Error('Couldn’t save that change. Try again.')
  } else {
    await resultOf(edges.delete().eq(field, target))
  }
  return enabled
}
