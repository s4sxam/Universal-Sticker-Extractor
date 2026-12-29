// Run after npm run build. Requires an installed Playwright and an available Chromium.
const {chromium}=require('playwright')
const {spawn}=require('node:child_process')
const assert=require('node:assert/strict')
const {setTimeout:sleep}=require('node:timers/promises')
const host='127.0.0.1',port=3157,base='http://'+host+':'+port
const staging=process.argv.includes('--server')
async function main(){
  const {createFeed}=await import('../server/feed/handler.js')
  const {memoryStore}=await import('../server/feed/store.js')
  const run=createFeed({store:memoryStore()})
  const app=spawn(process.execPath,['scripts/start.mjs'],{stdio:'inherit',windowsHide:true,
    env:{...process.env,PORT:String(port),HOST:host,FEED_ORIGIN:base,FEED_BACKEND:'local',LIBRARY_NETWORK:'off'}})
  let browser,page
  try{
    for(let i=0;i<60;i++){
      if(app.exitCode!==null)throw Error('Test server failed')
      try{if((await fetch(base+'/shared')).ok)break}catch{}
      await sleep(250)
    }
    assert.equal((await fetch(base+'/api/feed',{method:'POST',headers:{'Content-Type':'application/json',Origin:base},body:'{}'})).status,503)
    browser=await chromium.launch({executablePath:process.env.appBrowser||undefined,headless:true,args:['--disable-breakpad','--disable-crash-reporter']})
    const ctx=await browser.newContext({serviceWorkers:'block',viewport:{width:1220,height:900}})
    const pages=[],errors=[],bytes=[]
    await ctx.addInitScript(()=>{
      localStorage.setItem('sticker-cookie-consent',JSON.stringify({essential:true,preferences:true}))
      localStorage.setItem('community:v4:guest:optin','true')
      localStorage.setItem('sticker-meme-prefs',JSON.stringify({onboardingComplete:true,regions:['in','global'],languages:['bn','en']}))
    })
    await ctx.route('**/*',async route=>{
      const request=route.request()
      const url=new URL(request.url())
      if(url.origin!==base)return route.abort()
      if(staging&&url.pathname==='/api/feed'){
        const body=request.postDataJSON()
        if(body.action==='bootstrap')return route.fulfill({json:{ready:true}})
        try{return await route.fulfill({json:await run('g:test-user',body)})}
        catch(e){console.error('feed fixture',e.message,e.status);return route.fulfill({status:e.status||500,json:{}})}
      }
      return route.continue()
    })
    page=await ctx.newPage()
    page.setDefaultTimeout(14000)
    page.on('pageerror',e=>{errors.push(e.message);console.error('Browser error',e.message)})
    page.on('response',async res=>{
      const path=new URL(res.url()).pathname
      if(path==='/api/feed-asset'&&res.ok())bytes.push(res.headers()['content-type'])
      if(['/api/feed','/api/memes','/api/video-memes','/api/sound-fx'].includes(path)){
        const json=await res.json().catch(()=>null)
        if(json?.items){pages.push(json);console.log('Page',json.version,json.items.length,json.items[0]?.mediaType,json.terminalReason)}
      }
    })
    const images=base+'/shared?tab=memes&media=image&language=bn'
    await page.goto(images)
    await page.locator('.meme-img.is-loaded').first().waitFor()
    const first=pages[0]
    assert.equal(first.version,staging?3:2)
    assert(first.items.length>0&&first.items.every(item=>item.language==='bn'&&item.mediaType==='image'))
    const initial=new Set(first.items.map(x=>x.id))
    const before=pages.length
    await page.reload()
    await page.locator('.meme-img.is-loaded').first().waitFor()
    const second=pages[before]
    assert(second?.items.length)
    assert.equal(second.items.filter(x=>initial.has(x.id)).length,0,'refresh repeated opening')
    const name=await page.locator('.meme-img').first().getAttribute('alt')
    await page.locator('.feed-why').first().click()
    await page.getByRole('button',{name:'Hide',exact:true}).click()
    await page.waitForFunction(name=>!Array.from(document.querySelectorAll('.meme-img')).some(i=>i.alt===name),name)
    console.log('Verified Bengali image refresh and hide')
    if(staging){
      await page.getByRole('button',{name:'Meme tools'}).click()
      await page.getByRole('button',{name:'Browse KLIPY'}).click()
      await page.getByRole('button',{name:'Trending',exact:true}).click()
      await page.getByText('KLIPY is unavailable.',{exact:false}).waitFor()
      await page.getByRole('button',{name:'Close KLIPY'}).click()
    }
    await page.setViewportSize({width:390,height:844})
    await page.goto(base+'/shared?tab=memes&media=video&language=bn')
    await page.locator('.rail-card').first().waitFor()
    await page.waitForFunction(()=>Array.from(document.querySelectorAll('video')).some(v=>v.readyState>=2))
    await page.getByRole('button',{name:'Next clip'}).click()
    await page.waitForFunction(()=>document.querySelectorAll('.rail-card').length<=7)
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2))
    assert(bytes.some(m=>m?.startsWith('video/mp4')))
    console.log('Verified mobile clips, playable bytes and bounded cards')
    await page.goto(base+'/shared?tab=sfx')
    const play=page.locator('.sfx-play-btn').first()
    await play.waitFor()
    assert(!bytes.some(m=>m?.startsWith('audio/')))
    const audio=page.waitForResponse(r=>r.ok()&&r.headers()['content-type']?.startsWith('audio/wav'))
    await play.click()
    await audio
    assert(bytes.some(m=>m?.startsWith('image/png')))
    console.log('Verified tap-to-play WAV')
    assert.deepEqual(errors,[])
    console.log('PASS',staging?'shared feed test store':'local production',pages.length,'pages')
  }catch(e){
    if(page)console.error((await page.locator('body').innerText().catch(()=>'' )).slice(0,640))
    throw e
  }finally{
    if(browser)await browser.close()
    app.kill()
  }
}
main().catch(e=>{console.error(e);process.exitCode=1})
